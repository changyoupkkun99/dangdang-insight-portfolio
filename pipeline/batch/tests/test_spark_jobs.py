"""Spark·HDFS 쪽 시험. pyspark와 Java가 있는 배치 이미지 안에서 돈다(맥에서는 건너뜀).

    docker compose run --rm --no-deps insight-airflow-scheduler python -m pytest -q /opt/insight/tests

HDFS 대신 임시 폴더(file://)를 써서, 아주 작은 합성 데이터로 폴더 구조·삭제 반영·합치기·집계를 확인한다.
"""
from datetime import date, datetime, timedelta

import pytest

pyspark = pytest.importorskip("pyspark")

from jobs import compact, hdfs_store, spark_aggs, spark_util  # noqa: E402
from jobs.dates import day_part  # noqa: E402
from jobs.metrics import build_user_metrics  # noqa: E402

TARGET = date(2026, 12, 20)
NOW = datetime(2026, 12, 21, 1, 0, 0)


@pytest.fixture(scope="module")
def spark():
    import os

    os.environ.setdefault("INSIGHT_SPARK_MASTER", "local[1]")
    s = spark_util.get_spark("insight-test")
    yield s
    s.stop()


def daily_rows(users, start, end, steps_of):
    rows, d = [], start
    while d <= end:
        for u in users:
            steps = steps_of(u, d)
            if steps is not None:
                rows.append((u, d, steps, "ok", d.isoweekday(), d.isoweekday() >= 6, "보통", NOW, NOW))
        d += timedelta(days=1)
    return rows


def interval_rows(users, start, end, hour_of):
    rows, d = [], start
    while d <= end:
        for u in users:
            h = hour_of(u, d)
            rows.append((u, d, f"{h:02d}:00:00", h, day_part(h), 1000, "ok", d.isoweekday() >= 6, NOW, NOW))
        d += timedelta(days=1)
    return rows


def frame(spark, table, rows):
    return spark.createDataFrame(rows, hdfs_store.schema(table))


def test_snapshot_roundtrip_and_deletion(spark, tmp_path):
    base = f"file://{tmp_path}/dangdang"
    users = ["a" * 64, "b" * 64, "c" * 64]
    rows = daily_rows(users, date(2026, 12, 1), TARGET, lambda u, d: 5000)
    rows.append(("c" * 64, date(2026, 11, 30), 777, "ok", 1, False, "적게 걸은 날", NOW, NOW))  # c만 있는 날
    info = hdfs_store.write_snapshot(spark, frame(spark, "step_daily", rows), "step_daily", base, "t1")
    assert info["rows"] == len(rows) and info["date_partitions"] == 21
    assert info["first_date"] == "2026-11-30" and info["latest_date"] == "2026-12-20"
    assert hdfs_store.read_table(spark, "step_daily", base).count() == len(rows)

    # 계정 c 삭제 → 원본에서 사라짐 → 다음 쓰기에서 c의 행과 c만 있던 날짜 폴더가 사라진다
    kept = [r for r in rows if r[0] != "c" * 64]
    info = hdfs_store.write_snapshot(spark, frame(spark, "step_daily", kept), "step_daily", base, "t2")
    df = hdfs_store.read_table(spark, "step_daily", base)
    assert df.count() == len(kept) and df.filter(df.user_key == "c" * 64).count() == 0
    assert info["date_partitions"] == 20 and info["first_date"] == "2026-12-01"
    assert not spark_util.exists(spark, f"{base}/_staging/t2/step_daily")
    assert not spark_util.exists(spark, f"{base}/_trash/t2/step_daily/daily")


