"""파이프라인 단계 현황(F1311). 단계마다 건수·최신 시각·상태를 모은다.

개인 값은 없다(건수와 시각만). 한 단계가 응답하지 않아도 나머지는 보여 준다(status="down").
결과는 20초 캐시한다(상태 화면을 여러 명이 열어도 각 서비스에 부담이 적게).
"""
from __future__ import annotations

import logging
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone as dt_timezone

import requests
from django.conf import settings
from django.core.cache import cache
from django.db import DatabaseError, connection
from django.utils import timezone

logger = logging.getLogger("insight")


def _ms_to_iso(ms) -> str | None:
    if not ms:
        return None
    return datetime.fromtimestamp(int(ms) / 1000, tz=dt_timezone.utc).isoformat()


def _iso(v):
    return v.isoformat() if hasattr(v, "isoformat") else v


def _q(sql: str) -> list[dict]:
    with connection.cursor() as cur:
        cur.execute(sql)
        cols = [c.name for c in cur.description]
        return [dict(zip(cols, r)) for r in cur.fetchall()]


def _fresh(ts, minutes: float) -> str:
    if ts is None:
        return "waiting"
    return "ok" if timezone.now() - ts <= timedelta(minutes=minutes) else "late"


def stage_collect() -> dict:
    rows = _q("SELECT source, last_updated_at, last_run_at, last_sent, total_sent, last_error FROM insight.collect_checkpoint ORDER BY source")
    latest = max((r["last_run_at"] for r in rows if r["last_run_at"]), default=None)
    errors = [r["source"] for r in rows if r["last_error"]]
    return {
        "key": "collect", "name": "수집기", "tech": "Python → Kafka",
        "count": sum(int(r["total_sent"] or 0) for r in rows), "count_label": "보낸 메시지(누적)",
        "latest_at": _iso(latest),
        "status": "warn" if errors else _fresh(latest, 10),
        "detail": [{"source": r["source"], "last_sent": r["last_sent"], "total_sent": r["total_sent"],
                    "checkpoint": _iso(r["last_updated_at"]), "error": bool(r["last_error"])} for r in rows],
    }


def stage_kafka() -> dict:
    from kafka import KafkaConsumer, TopicPartition  # 필요할 때만 불러온다

    consumer = KafkaConsumer(
        bootstrap_servers=settings.KAFKA_BOOTSTRAP, client_id="insight-web-status",
        request_timeout_ms=4000, api_version_auto_timeout_ms=3000, connections_max_idle_ms=8000,
    )
    try:
        detail, total = [], 0
        for topic in settings.KAFKA_TOPICS:
            parts = consumer.partitions_for_topic(topic) or set()
            tps = [TopicPartition(topic, p) for p in parts]
            ends = consumer.end_offsets(tps) if tps else {}
            n = sum(ends.values())
            total += n
            detail.append({"topic": topic, "partitions": len(tps), "end_offset": n})
    finally:
        consumer.close()
    return {"key": "kafka", "name": "Kafka", "tech": "insight.* 토픽 3개",
            "count": total, "count_label": "토픽 끝 오프셋 합", "latest_at": None,
            "status": "ok" if all(d["partitions"] for d in detail) else "warn", "detail": detail}


def stage_flink() -> dict:
    resp = requests.get(f"{settings.FLINK_URL}/jobs/overview", timeout=3)
    resp.raise_for_status()
    jobs = resp.json().get("jobs") or []
    running = [j for j in jobs if j.get("state") == "RUNNING"]
    raw = _q("""
        SELECT (SELECT count(*) FROM insight.walker WHERE is_active) AS walkers,
               (SELECT count(*) FROM insight.step_daily) AS daily,
               (SELECT count(*) FROM insight.step_interval) AS intervals,
               GREATEST((SELECT max(processed_at) FROM insight.step_daily),
                        (SELECT max(processed_at) FROM insight.step_interval),
                        (SELECT max(processed_at) FROM insight.walker)) AS latest
    """)[0]
    return {
        "key": "flink", "name": "Flink 정제·적재", "tech": "Flink SQL → PostgreSQL",
        "count": int(raw["daily"]) + int(raw["intervals"]), "count_label": "서비스 원본 행",
        "latest_at": _iso(raw["latest"]),
        "status": "ok" if running else "down",
        "detail": {
            "jobs": [{"name": j.get("name"), "state": j.get("state"), "started_at": _ms_to_iso(j.get("start-time"))} for j in jobs[:5]],
            "walkers": raw["walkers"], "step_daily": raw["daily"], "step_interval": raw["intervals"],
        },
    }


