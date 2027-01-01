"""댕댕 인사이트 색인기(F1306): insight-db → Elasticsearch insight-step-daily.

주기(INDEX_INTERVAL_SECONDS, 기본 60초)마다
  1. step_daily 또는 step_interval 의 updated_at 이 (앞 주기 읽기 시작 시각 - 겹침, 재시작 직후엔 체크포인트 - 겹침)보다
     새 (user_key, stat_date)를 찾아 다시 넣는다.
     그날 step_interval 을 시별로 더해 가장 많이 걸은 시·시간대를 붙인다. step_daily 행이 없어진 날은 문서를 지운다.
  2. 비활성 산책러(insight.walker.is_active=false)의 문서를 매 주기 지운다(계정 삭제 반영).
  3. RECONCILE_EVERY 주기마다(그리고 색인을 새로 만든 직후) 색인 전체를 표와 맞춘다: 남은 문서 삭제, 빠진 문서 추가.
  4. insight.index_checkpoint 에 체크포인트(본 행의 가장 늦은 updated_at)·건수·오류를 남긴다.

로그에는 건수만 남긴다(user_key·걸음 값 출력 안 함).
"""

from __future__ import annotations

import logging
import os
import signal
import threading
from datetime import date, datetime, timedelta, timezone

import psycopg
from elasticsearch import Elasticsearch, helpers

from .checkpoint import since_for
from .docs import DailyRow, build_doc, doc_id
from .index_settings import INDEX_BODY

log = logging.getLogger("insight-indexer")
STOP = threading.Event()
EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)
# 앞 주기(성공한 주기)에 읽기를 시작한 insight-db 시각. 재시작하면 비어 체크포인트 기준으로 돌아간다.
STATE: dict[str, datetime] = {}

# 하루 8만 보를 넘어 의심스러운 날은 찾기와 답에 쓰지 않는다(웹 stats.SPIKE와 같은 기준). 이미 넣은 문서는 대조 주기에 지워진다.
COUNTED = "d.quality_flag <> 'suspect_spike'"

CHANGED_SQL = """
SELECT user_key, stat_date, max(updated_at) AS updated_at
FROM (
    SELECT user_key, stat_date, updated_at FROM insight.step_daily WHERE updated_at > %(since)s
    UNION ALL
    SELECT user_key, stat_date, updated_at FROM insight.step_interval WHERE updated_at > %(since)s
) AS c
GROUP BY user_key, stat_date
"""

DAILY_SQL = f"""
WITH k(user_key, stat_date) AS (SELECT * FROM unnest(%(keys)s::char(64)[], %(dates)s::date[]))
SELECT d.user_key, d.stat_date, d.steps, d.weekday, d.is_weekend, d.activity_level, d.keywords
FROM insight.step_daily AS d
JOIN k ON d.user_key = k.user_key AND d.stat_date = k.stat_date
LEFT JOIN insight.walker AS w ON w.user_key = d.user_key
WHERE w.is_active IS DISTINCT FROM FALSE AND {COUNTED}
"""

HOURLY_SQL = """
WITH k(user_key, stat_date) AS (SELECT * FROM unnest(%(keys)s::char(64)[], %(dates)s::date[]))
SELECT i.user_key, i.stat_date, i.hour, sum(i.steps)::bigint
FROM insight.step_interval AS i
JOIN k ON i.user_key = k.user_key AND i.stat_date = k.stat_date
GROUP BY i.user_key, i.stat_date, i.hour
"""

VALID_SQL = f"""
SELECT d.user_key, d.stat_date
FROM insight.step_daily AS d
LEFT JOIN insight.walker AS w ON w.user_key = d.user_key
WHERE w.is_active IS DISTINCT FROM FALSE AND {COUNTED}
"""


class Settings:
    def __init__(self) -> None:
        self.dsn = os.environ["INSIGHT_DB_DSN"]
        self.es_url = os.environ.get("ES_URL", "http://insight-es:9200")
        self.index = os.environ.get("INDEX_NAME", "insight-step-daily")
        self.interval = int(os.environ.get("INDEX_INTERVAL_SECONDS", "60"))
        self.overlap = timedelta(seconds=int(os.environ.get("OVERLAP_SECONDS", "120")))
        self.reconcile_every = int(os.environ.get("RECONCILE_EVERY", "10"))
        self.batch = int(os.environ.get("BATCH_SIZE", "500"))


def short_error(exc: BaseException) -> str:
    return f"{type(exc).__name__}: {exc}".replace("\n", " ")[:500]


