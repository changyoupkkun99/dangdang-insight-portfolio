"""HDFS에서 읽은 걸음 DataFrame을 사용자 단위로 묶는 Spark 집계.

결과는 사용자 수 × 몇 줄짜리 작은 표라 드라이버로 모아(collect) 순수 함수(metrics, patterns)에 넘긴다.
"""
from __future__ import annotations

from datetime import date
from typing import Any

from .dates import metric_window, prev_window, trend_range


def _rows(df) -> list[dict[str, Any]]:
    return [r.asDict() for r in df.collect()]


SPIKE = "suspect_spike"


def counted_days(daily):
    """하루 8만 보를 넘어 의심스러운 날을 뺀 하루 걸음(웹 stats.SPIKE와 같은 기준)."""
    from pyspark.sql import functions as F

    return daily.filter(F.coalesce(F.col("quality_flag"), F.lit("ok")) != SPIKE)


def counted_intervals(interval, daily):
    """뺀 날의 15분 걸음도 함께 뺀다."""
    from pyspark.sql import functions as F

    spikes = daily.filter(F.col("quality_flag") == SPIKE).select("user_key", "stat_date").distinct()
    return interval.join(F.broadcast(spikes), ["user_key", "stat_date"], "left_anti")


def with_weekday(df):
    """stat_date로 요일을 다시 계산한다(1=월 … 7=일). Spark dayofweek는 1=일 … 7=토."""
    from pyspark.sql import functions as F

    return df.withColumn("wd", ((F.dayofweek("stat_date") + 5) % 7) + 1)


def between(df, start: date, end: date):
    from pyspark.sql import functions as F

    return df.filter((F.col("stat_date") >= F.lit(start)) & (F.col("stat_date") <= F.lit(end)))


def window_stats(daily, target: date) -> tuple[list[dict[str, Any]], int]:
    """사용자별 28일 집계 + 그 전 28일 집계. 반환: (행 목록, 읽은 하루 걸음 행 수)."""
    from pyspark.sql import Window
    from pyspark.sql import functions as F

    ws, _ = metric_window(target)
    ps, pe = prev_window(target)
    scoped = with_weekday(between(daily, ps, target)).cache()
    rows_in = scoped.count()

    cur = scoped.filter(F.col("stat_date") >= F.lit(ws))
    active = F.col("steps") > 0
    weekday = F.col("wd") <= 5
    one = F.lit(1)
    agg = cur.groupBy("user_key").agg(
        F.sum(F.when(active, one).otherwise(0)).alias("active_days"),
        F.sum("steps").cast("long").alias("total_steps"),
        F.sum(F.when(active & weekday, one).otherwise(0)).alias("weekday_days"),
        F.sum(F.when(active & weekday, F.col("steps")).otherwise(0)).cast("long").alias("weekday_sum"),
        F.sum(F.when(active & ~weekday, one).otherwise(0)).alias("weekend_days"),
        F.sum(F.when(active & ~weekday, F.col("steps")).otherwise(0)).cast("long").alias("weekend_sum"),
    )
    rank = Window.partitionBy("user_key").orderBy(F.col("steps").desc(), F.col("stat_date").desc())
    best = (cur.filter(active).withColumn("rn", F.row_number().over(rank)).filter(F.col("rn") == 1)
            .select("user_key", F.col("stat_date").alias("best_date"), F.col("steps").alias("best_steps")))
    prev = (scoped.filter((F.col("stat_date") >= F.lit(ps)) & (F.col("stat_date") <= F.lit(pe)))
            .groupBy("user_key").agg(
                F.sum(F.when(active, one).otherwise(0)).alias("prev_active_days"),
                F.sum(F.when(active, F.col("steps")).otherwise(0)).cast("long").alias("prev_sum"),
            ))
    joined = agg.join(best, "user_key", "left").join(prev, "user_key", "left")
    rows = _rows(joined)
    scoped.unpersist()
    return rows, rows_in


def hour_totals(interval, target: date) -> tuple[list[dict[str, Any]], int]:
    """28일 창의 15분 걸음을 사용자·시(0~23)별로 더한다. 반환: (행 목록, 읽은 15분 행 수)."""
    from pyspark.sql import functions as F

    ws, _ = metric_window(target)
    scoped = between(interval, ws, target).cache()
    rows_in = scoped.count()
    rows = _rows(scoped.groupBy("user_key", "hour").agg(F.sum("steps").cast("long").alias("steps")))
    scoped.unpersist()
    return rows, rows_in


def hour_and_weekday_totals(interval, target: date) -> tuple[list[dict[str, Any]], list[dict[str, Any]], int]:
    """추천용: 28일 창 15분 걸음의 사용자·시별 합과 사용자·요일별 합."""
    from pyspark.sql import functions as F

    ws, _ = metric_window(target)
    scoped = with_weekday(between(interval, ws, target)).cache()
    rows_in = scoped.count()
    hours = _rows(scoped.groupBy("user_key", "hour").agg(F.sum("steps").cast("long").alias("steps")))
    days = _rows(scoped.groupBy("user_key", F.col("wd").alias("weekday"))
                 .agg(F.sum("steps").cast("long").alias("steps")))
    scoped.unpersist()
    return hours, days, rows_in


def weekly_totals(daily, target: date) -> tuple[list[dict[str, Any]], int]:
    """최근 26주(월요일 시작)의 사용자·주별 걸음 합과 걸은 날 수."""
    from pyspark.sql import functions as F

    first, _ = trend_range(target)
    scoped = between(daily, first, target).withColumn(
        "week_start", F.expr("date_sub(stat_date, (dayofweek(stat_date) + 5) % 7)")).cache()
    rows_in = scoped.count()
    rows = _rows(scoped.groupBy("user_key", "week_start").agg(
        F.sum("steps").cast("long").alias("total_steps"),
        F.sum(F.when(F.col("steps") > 0, F.lit(1)).otherwise(0)).alias("active_days"),
    ))
    scoped.unpersist()
    return rows, rows_in