def stage_hdfs() -> dict:
    # 하루 폴더와, 지난달을 합친 월 폴더(compact가 만든다)를 함께 센다
    base = f"{settings.HDFS_WEB_URL}/webhdfs/v1/dangdang"
    resp = requests.get(f"{base}/step_daily?op=LISTSTATUS&user.name=insight", timeout=3)
    monthly = requests.get(f"{base}/monthly/step_daily?op=LISTSTATUS&user.name=insight", timeout=3)
    if resp.status_code == 404 and monthly.status_code == 404:
        return {"key": "hdfs", "name": "HDFS", "tech": "날짜 파티션(Parquet)", "count": 0,
                "count_label": "날짜·월 폴더", "latest_at": None, "status": "waiting", "detail": {}}
    entries = []
    for r in (resp, monthly):
        if r.status_code == 404:
            continue
        r.raise_for_status()
        entries += r.json().get("FileStatuses", {}).get("FileStatus", [])
    days = sorted(e["pathSuffix"][3:] for e in entries if e.get("pathSuffix", "").startswith("dt="))
    months = sorted(e["pathSuffix"][6:] for e in entries if e.get("pathSuffix", "").startswith("month="))
    latest = max((e.get("modificationTime", 0) for e in entries), default=0)
    return {"key": "hdfs", "name": "HDFS", "tech": "날짜 파티션(Parquet)",
            "count": len(days) + len(months), "count_label": "날짜·월 폴더",
            "latest_at": _ms_to_iso(latest), "status": "ok" if entries else "waiting",
            "detail": {"latest_day": days[-1] if days else None, "day_folders": len(days), "month_folders": len(months)}}


def stage_batch() -> dict:
    rows = _q("""
        SELECT DISTINCT ON (task_id) task_id, target_date, status, rows_in, rows_out, started_at, finished_at
          FROM insight.batch_run ORDER BY task_id, started_at DESC
    """)
    latest = max((r["finished_at"] or r["started_at"] for r in rows), default=None)
    failed = [r for r in rows if r["status"] == "failed"]
    return {"key": "batch", "name": "Airflow + Spark", "tech": "매일 03:30 일 배치",
            "count": sum(int(r["rows_out"] or 0) for r in rows), "count_label": "마지막 실행 출력 행",
            "latest_at": _iso(latest),
            "status": "warn" if failed else ("waiting" if not rows else _fresh(latest, 60 * 30)),
            "detail": [{"task": r["task_id"], "target_date": _iso(r["target_date"]), "status": r["status"],
                        "rows_in": r["rows_in"], "rows_out": r["rows_out"],
                        "started_at": _iso(r["started_at"]), "finished_at": _iso(r["finished_at"])} for r in rows]}


def stage_search() -> dict:
    from .search import index_stats

    stats = index_stats()
    cp = _q("SELECT last_updated_at, last_run_at, last_indexed, last_deleted, last_error FROM insight.index_checkpoint LIMIT 1")
    cp = cp[0] if cp else {}
    return {"key": "search", "name": "Elasticsearch", "tech": "nori 색인",
            "count": stats["docs"], "count_label": "색인 문서",
            "latest_at": _iso(cp.get("last_run_at")),
            "status": "warn" if cp.get("last_error") else _fresh(cp.get("last_run_at"), 10),
            "detail": {"last_indexed": cp.get("last_indexed"), "last_deleted": cp.get("last_deleted"),
                       "checkpoint": _iso(cp.get("last_updated_at"))}}


def stage_recommend() -> dict:
    row = _q("""SELECT (SELECT count(*) FROM insight.similar_walker) AS pairs,
                       (SELECT count(*) FROM insight.walk_pattern) AS patterns,
                       (SELECT max(computed_at) FROM insight.similar_walker) AS latest""")[0]
    return {"key": "recommend", "name": "비슷한 산책러", "tech": "pgvector 코사인",
            "count": int(row["pairs"]), "count_label": "추천 쌍",
            "latest_at": _iso(row["latest"]), "status": "ok" if row["pairs"] else "waiting",
            "detail": {"patterns": row["patterns"]}}


STAGES = [stage_collect, stage_kafka, stage_flink, stage_hdfs, stage_batch, stage_search, stage_recommend]
NAMES = {
    "stage_collect": ("collect", "수집기"), "stage_kafka": ("kafka", "Kafka"), "stage_flink": ("flink", "Flink 정제·적재"),
    "stage_hdfs": ("hdfs", "HDFS"), "stage_batch": ("batch", "Airflow + Spark"),
    "stage_search": ("search", "Elasticsearch"), "stage_recommend": ("recommend", "비슷한 산책러"),
}


def _safe(fn) -> dict:
    try:
        return fn()
    except DatabaseError:
        connection.close()
        key, name = NAMES[fn.__name__]
        return {"key": key, "name": name, "status": "down", "count": None, "latest_at": None, "detail": {}}
    except Exception as exc:
        logger.info("pipeline stage %s down: %s", fn.__name__, type(exc).__name__)
        key, name = NAMES[fn.__name__]
        return {"key": key, "name": name, "status": "down", "count": None, "latest_at": None, "detail": {}}


def status() -> dict:
    cached = cache.get("insight:pipeline-status")
    if cached is not None:
        return cached
    # DB를 쓰는 단계는 같은 연결을 쓰므로 순서대로, 외부 서비스 호출만 병렬로.
    with ThreadPoolExecutor(max_workers=3) as pool:
        fut_kafka = pool.submit(_safe, stage_kafka)
        fut_hdfs = pool.submit(_safe, stage_hdfs)
        db_stages = [_safe(stage_collect)]
        flink = _safe(stage_flink)
        batch = _safe(stage_batch)
        search = _safe(stage_search)
        rec = _safe(stage_recommend)
        stages = db_stages + [fut_kafka.result(), flink, fut_hdfs.result(), batch, search, rec]
    result = {"generated_at": timezone.now().isoformat(), "stages": stages}
    cache.set("insight:pipeline-status", result, 20)
    return result
