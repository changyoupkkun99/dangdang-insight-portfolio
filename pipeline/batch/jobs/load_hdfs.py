"""load_hdfs: 서비스 원본(insight.step_daily·step_interval) → HDFS Parquet 날짜 폴더.

데이터가 작아서(하루 걸음 약 2천 행, 15분 약 4만 행) 매 실행마다 원본 전체를 다시 쓴다.
스테이징에 쓴 뒤 건수를 확인하고 폴더째 바꿔 끼우므로, 실패하면 이전 사본이 그대로 남는다.
- 계정 삭제 반영: 원본에서 지워진(또는 walker.is_active=false인) 계정의 행은 새 사본에 없어서
  다음 날 배치에서 HDFS 날짜 폴더·월 폴더 모두에서 사라진다.
- 이번 실행에서 바뀐 날짜 수(updated_at이 지난 성공 적재 뒤로 바뀐 행이 있는 날짜)를 기록한다.
"""
from __future__ import annotations

import logging
from datetime import date, datetime
from typing import Any, Mapping
from urllib.parse import urlsplit

from . import config, db, hdfs_store, spark_util
from .dates import SEOUL

log = logging.getLogger(__name__)

_ACTIVE_ONLY = (" WHERE NOT EXISTS (SELECT 1 FROM insight.walker w "
                "WHERE w.user_key = s.user_key AND NOT w.is_active)")
SOURCE_SQL = {
    "step_daily": (
        "SELECT s.user_key, s.stat_date, s.steps, s.quality_flag, s.weekday::int AS weekday, "
        "s.is_weekend, s.activity_level, s.source_updated_at, s.updated_at "
        "FROM insight.step_daily s" + _ACTIVE_ONLY
    ),
    "step_interval": (
        "SELECT s.user_key, s.stat_date, to_char(s.bucket_start, 'HH24:MI:SS') AS bucket_start, "
        "s.hour::int AS hour, s.day_part, s.steps, s.quality_flag, s.is_weekend, "
        "s.source_updated_at, s.updated_at FROM insight.step_interval s" + _ACTIVE_ONLY
    ),
}


def read_source(spark, table: str):
    url, props = config.jdbc()
    return (spark.read.format("jdbc")
            .option("url", url)
            .option("query", SOURCE_SQL[table])
            .option("user", props["user"])
            .option("password", props["password"])
            .option("driver", props["driver"])
            .option("fetchsize", "10000")
            .load())


def _micros_to_iso(micros: int | None) -> str | None:
    if micros is None:
        return None
    return datetime.fromtimestamp(micros / 1_000_000, tz=SEOUL).isoformat()


def load_table(spark, df, table: str, base: str, token: str, target: date,
               prev_watermark: int | None) -> dict[str, Any]:
    """원본 DataFrame 하나를 HDFS에 다시 쓰고 건수 정보를 돌려준다(키·행 내용은 남기지 않음)."""
    from pyspark.sql import functions as F

    df = df.cache()
    stats = df.agg(
        F.count(F.lit(1)).alias("rows"),
        F.countDistinct("stat_date").alias("dates"),
        F.countDistinct("user_key").alias("users"),
        F.max(F.unix_micros("updated_at")).alias("watermark"),
        F.sum(F.when(F.col("stat_date") == F.lit(target), 1).otherwise(0)).alias("target_rows"),
    ).first().asDict()
    if prev_watermark is None:   # 처음 적재(또는 직전 적재가 비어 있었음): 모든 날짜가 새것
        changed_dates = int(stats["dates"])
    else:
        changed_dates = (df.filter(F.unix_micros("updated_at") > F.lit(prev_watermark))
                         .select("stat_date").distinct().count())
    written = hdfs_store.write_snapshot(spark, df, table, base, token)
    df.unpersist()
    return {
        "rows": int(stats["rows"]),
        "users": int(stats["users"]),
        "dates": int(stats["dates"]),
        "target_rows": int(stats["target_rows"] or 0),
        "changed_dates": changed_dates,
        "watermark": stats["watermark"],
        "watermark_at": _micros_to_iso(stats["watermark"]),
        **{k: v for k, v in written.items() if k != "rows"},
        "rows_written": written["rows"],
    }


def run(target: date, options: Mapping[str, Any]) -> tuple[int, int, dict[str, Any]]:
    base = config.hdfs_base()
    prev = db.last_success_detail(config.DAG_ID, "load_hdfs")
    prev_marks = prev.get("watermarks") or {}
    token = f"{target:%Y%m%d}-{datetime.now(tz=SEOUL):%H%M%S}"

    spark = spark_util.get_spark("insight-load-hdfs")
    try:
        # 이전 실행이 남긴 스테이징·휴지 폴더 정리(한 번에 한 실행만 돈다)
        spark_util.delete(spark, hdfs_store.staging_root(base))
        spark_util.delete(spark, hdfs_store.trash_root(base))
        tables: dict[str, Any] = {}
        for table in hdfs_store.TABLES:
            tables[table] = load_table(spark, read_source(spark, table), table, base, token, target,
                                       prev_marks.get(table))
            log.info("load_hdfs %s: %d행, 날짜 폴더 %d개", table, tables[table]["rows"],
                     tables[table]["date_partitions"])
        spark_util.delete(spark, hdfs_store.staging_root(base))
        spark_util.delete(spark, hdfs_store.trash_root(base))
    finally:
        spark.stop()

    rows_in = sum(t["rows"] for t in tables.values())
    rows_out = sum(t["rows_written"] for t in tables.values())
    detail = {
        "mode": "full_rewrite",
        "first_load": not prev,
        "hdfs_path": urlsplit(base).path or "/",
        "partitions": tables["step_daily"]["date_partitions"],
        "latest_date": tables["step_daily"]["latest_date"],
        "tables": {name: {k: v for k, v in t.items() if k not in ("watermark",)} for name, t in tables.items()},
        "watermarks": {name: t["watermark"] for name, t in tables.items()},
    }
    return rows_in, rows_out, detail
