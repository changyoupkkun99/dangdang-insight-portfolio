"""compact: 매월 1일, 지난달 날짜 폴더들을 월 폴더 하나로 합친다 (F1315).

    {base}/step_daily/dt=2026-11-01 … dt=2026-11-30  →  {base}/monthly/step_daily/month=2026-11/

- 바로 앞 load_hdfs가 원본 전체로 다시 쓴 날짜 폴더를 합치므로 지운 계정이 되살아나지 않는다.
  그 뒤에도 load_hdfs가 월 폴더를 매번 원본에서 다시 만들어, 나중에 지운 계정도 사라진다.
- 월 폴더를 다 쓰고 건수를 맞춘 다음에야 날짜 폴더를 지운다. 중간에 실패해도 읽는 쪽은
  날짜 폴더를 먼저 믿으므로(hdfs_store.read_table) 결과가 겹치거나 빠지지 않는다.
- 1일이 아니면 바로 끝낸다(batch_run에는 skipped로 남김). conf {"compact": true}로 강제할 수 있다.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Any, Mapping

from . import config, hdfs_store, spark_util as su
from .dates import SEOUL, months_to_compact, should_compact


def compact_table(spark, table: str, base: str, run_date: date, token: str) -> dict[str, Any]:
    from pyspark.sql import functions as F

    droot, mroot = hdfs_store.daily_root(base, table), hdfs_store.monthly_root(base, table)
    dates = su.list_partition_values(spark, droot, "dt")
    done: dict[str, Any] = {}
    rows_total = 0
    for month in months_to_compact(dates, run_date):
        month_dates = [d for d in dates if d.startswith(month)]
        paths = [f"{droot}/dt={d}" for d in month_dates]
        files_before = sum(su.count_files(spark, p) for p in paths)
        frames = spark.read.option("basePath", droot).parquet(*paths).drop("dt")
        existing = su.list_partition_values(spark, mroot, "month")
        if month in existing:   # 예전에 합친 달에 날짜 폴더가 다시 생긴 경우: 날짜 폴더를 믿고 합친다
            old = (spark.read.parquet(f"{mroot}/month={month}")
                   .filter(~F.date_format("stat_date", "yyyy-MM-dd").isin(month_dates)))
            frames = frames.unionByName(old.select(*frames.columns))
        data = hdfs_store.canonical(frames, table).cache()
        expected = data.count()

        stage = f"{hdfs_store.staging_root(base)}/{token}/compact/{table}/month={month}"
        data.coalesce(1).write.mode("overwrite").parquet(stage)
        written = spark.read.parquet(stage).count()
        data.unpersist()
        if written != expected:
            raise RuntimeError(f"{table} {month}: 합친 건수가 맞지 않는다 (예상 {expected}, 씀 {written})")

        su.replace_dir(spark, stage, f"{mroot}/month={month}",
                       f"{hdfs_store.trash_root(base)}/{token}/compact/{table}/{month}")
        for p in paths:
            su.delete(spark, p)
        rows_total += written
        done[month] = {"dates": len(month_dates), "rows": written, "files_before": files_before,
                       "files_after": su.count_files(spark, f"{mroot}/month={month}")}
    return {"months": done, "rows": rows_total, **hdfs_store.layout(spark, table, base)}


def run(target: date, options: Mapping[str, Any]) -> tuple[int, int, dict[str, Any]]:
    if not should_compact(target, options):
        return 0, 0, {"skipped": True, "reason": "매월 1일 실행에서만 합친다", "next_run_date": _next_first(target)}
    run_date = target + timedelta(days=1)
    base = config.hdfs_base()
    token = f"{target:%Y%m%d}-{datetime.now(tz=SEOUL):%H%M%S}"
    spark = su.get_spark("insight-compact")
    try:
        tables = {t: compact_table(spark, t, base, run_date, token) for t in hdfs_store.TABLES}
        su.delete(spark, f"{hdfs_store.staging_root(base)}/{token}")
        su.delete(spark, f"{hdfs_store.trash_root(base)}/{token}")
    finally:
        spark.stop()
    rows = sum(t["rows"] for t in tables.values())
    detail = {
        "skipped": False,
        "compacted_months": sorted({m for t in tables.values() for m in t["months"]}),
        "partitions": tables["step_daily"]["date_partitions"],
        "monthly_partitions": len(tables["step_daily"]["monthly_partitions"]),
        "tables": tables,
    }
    return rows, rows, detail


def _next_first(target: date) -> str:
    d = target + timedelta(days=1)
    first = (d.replace(day=1) + timedelta(days=32)).replace(day=1) if d.day != 1 else d
    return first.isoformat()