def ensure_index(es: Elasticsearch, name: str) -> bool:
    """색인이 없으면 만든다. 새로 만들었으면 True(전체 다시 넣기)."""
    if es.indices.exists(index=name):
        return False
    es.indices.create(index=name, settings=INDEX_BODY["settings"], mappings=INDEX_BODY["mappings"])
    log.info("색인 %s 을(를) 새로 만듦", name)
    return True


def read_checkpoint(idb: psycopg.Connection, name: str) -> datetime | None:
    with idb.cursor() as cur:
        cur.execute("SELECT last_updated_at FROM insight.index_checkpoint WHERE index_name = %s", (name,))
        row = cur.fetchone()
    return row[0] if row else None


def save_checkpoint(idb: psycopg.Connection, name: str, last: datetime | None, indexed: int, deleted: int,
                    error: str | None) -> None:
    with idb.cursor() as cur:
        cur.execute(
            """
            INSERT INTO insight.index_checkpoint AS c
                (index_name, last_updated_at, last_run_at, last_indexed, last_deleted, last_error)
            VALUES (%(name)s, %(last)s, now(), %(indexed)s, %(deleted)s, %(error)s)
            ON CONFLICT (index_name) DO UPDATE SET
                last_updated_at = COALESCE(EXCLUDED.last_updated_at, c.last_updated_at),
                last_run_at = now(),
                last_indexed = EXCLUDED.last_indexed,
                last_deleted = EXCLUDED.last_deleted,
                last_error = EXCLUDED.last_error
            """,
            {"name": name, "last": last, "indexed": indexed, "deleted": deleted, "error": error},
        )


def record_error(idb: psycopg.Connection, name: str, error: str) -> None:
    with idb.cursor() as cur:
        cur.execute(
            """
            INSERT INTO insight.index_checkpoint AS c (index_name, last_run_at, last_error)
            VALUES (%(name)s, now(), %(error)s)
            ON CONFLICT (index_name) DO UPDATE SET last_run_at = now(), last_error = EXCLUDED.last_error
            """,
            {"name": name, "error": error[:500]},
        )


def chunks(items: list, size: int):
    for start in range(0, len(items), size):
        yield items[start:start + size]


def run_bulk(es: Elasticsearch, actions: list[dict]) -> tuple[int, int]:
    """(넣은 수, 지운 수). 없는 문서 지우기(404)는 무시하고, 그 밖의 실패는 예외."""
    indexed = deleted = 0
    failures = []
    for ok, item in helpers.streaming_bulk(es, actions, raise_on_error=False, raise_on_exception=True,
                                           chunk_size=500):
        op, info = next(iter(item.items()))
        if op == "delete":
            if info.get("result") == "deleted":
                deleted += 1
            elif info.get("status") != 404 and not ok:
                failures.append(info.get("error"))
        elif ok:
            indexed += 1
        else:
            failures.append(info.get("error"))
    if failures:
        raise RuntimeError(f"bulk 실패 {len(failures)}건: {str(failures[0])[:200]}")
    return indexed, deleted


def index_days(es: Elasticsearch, idb: psycopg.Connection, index: str, days: list[tuple[str, date]],
               batch: int) -> tuple[int, int]:
    """주어진 (user_key, stat_date)들의 문서를 다시 만든다. step_daily 행이 없거나 비활성이면 지운다."""
    total_indexed = total_deleted = 0
    now = datetime.now(timezone.utc)
    for part in chunks(days, batch):
        params = {"keys": [k for k, _ in part], "dates": [d for _, d in part]}
        with idb.cursor() as cur:
            cur.execute(DAILY_SQL, params)
            daily = {(r[0].strip(), r[1]): DailyRow(r[0].strip(), r[1], r[2], r[3], r[4], r[5], r[6])
                     for r in cur.fetchall()}
            cur.execute(HOURLY_SQL, params)
            hourly: dict[tuple[str, date], dict[int, int]] = {}
            for key, stat_date, hour, steps in cur.fetchall():
                hourly.setdefault((key.strip(), stat_date), {})[int(hour)] = int(steps)
        actions = []
        for key, stat_date in part:
            ident = (key.strip(), stat_date)
            row = daily.get(ident)
            if row is None:
                actions.append({"_op_type": "delete", "_index": index, "_id": doc_id(*ident)})
            else:
                actions.append({"_op_type": "index", "_index": index, "_id": doc_id(*ident),
                                "_source": build_doc(row, hourly.get(ident, {}), now)})
        indexed, deleted = run_bulk(es, actions)
        total_indexed += indexed
        total_deleted += deleted
    return total_indexed, total_deleted


