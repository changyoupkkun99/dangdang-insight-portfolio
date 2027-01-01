"""insight DB 쓰기 도우미 (psycopg2).

- 결과 표는 표마다 한 트랜잭션으로 바꾼다(범위 DELETE → 새 행 INSERT → 비활성 계정 정리 → COMMIT).
  중간에 실패하면 ROLLBACK되어 이전 결과가 그대로 남는다.
- insight.batch_run은 따로 자동 커밋 연결로 남긴다(작업이 실패해도 기록은 남게).
"""
from __future__ import annotations

import json
import logging
from datetime import date
from typing import Any, Iterable, Mapping, Sequence

import psycopg2
import psycopg2.extras

from . import config

log = logging.getLogger(__name__)

# 계정 삭제(walker.is_active=false) 뒤에 끼어든 행이 결과 표에 남지 않게 같은 트랜잭션에서 지운다.
INACTIVE_KEYS = "SELECT user_key FROM insight.walker WHERE NOT is_active"


def connect(application: str = "insight-batch"):
    return psycopg2.connect(config.dsn(), application_name=application, connect_timeout=10)


def _json(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, default=str)


def replace_rows(
    conn,
    *,
    table: str,
    columns: Sequence[str],
    rows: Iterable[Mapping[str, Any]],
    delete_sql: str,
    delete_params: Sequence[Any] = (),
    template: str | None = None,
    purge_sql: str | None = None,
) -> dict[str, int]:
    """한 트랜잭션으로 범위를 지우고 새 행을 넣는다. 반환: deleted, inserted, purged."""
    values = [tuple(r[c] for c in columns) for r in rows]
    with conn:
        with conn.cursor() as cur:
            cur.execute(delete_sql, tuple(delete_params))
            deleted = cur.rowcount
            if values:
                psycopg2.extras.execute_values(
                    cur,
                    f"INSERT INTO {table} ({', '.join(columns)}) VALUES %s",
                    values,
                    template=template,
                    page_size=500,
                )
            purged = 0
            if purge_sql:
                cur.execute(purge_sql)
                purged = cur.rowcount
    return {"deleted": deleted, "inserted": len(values), "purged": purged}


class BatchRunLog:
    """insight.batch_run 한 줄: running → success/failed."""

    def __init__(self, dag_id: str, task_id: str, target_date: date):
        self.dag_id = dag_id
        self.task_id = task_id
        self.target_date = target_date
        self.run_id: int | None = None

    def _execute(self, sql: str, params: Sequence[Any]) -> Any:
        conn = connect(f"insight-batch-{self.task_id}-log")
        try:
            conn.autocommit = True
            with conn.cursor() as cur:
                cur.execute(sql, tuple(params))
                return cur.fetchone() if cur.description else None
        finally:
            conn.close()

    def start(self) -> int:
        # 한 번에 한 실행만 돈다(max_active_runs=1). 남아 있는 running은 끝나지 못한 이전 시도다.
        self._execute(
            "UPDATE insight.batch_run SET status = 'failed', finished_at = now(), "
            "detail = detail || %s::jsonb WHERE dag_id = %s AND task_id = %s AND status = 'running'",
            (_json({"error": "이전 시도가 끝나지 못하고 중단됨"}), self.dag_id, self.task_id),
        )
        row = self._execute(
            "INSERT INTO insight.batch_run (dag_id, task_id, target_date, status) "
            "VALUES (%s, %s, %s, 'running') RETURNING run_id",
            (self.dag_id, self.task_id, self.target_date),
        )
        self.run_id = int(row[0])
        return self.run_id

    def finish(self, status: str, rows_in: int | None = None, rows_out: int | None = None,
               detail: Mapping[str, Any] | None = None) -> None:
        if self.run_id is None:
            return
        self._execute(
            "UPDATE insight.batch_run SET status = %s, rows_in = %s, rows_out = %s, "
            "detail = %s::jsonb, finished_at = now() WHERE run_id = %s",
            (status, rows_in, rows_out, _json(dict(detail or {})), self.run_id),
        )


def last_success_detail(dag_id: str, task_id: str) -> dict[str, Any]:
    conn = connect(f"insight-batch-{task_id}")
    try:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT detail FROM insight.batch_run WHERE dag_id = %s AND task_id = %s "
                "AND status = 'success' ORDER BY finished_at DESC NULLS LAST LIMIT 1",
                (dag_id, task_id),
            )
            row = cur.fetchone()
        conn.rollback()
        return dict(row[0]) if row and row[0] else {}
    finally:
        conn.close()
