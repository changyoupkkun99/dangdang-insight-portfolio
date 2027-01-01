"""원천(운영 앱 DB, 읽기 전용)과 서비스 DB(insight) 읽기·쓰기.

원천 규칙(운영 DB 담당과의 약속):
- 열 단위 SELECT 권한만 있다. 아래 SQL은 허용된 열만 이름으로 고른다(* 금지).
    core.app_user(user_id, firebase_uid, is_active)
    core.step_daily(user_id, stat_date, steps, quality_flag, updated_at)
    core.step_interval(user_id, stat_date, bucket_start, steps, quality_flag, updated_at)
    core.public_nickname(user_id, nickname), core.public_nickname_block(user_id, other_user_id)
- 연결은 하나만 쓰고, 읽기 전용 세션 + autocommit으로 페이지마다 짧은 트랜잭션 하나씩만 연다(statement_timeout 30s,
  idle_in_transaction 60s, 연결 수 3 제한).
- 원문 UID와 user_id, 닉네임은 로그에 남기지 않는다. 이 파일은 행 내용을 출력하지 않는다.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Iterator

import psycopg

# 전체 백필 때 하한(원천 updated_at보다 확실히 이르다)
EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)

SOURCE_OPTIONS = "-c default_transaction_read_only=on -c statement_timeout=25000"

WALKER_SQL = "SELECT firebase_uid FROM core.app_user WHERE is_active"

# 앱 랭킹에 참여 중인 사람의 닉네임과 서로 차단한 짝(운영 쪽 작업이 매시 맞춘다)
NAMES_SQL = """
SELECT u.firebase_uid, n.nickname FROM core.public_nickname AS n
JOIN core.app_user AS u ON u.user_id = n.user_id WHERE u.is_active
"""
NAME_BLOCKS_SQL = """
SELECT a.firebase_uid, o.firebase_uid FROM core.public_nickname_block AS b
JOIN core.app_user AS a ON a.user_id = b.user_id JOIN core.app_user AS o ON o.user_id = b.other_user_id
"""

# 키셋 페이지: (updated_at, user_id, stat_date[, bucket_start]) 순서로 끊어 읽는다. user_id는 페이지 경계에만 쓴다.
DAILY_FIRST = """
SELECT u.firebase_uid, d.stat_date, d.steps, d.quality_flag, d.updated_at, d.user_id
FROM core.step_daily AS d
JOIN core.app_user AS u ON u.user_id = d.user_id
WHERE u.is_active AND d.updated_at >= %(since)s
ORDER BY d.updated_at, d.user_id, d.stat_date
LIMIT %(limit)s
"""
DAILY_NEXT = """
SELECT u.firebase_uid, d.stat_date, d.steps, d.quality_flag, d.updated_at, d.user_id
FROM core.step_daily AS d
JOIN core.app_user AS u ON u.user_id = d.user_id
WHERE u.is_active AND d.updated_at >= %(since)s
  AND (d.updated_at, d.user_id, d.stat_date) > (%(k_ts)s, %(k_uid)s, %(k_date)s)
ORDER BY d.updated_at, d.user_id, d.stat_date
LIMIT %(limit)s
"""
INTERVAL_FIRST = """
SELECT u.firebase_uid, i.stat_date, i.bucket_start, i.steps, i.quality_flag, i.updated_at, i.user_id
FROM core.step_interval AS i
JOIN core.app_user AS u ON u.user_id = i.user_id
WHERE u.is_active AND i.updated_at >= %(since)s
ORDER BY i.updated_at, i.user_id, i.stat_date, i.bucket_start
LIMIT %(limit)s
"""
INTERVAL_NEXT = """
SELECT u.firebase_uid, i.stat_date, i.bucket_start, i.steps, i.quality_flag, i.updated_at, i.user_id
FROM core.step_interval AS i
JOIN core.app_user AS u ON u.user_id = i.user_id
WHERE u.is_active AND i.updated_at >= %(since)s
  AND (i.updated_at, i.user_id, i.stat_date, i.bucket_start) > (%(k_ts)s, %(k_uid)s, %(k_date)s, %(k_bucket)s)
