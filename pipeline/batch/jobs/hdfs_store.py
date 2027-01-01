"""HDFS 위 걸음 사본의 배치(폴더 구조)와 읽기·쓰기.

    {base}/step_daily/dt=YYYY-MM-DD/*.parquet          날짜 폴더 (기본)
    {base}/step_interval/dt=YYYY-MM-DD/*.parquet
    {base}/monthly/step_daily/month=YYYY-MM/*.parquet  매월 1일 compact가 합친 지난달 (F1315)
    {base}/monthly/step_interval/month=YYYY-MM/*.parquet

- 날짜 하나는 날짜 폴더와 월 폴더 중 정확히 한 곳에만 있다. load_hdfs가 매번 원본 전체로
  두 곳을 다시 만들고(이미 합친 달은 월 폴더로), 폴더째 바꿔 끼운다.
- 그래서 계정이 삭제되면(원본에서 행이 지워지면) 다음 실행에서 HDFS 사본에서도 사라진다.
"""
from __future__ import annotations

from typing import Any

from . import spark_util as su

TABLES = ("step_daily", "step_interval")

# (이름, Spark 형) — Parquet에 쓰는 고정 스키마
_COLUMNS: dict[str, tuple[tuple[str, str], ...]] = {
    "step_daily": (
        ("user_key", "string"), ("stat_date", "date"), ("steps", "int"), ("quality_flag", "string"),
        ("weekday", "int"), ("is_weekend", "boolean"), ("activity_level", "string"),
        ("source_updated_at", "timestamp"), ("updated_at", "timestamp"),
    ),
    "step_interval": (
        ("user_key", "string"), ("stat_date", "date"), ("bucket_start", "string"), ("hour", "int"),
        ("day_part", "string"), ("steps", "int"), ("quality_flag", "string"), ("is_weekend", "boolean"),
        ("source_updated_at", "timestamp"), ("updated_at", "timestamp"),
    ),
}


def columns(table: str) -> list[str]:
    return [name for name, _ in _COLUMNS[table]]


def schema(table: str):
    from pyspark.sql import types as T

    kinds = {
        "string": T.StringType(), "date": T.DateType(), "int": T.IntegerType(),
        "boolean": T.BooleanType(), "timestamp": T.TimestampType(),
    }
    return T.StructType([T.StructField(n, kinds[k], True) for n, k in _COLUMNS[table]])


def daily_root(base: str, table: str) -> str:
    return f"{base}/{table}"


def monthly_root(base: str, table: str) -> str:
    return f"{base}/monthly/{table}"


def staging_root(base: str) -> str:
    return f"{base}/_staging"


def trash_root(base: str) -> str:
    return f"{base}/_trash"


def canonical(df, table: str):
    """원본 DataFrame을 고정 스키마(열 순서·형)로 맞춘다."""
    from pyspark.sql import functions as F

    return df.select([F.col(n).cast(k).alias(n) for n, k in _COLUMNS[table]])


def read_table(spark, table: str, base: str):
    """날짜 폴더 + 월 폴더를 합쳐 한 표로 읽는다(혹시 겹치면 날짜 폴더를 믿는다)."""
    from pyspark.sql import functions as F

    droot, mroot = daily_root(base, table), monthly_root(base, table)
    dates = su.list_partition_values(spark, droot, "dt")
    months = su.list_partition_values(spark, mroot, "month")
    cols = columns(table)
    frames = []
    if dates:
        frames.append(canonical(spark.read.parquet(droot).select(*cols), table))
    if months:
        monthly = canonical(spark.read.parquet(mroot).select(*cols), table)
        if dates:
            monthly = monthly.filter(~F.date_format("stat_date", "yyyy-MM-dd").isin(dates))
        frames.append(monthly)
    if not frames:
        return spark.createDataFrame([], schema(table))
    out = frames[0]
    for f in frames[1:]:
        out = out.unionByName(f)
    return out


def layout(spark, table: str, base: str) -> dict[str, Any]:
    """폴더 현황(건수만): 날짜 폴더 수·최신 날짜, 월 폴더 목록, 파일 수."""
    droot, mroot = daily_root(base, table), monthly_root(base, table)
    dates = su.list_partition_values(spark, droot, "dt")
    months = su.list_partition_values(spark, mroot, "month")
    return {
        "date_partitions": len(dates),
        "first_date": dates[0] if dates else None,
        "latest_date": dates[-1] if dates else None,
        "monthly_partitions": months,
        "files": su.count_files(spark, droot) + su.count_files(spark, mroot),
    }


def _count_parquet(spark, path: str, key: str) -> int:
    if not su.list_partition_values(spark, path, key):
        return 0
    return spark.read.parquet(path).count()


def write_snapshot(spark, df, table: str, base: str, token: str) -> dict[str, Any]:
    """원본 전체(df)로 날짜 폴더·월 폴더를 새로 만들어 바꿔 끼운다.

    1) 스테이징에 쓴다(이미 합친 달은 month=, 나머지는 dt=).  2) 다시 읽어 건수를 맞춘다.
    3) 폴더째 바꿔 끼운다. 원본에서 사라진 날짜·계정은 새 폴더에 없으므로 함께 사라진다.
    df는 호출한 쪽에서 cache해 두는 것이 좋다(여러 번 읽는다).
    """
    from pyspark.sql import functions as F

    droot, mroot = daily_root(base, table), monthly_root(base, table)
    archived = su.list_partition_values(spark, mroot, "month")
    data = (canonical(df, table)
            .withColumn("dt", F.date_format("stat_date", "yyyy-MM-dd"))
            .withColumn("month", F.date_format("stat_date", "yyyy-MM")))
    expected = data.count()

    stage = f"{staging_root(base)}/{token}/{table}"
    stage_daily, stage_monthly = f"{stage}/daily", f"{stage}/monthly"
    daily_part = data.filter(~F.col("month").isin(archived)) if archived else data
    (daily_part.drop("month").repartition("dt")
     .write.mode("overwrite").option("partitionOverwriteMode", "static")
     .partitionBy("dt").parquet(stage_daily))
    if archived:
        (data.filter(F.col("month").isin(archived)).drop("dt").coalesce(1)
         .write.mode("overwrite").option("partitionOverwriteMode", "static")
         .partitionBy("month").parquet(stage_monthly))

    written = _count_parquet(spark, stage_daily, "dt")
    if archived:
        written += _count_parquet(spark, stage_monthly, "month")
    if written != expected:
        raise RuntimeError(f"{table}: 스테이징 건수가 맞지 않는다 (원본 {expected}, 씀 {written})")

    trash = f"{trash_root(base)}/{token}/{table}"
    if not su.exists(spark, stage_daily):   # 원본이 비어 있으면 Spark가 폴더를 안 만들 수 있다
        su.mkdirs(spark, stage_daily)
    su.replace_dir(spark, stage_daily, droot, f"{trash}/daily")
    if archived:
        if su.exists(spark, stage_monthly):
            su.replace_dir(spark, stage_monthly, mroot, f"{trash}/monthly")
        else:
            su.delete(spark, mroot)
    su.delete(spark, stage)
    return {"rows": written, **layout(spark, table, base)}
