"""trend: HDFS 사본 → insight.weekly_trend(사용자별), insight.weekly_overall(전체) (F1312).

대상 날짜가 든 주까지 최근 26주(월요일 시작)를 다시 계산해 두 표를 통째로 바꾼다.
"""
from __future__ import annotations

from datetime import date
from typing import Any, Mapping

from . import config, db, hdfs_store, spark_aggs, spark_util
from .dates import trend_range
from .metrics import WEEKLY_OVERALL_COLUMNS, WEEKLY_TREND_COLUMNS, build_weekly


def run(target: date, options: Mapping[str, Any]) -> tuple[int, int, dict[str, Any]]:
    base = config.hdfs_base()
    spark = spark_util.get_spark("insight-trend")
    try:
        daily = spark_aggs.counted_days(hdfs_store.read_table(spark, "step_daily", base))
        weekly, rows_in = spark_aggs.weekly_totals(daily, target)
    finally:
        spark.stop()

    trend_rows, overall_rows = build_weekly(weekly)
    conn = db.connect("insight-batch-trend")
    try:
        wt = db.replace_rows(
            conn,
            table="insight.weekly_trend",
            columns=WEEKLY_TREND_COLUMNS,
            rows=trend_rows,
            delete_sql="DELETE FROM insight.weekly_trend",
            purge_sql=f"DELETE FROM insight.weekly_trend WHERE user_key IN ({db.INACTIVE_KEYS})",
        )
        wo = db.replace_rows(
            conn,
            table="insight.weekly_overall",
            columns=WEEKLY_OVERALL_COLUMNS,
            rows=overall_rows,
            delete_sql="DELETE FROM insight.weekly_overall",
        )
    finally:
        conn.close()

    first, last = trend_range(target)
    detail = {
        "weeks": [first.isoformat(), last.isoformat()],
        "weekly_trend_rows": wt["inserted"] - wt["purged"],
        "weekly_overall_rows": wo["inserted"],
        "users": len({r["user_key"] for r in trend_rows}),
        "purged_inactive": wt["purged"],
    }
    return rows_in, wt["inserted"] - wt["purged"] + wo["inserted"], detail