def test_window_stats_and_hours(spark, tmp_path):
    base = f"file://{tmp_path}/dangdang"
    # u1: 28일 창에서 평일 6000, 주말 9000, 12/20에 최고 20000. 그 전 28일은 매일 3000.
    def steps_u1(u, d):
        if d == TARGET:
            return 20000
        if d < date(2026, 11, 23):
            return 3000
        return 9000 if d.isoweekday() >= 6 else 6000
    rows = daily_rows(["u1"], date(2026, 10, 1), TARGET, steps_u1)
    rows += daily_rows(["u2"], date(2026, 12, 18), TARGET, lambda u, d: 0)          # 0걸음만
    hdfs_store.write_snapshot(spark, frame(spark, "step_daily", rows), "step_daily", base, "w1")
    irows = interval_rows(["u1"], date(2026, 11, 23), TARGET, lambda u, d: 18 if d.day % 2 else 7)
    hdfs_store.write_snapshot(spark, frame(spark, "step_interval", irows), "step_interval", base, "w2")

    daily = hdfs_store.read_table(spark, "step_daily", base)
    stats, rows_in = spark_aggs.window_stats(daily, TARGET)
    by = {s["user_key"]: s for s in stats}
    assert rows_in == 56 + 3
    u1 = by["u1"]
    assert u1["active_days"] == 28 and u1["best_date"] == TARGET and u1["best_steps"] == 20000
    assert u1["weekend_days"] == 8 and u1["weekday_days"] == 20   # 11/23(월)~12/20(일) = 4주
    assert u1["prev_active_days"] == 28 and u1["prev_sum"] == 28 * 3000
    assert by["u2"]["active_days"] == 0 and by["u2"]["best_date"] is None

    hours, interval_in = spark_aggs.hour_totals(hdfs_store.read_table(spark, "step_interval", base), TARGET)
    assert interval_in == 28 and {h["hour"] for h in hours} == {7, 18}
    result = build_user_metrics(TARGET, stats, hours)
    m = {x["user_key"]: x for x in result.metrics}
    assert list(m) == ["u1"] and m["u1"]["prev_avg_steps"] == 3000 and m["u1"]["weekend_avg"] == 10375   # (9000×7 + 20000) / 8

    weekly, _ = spark_aggs.weekly_totals(daily, TARGET)
    assert all(w["week_start"].weekday() == 0 for w in weekly)
    last = [w for w in weekly if w["user_key"] == "u1" and w["week_start"] == date(2026, 12, 14)][0]
    assert last["active_days"] == 7 and last["total_steps"] == 5 * 6000 + 9000 + 20000

    _, days, _ = spark_aggs.hour_and_weekday_totals(hdfs_store.read_table(spark, "step_interval", base), TARGET)
    assert {d["weekday"] for d in days} == set(range(1, 8))


def test_spike_day_is_not_counted(spark):
    rows = daily_rows(["u1", "u2"], date(2026, 12, 7), TARGET, lambda u, d: 5000)
    spike = date(2026, 12, 15)
    rows = [(*r[:2], 100000, "suspect_spike", *r[4:]) if r[:2] == ("u1", spike) else r for r in rows]
    daily = frame(spark, "step_daily", rows)
    interval = frame(spark, "step_interval", interval_rows(["u1", "u2"], date(2026, 12, 7), TARGET, lambda u, d: 9))

    stats, _ = spark_aggs.window_stats(spark_aggs.counted_days(daily), TARGET)
    by = {s["user_key"]: s for s in stats}
    assert by["u1"]["active_days"] == 13 and by["u1"]["best_steps"] == 5000
    assert by["u2"]["active_days"] == 14
    hours, _ = spark_aggs.hour_totals(spark_aggs.counted_intervals(interval, daily), TARGET)
    assert {h["user_key"]: h["steps"] for h in hours} == {"u1": 13000, "u2": 14000}


def test_compact_then_reload_keeps_deletion(spark, tmp_path):
    base = f"file://{tmp_path}/dangdang"
    users = ["x" * 64, "y" * 64]
    rows = daily_rows(users, date(2026, 10, 20), TARGET, lambda u, d: 4000)
    hdfs_store.write_snapshot(spark, frame(spark, "step_daily", rows), "step_daily", base, "c1")
    before = hdfs_store.read_table(spark, "step_daily", base).count()

    out = compact.compact_table(spark, "step_daily", base, date(2026, 12, 21), "c2")
    assert sorted(out["months"]) == ["2026-10", "2026-11"]
    assert out["monthly_partitions"] == ["2026-10", "2026-11"]
    assert out["first_date"] == "2026-12-01"                  # 날짜 폴더에는 이번 달만 남는다
    assert out["months"]["2026-11"]["files_after"] == 1
    assert hdfs_store.read_table(spark, "step_daily", base).count() == before

    # 합친 뒤 계정 y 삭제 → 다시 쓰면 월 폴더도 원본에서 새로 만들어져 y가 남지 않는다
    kept = [r for r in rows if r[0] != "y" * 64]
    info = hdfs_store.write_snapshot(spark, frame(spark, "step_daily", kept), "step_daily", base, "c3")
    df = hdfs_store.read_table(spark, "step_daily", base)
    assert df.count() == len(kept) and df.filter(df.user_key == "y" * 64).count() == 0
    assert info["monthly_partitions"] == ["2026-10", "2026-11"] and info["first_date"] == "2026-12-01"
