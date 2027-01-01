"""recommend: 걷기 패턴 임베딩 → insight.walk_pattern, 비슷한 산책러 → insight.similar_walker (F1305).

1) Spark로 28일 창 15분 걸음을 사용자·시별, 사용자·요일별로 더한다.
2) 또래(28일 중 7일 이상 걸은 사람)마다 31차원 벡터를 만든다(patterns.build_embedding).
3) 한 트랜잭션에서 walk_pattern을 바꾸고, pgvector 코사인 거리(<=>)로 사람마다 가까운 5명을 골라
   이유 문구와 함께 similar_walker를 바꾼다. 실패하면 두 표 모두 이전 결과가 남는다.
"""
from __future__ import annotations

import json
from datetime import date
from typing import Any, Mapping

import psycopg2.extras

from . import config, db, hdfs_store, spark_aggs, spark_util
from .patterns import TOP_K, build_patterns, build_similar_rows, vector_literal

NEIGHBORS_SQL = """
SELECT a.user_key, n.user_key AS similar_key, n.distance
FROM insight.walk_pattern a
CROSS JOIN LATERAL (
    SELECT b.user_key, a.embedding <=> b.embedding AS distance
    FROM insight.walk_pattern b
    WHERE b.user_key <> a.user_key
    ORDER BY a.embedding <=> b.embedding, b.user_key
    LIMIT %s
) n
ORDER BY a.user_key, n.distance, n.user_key
"""


def write_results(conn, patterns: list[dict[str, Any]]) -> dict[str, int]:
    profiles = {p["user_key"]: p for p in patterns}
    with conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM insight.walk_pattern")
            if patterns:
                psycopg2.extras.execute_values(
                    cur,
                    "INSERT INTO insight.walk_pattern (user_key, embedding, avg_steps, peak_day_part, weekend_share) "
                    "VALUES %s",
                    [(p["user_key"], vector_literal(p["embedding"]), p["avg_steps"], p["peak_day_part"],
                      p["weekend_share"]) for p in patterns],
                    template="(%s, %s::vector, %s, %s, %s)",
                    page_size=500,
                )
            cur.execute(f"DELETE FROM insight.walk_pattern WHERE user_key IN ({db.INACTIVE_KEYS})")
            purged_patterns = cur.rowcount

            cur.execute(NEIGHBORS_SQL, (TOP_K,))
            neighbors = [(r[0], r[1], float(r[2])) for r in cur.fetchall()]
            similar = build_similar_rows(neighbors, profiles)

            cur.execute("DELETE FROM insight.similar_walker")
            if similar:
                psycopg2.extras.execute_values(
                    cur,
                    "INSERT INTO insight.similar_walker (user_key, rank, similar_key, score, reasons, "
                    "similar_avg_steps, similar_peak_day_part) VALUES %s",
                    [(r["user_key"], r["rank"], r["similar_key"], r["score"],
                      json.dumps(r["reasons"], ensure_ascii=False), r["similar_avg_steps"],
                      r["similar_peak_day_part"]) for r in similar],
                    template="(%s, %s, %s, %s, %s::jsonb, %s, %s)",
                    page_size=500,
                )
            cur.execute(f"DELETE FROM insight.similar_walker WHERE user_key IN ({db.INACTIVE_KEYS}) "
                        f"OR similar_key IN ({db.INACTIVE_KEYS})")
            purged_similar = cur.rowcount
    scores = [r["score"] for r in similar]
    return {
        "walk_pattern_rows": len(patterns) - purged_patterns,
        "similar_walker_rows": len(similar) - purged_similar,
        "score_min": round(min(scores), 4) if scores else None,
        "score_max": round(max(scores), 4) if scores else None,
        "purged_inactive": purged_patterns + purged_similar,
    }


def run(target: date, options: Mapping[str, Any]) -> tuple[int, int, dict[str, Any]]:
    base = config.hdfs_base()
    spark = spark_util.get_spark("insight-recommend")
    try:
        daily = hdfs_store.read_table(spark, "step_daily", base)
        interval = spark_aggs.counted_intervals(hdfs_store.read_table(spark, "step_interval", base), daily)
        daily = spark_aggs.counted_days(daily)
        stats, _ = spark_aggs.window_stats(daily, target)
        hours, weekdays, interval_in = spark_aggs.hour_and_weekday_totals(interval, target)
    finally:
        spark.stop()

    patterns, summary = build_patterns(stats, hours, weekdays)
    conn = db.connect("insight-batch-recommend")
    try:
        written = write_results(conn, patterns)
    finally:
        conn.close()
    detail = {**summary, **written, "top_k": TOP_K, "dimensions": 31}
    return interval_in, written["walk_pattern_rows"] + written["similar_walker_rows"], detail