def purge_inactive(es: Elasticsearch, idb: psycopg.Connection, index: str) -> int:
    """비활성 산책러의 문서를 모두 지운다(매 주기)."""
    with idb.cursor() as cur:
        cur.execute("SELECT user_key FROM insight.walker WHERE NOT is_active")
        keys = [r[0].strip() for r in cur.fetchall()]
    deleted = 0
    for part in chunks(keys, 1000):
        resp = es.delete_by_query(index=index, query={"terms": {"user_key": part}}, conflicts="proceed",
                                  refresh=True)
        deleted += int(resp.get("deleted", 0))
    return deleted


def reconcile(es: Elasticsearch, idb: psycopg.Connection, index: str, batch: int) -> tuple[int, int]:
    """색인 전체를 표와 맞춘다. 표에 없는(또는 비활성) 문서는 지우고, 빠진 문서는 넣는다."""
    es.indices.refresh(index=index)
    in_index = {hit["_id"] for hit in helpers.scan(es, index=index, query={"query": {"match_all": {}}},
                                                   _source=False, size=1000)}
    with idb.cursor() as cur:
        cur.execute(VALID_SQL)
        valid = {doc_id(k, d): (k.strip(), d) for k, d in cur.fetchall()}
    stale = sorted(in_index - set(valid))
    missing = [valid[i] for i in sorted(set(valid) - in_index)]
    _, deleted = run_bulk(es, [{"_op_type": "delete", "_index": index, "_id": i} for i in stale]) if stale else (0, 0)
    indexed, _ = index_days(es, idb, index, missing, batch) if missing else (0, 0)
    return indexed, deleted


def run_cycle(es: Elasticsearch, settings: Settings, cycle: int) -> None:
    with psycopg.connect(settings.dsn, autocommit=True, connect_timeout=10,
                         application_name="insight-indexer") as idb:
        try:
            created = ensure_index(es, settings.index)
            read_start = idb.execute("SELECT clock_timestamp()").fetchone()[0]
            last = None if created else read_checkpoint(idb, settings.index)
            since = since_for(last, settings.overlap, None if created else STATE.get("read_start")) or EPOCH
            with idb.cursor() as cur:
                cur.execute(CHANGED_SQL, {"since": since})
                changed_rows = cur.fetchall()
            changed = [(r[0].strip(), r[1]) for r in changed_rows]
            seen_max = max((r[2] for r in changed_rows), default=None)
            indexed, deleted = index_days(es, idb, settings.index, changed, settings.batch)
            purged = purge_inactive(es, idb, settings.index)
            fixed_in = fixed_out = 0
            if created or settings.reconcile_every <= 1 or cycle % settings.reconcile_every == 0:
                fixed_in, fixed_out = reconcile(es, idb, settings.index, settings.batch)
            new_last = max(filter(None, [last, seen_max]), default=None)
            save_checkpoint(idb, settings.index, new_last, indexed + fixed_in, deleted + purged + fixed_out, None)
            STATE["read_start"] = read_start
            if changed or purged or fixed_in or fixed_out or cycle == 0:
                log.info("바뀐 날 %d → 넣음 %d, 지움 %d, 비활성 지움 %d, 맞춤(넣음 %d 지움 %d), 체크포인트 %s",
                         len(changed), indexed, deleted, purged, fixed_in, fixed_out,
                         new_last.isoformat() if new_last else "-")
        except Exception as exc:
            record_error(idb, settings.index, short_error(exc))
            raise


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    logging.getLogger("elastic_transport").setLevel(logging.WARNING)
    signal.signal(signal.SIGTERM, lambda *_: STOP.set())
    signal.signal(signal.SIGINT, lambda *_: STOP.set())
    settings = Settings()
    es = Elasticsearch(settings.es_url, request_timeout=30, retry_on_timeout=True, max_retries=3)
    log.info("시작: 색인 %s, 주기 %ds, 겹침 %ds, 전체 맞춤 %d주기마다", settings.index, settings.interval,
             int(settings.overlap.total_seconds()), settings.reconcile_every)
    cycle = 0
    while not STOP.is_set():
        try:
            run_cycle(es, settings, cycle)
            cycle += 1
        except Exception as exc:
            log.error("주기 실패: %s", short_error(exc))
        STOP.wait(settings.interval)
    log.info("종료")


if __name__ == "__main__":
    main()
