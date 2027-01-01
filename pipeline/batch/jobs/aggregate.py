"""aggregate: HDFS 사본 → insight.user_metric, insight.peer_distribution (F1304·F1307).

대상 날짜로 끝나는 28일 창(그리고 그 전 28일)을 Spark로 사용자별로 묶고,
snapshot_date = 대상 날짜인 결과를 표마다 한 트랜잭션으로 덮어쓴다.
"""
from __future__ import annotations

from datetime import date
from typing import Any, Mapping

from . import config, db, hdfs_store, spark_aggs, spark_util
from .metrics import PEER_COLUMNS, USER_METRIC_COLUMNS, build_user_metrics


def run(target: date, options: Mapping[str, Any]) -> tuple[int, int, dict[str, Any]]:
    base = config.hdfs_base()
    spark = spark_util.get_spark("insight-aggregate")
    try:
        daily = hdfs_store.read_table(spark, "step_daily", base)
        interval = spark_aggs.counted_intervals(hdfs_store.read_table(spark, "step_interval", base), daily)
        daily = spark_aggs.counted_days(daily)
        stats, daily_in = spark_aggs.window_stats(daily, target)
        hours, interval_in = spark_aggs.hour_totals(interval, target)
    finally:
        spark.stop()

    result = build_user_metrics(target, stats, hours)
    conn = db.connect("insight-batch-aggregate")
    try:
        um = db.replace_rows(
            conn,
            table="insight.user_metric",
            columns=USER_METRIC_COLUMNS,
            rows=result.metrics,
            delete_sql="DELETE FROM insight.user_metric WHERE snapshot_date = %s",
            delete_params=(target,),
            purge_sql=f"DELETE FROM insight.user_metric WHERE user_key IN ({db.INACTIVE_KEYS})",
        )
        pd = db.replace_rows(
            conn,
            table="insight.peer_distribution",
            columns=PEER_COLUMNS,
            rows=[result.peer] if result.peer else [],
            delete_sql="DELETE FROM insight.peer_distribution WHERE snapshot_date = %s",
            delete_params=(target,),
        )
    finally:
        conn.close()

    rows_out = um["inserted"] - um["purged"] + pd["inserted"]
    detail = {
        **result.summary,
        "daily_rows": daily_in,
        "interval_rows": interval_in,
        "user_metric_rows": um["inserted"] - um["purged"],
        "peer_distribution_rows": pd["inserted"],
        "purged_inactive": um["purged"],
    }
    return daily_in + interval_in, rows_out, detail