ORDER BY i.updated_at, i.user_id, i.stat_date, i.bucket_start
LIMIT %(limit)s
"""


def connect_source(dsn: str) -> psycopg.Connection:
    return psycopg.connect(
        dsn,
        autocommit=True,
        connect_timeout=10,
        application_name="insight-collector",
        options=SOURCE_OPTIONS,
    )


def connect_insight(dsn: str) -> psycopg.Connection:
    return psycopg.connect(dsn, autocommit=True, connect_timeout=10, application_name="insight-collector")


def source_now(src: psycopg.Connection) -> datetime:
    """원천 DB 시계로 지금 시각(읽기를 시작하기 직전에 잰다)."""
    with src.cursor() as cur:
        cur.execute("SELECT clock_timestamp()")
        return cur.fetchone()[0]


def source_active_uids(src: psycopg.Connection) -> list[str]:
    with src.cursor() as cur:
        cur.execute(WALKER_SQL)
        return [row[0] for row in cur.fetchall() if row[0]]


def source_names(src: psycopg.Connection) -> tuple[list[tuple], list[tuple]]:
    """((uid, 닉네임) 목록, (uid, 닉네임을 감출 상대 uid) 목록).

    운영 작업은 차단을 먼저, 닉네임을 나중에 저장한다. 그래서 닉네임을 먼저 읽으면 읽은 닉네임의 차단은 반드시 뒤에 읽힌다.
    """
    with src.cursor() as cur:
        cur.execute(NAMES_SQL)
        names = cur.fetchall()
        cur.execute(NAME_BLOCKS_SQL)
        return names, cur.fetchall()


def step_pages(src: psycopg.Connection, kind: str, since: datetime | None, page_size: int) -> Iterator[list[tuple]]:
    """바뀐 걸음 행을 페이지 단위로 돌려준다. 페이지마다 SELECT 하나(=짧은 트랜잭션 하나)."""
    if kind == "step_daily":
        first_sql, next_sql = DAILY_FIRST, DAILY_NEXT
    elif kind == "step_interval":
        first_sql, next_sql = INTERVAL_FIRST, INTERVAL_NEXT
    else:
        raise ValueError(kind)
    params: dict = {"since": since or EPOCH, "limit": page_size}
    sql = first_sql
    while True:
        with src.cursor() as cur:
            cur.execute(sql, params)
            rows = cur.fetchall()
        if not rows:
            return
        yield rows
        if len(rows) < page_size:
            return
        last = rows[-1]
        if kind == "step_daily":
            # (uid, stat_date, steps, flag, updated_at, user_id)
            params.update(k_ts=last[4], k_uid=last[5], k_date=last[1])
        else:
            # (uid, stat_date, bucket_start, steps, flag, updated_at, user_id)
            params.update(k_ts=last[5], k_uid=last[6], k_date=last[1], k_bucket=last[2])
        sql = next_sql


# ── 서비스 DB(insight) ────────────────────────────────────────────────────

def read_checkpoints(idb: psycopg.Connection) -> dict[str, datetime | None]:
    with idb.cursor() as cur:
        cur.execute("SELECT source, last_updated_at FROM insight.collect_checkpoint")
        return {source: last for source, last in cur.fetchall()}


def save_checkpoint(idb: psycopg.Connection, source: str, last_updated_at: datetime | None, sent: int,
                    error: str | None = None) -> None:
    with idb.cursor() as cur:
        cur.execute(
            """
            INSERT INTO insight.collect_checkpoint AS c
                (source, last_updated_at, last_run_at, last_sent, total_sent, last_error)
            VALUES (%(source)s, %(last)s, now(), %(sent)s, %(sent)s, %(error)s)
            ON CONFLICT (source) DO UPDATE SET
                last_updated_at = COALESCE(EXCLUDED.last_updated_at, c.last_updated_at),
                last_run_at = now(),
                last_sent = EXCLUDED.last_sent,
                total_sent = c.total_sent + EXCLUDED.last_sent,
                last_error = EXCLUDED.last_error
            """,
            {"source": source, "last": last_updated_at, "sent": sent, "error": error},
        )


def record_error(idb: psycopg.Connection, source: str, error: str) -> None:
    """실패: 체크포인트와 누적 건수는 그대로 두고 오류와 시각만 남긴다."""
    with idb.cursor() as cur:
        cur.execute(
            """
            INSERT INTO insight.collect_checkpoint AS c (source, last_run_at, last_sent, total_sent, last_error)
            VALUES (%(source)s, now(), 0, 0, %(error)s)
            ON CONFLICT (source) DO UPDATE SET last_run_at = now(), last_error = EXCLUDED.last_error
            """,
            {"source": source, "error": error[:500]},
        )


def replace_names(idb: psycopg.Connection, names: dict[str, str], blocks: set[tuple[str, str]]) -> tuple[int, int]:
    """닉네임 사본을 원천과 똑같이 맞춘다. (지운 수, 새로 쓰거나 바꾼 수). 한 트랜잭션이라 중간 상태가 보이지 않는다."""
    keys, pairs = sorted(names), sorted(blocks)
    left, right = [a for a, _ in pairs], [b for _, b in pairs]
    with idb.transaction(), idb.cursor() as cur:
        cur.execute(
            """DELETE FROM insight.walker_name_block AS b WHERE NOT EXISTS (
                   SELECT 1 FROM unnest(%s::text[], %s::text[]) AS p(a, b2)
                   WHERE p.a = b.user_key::text AND p.b2 = b.other_key::text)""", (left, right))
        cur.execute(
            """INSERT INTO insight.walker_name_block (user_key, other_key)
               SELECT a, b2 FROM unnest(%s::text[], %s::text[]) AS p(a, b2) ON CONFLICT DO NOTHING""", (left, right))
        cur.execute("DELETE FROM insight.walker_name WHERE NOT (user_key::text = ANY(%s::text[]))", (keys,))
        removed = max(cur.rowcount, 0)
        cur.execute(
            """INSERT INTO insight.walker_name AS n (user_key, nickname)
               SELECT k, v FROM unnest(%s::text[], %s::text[]) AS p(k, v)
               ON CONFLICT (user_key) DO UPDATE SET nickname = EXCLUDED.nickname, updated_at = now()
               WHERE n.nickname <> EXCLUDED.nickname""", (keys, [names[k] for k in keys]))
        return removed, max(cur.rowcount, 0)


def insight_walker_sets(idb: psycopg.Connection) -> tuple[set[str], set[str]]:
    """(활성 키, 비활성인데 걸음 사본이 남은 키)."""
    with idb.cursor() as cur:
        cur.execute("SELECT user_key FROM insight.walker WHERE is_active")
        active = {row[0].strip() for row in cur.fetchall()}
        cur.execute(
            """
            SELECT w.user_key FROM insight.walker AS w
            WHERE NOT w.is_active
              AND (EXISTS (SELECT 1 FROM insight.step_daily AS d WHERE d.user_key = w.user_key)
                   OR EXISTS (SELECT 1 FROM insight.step_interval AS i WHERE i.user_key = w.user_key))
            """
        )
        leftover = {row[0].strip() for row in cur.fetchall()}
    return active, leftover


__all__ = [
    "EPOCH", "connect_source", "connect_insight", "source_active_uids", "step_pages",
    "source_names", "replace_names",
    "read_checkpoints", "save_checkpoint", "record_error", "insight_walker_sets",
]
