"""Airflow 작업에서 부르는 입구.

대상 날짜를 정하고, insight.batch_run에 running 행을 남긴 뒤 작업을 돌리고,
끝나면 success(입력·출력 건수, detail) 또는 failed(오류 요약)로 바꾼다.
로그·기록에는 건수와 집계만 남기고 user_key나 원본 행은 남기지 않는다.
"""
from __future__ import annotations

import importlib
import logging
from typing import Any, Mapping

from . import config
from .dates import resolve_target_date

log = logging.getLogger(__name__)

TASKS = ("load_hdfs", "aggregate", "trend", "recommend", "compact")


def _mask_password() -> None:
    try:
        from airflow.utils.log.secrets_masker import mask_secret
    except ImportError:  # Airflow 밖(시험)
        return
    pw = config.password()
    if pw:
        mask_secret(pw)


def options_from(conf: Mapping[str, Any] | None, params: Mapping[str, Any] | None) -> dict[str, Any]:
    merged: dict[str, Any] = {}
    for source in (params or {}, conf or {}):
        for k, v in source.items():
            if v not in (None, ""):
                merged[k] = v
    return merged


def run_task(task_id: str, context: Mapping[str, Any]) -> dict[str, Any]:
    _mask_password()
    dag_run = context["dag_run"]
    conf = dict(getattr(dag_run, "conf", None) or {})
    params = dict(context.get("params") or {})
    target = resolve_target_date(
        run_type=getattr(dag_run, "run_type", "manual"),
        logical_date=context["logical_date"],
        data_interval_end=context.get("data_interval_end"),
        conf=conf,
        params=params,
    )
    options = options_from(conf, params)
    result = run_job(task_id, target, options)
    return {k: result[k] for k in ("target_date", "rows_in", "rows_out")}   # XCom에는 건수만


def run_job(task_id: str, target, options: Mapping[str, Any]) -> dict[str, Any]:
    """대상 날짜가 정해진 작업 하나를 돌리고 batch_run에 남긴다(Airflow 밖에서도 쓴다)."""
    if task_id not in TASKS:
        raise ValueError(f"모르는 작업: {task_id}")
    from .db import BatchRunLog

    log.info("insight_daily.%s 대상 날짜 %s (DB %s)", task_id, target, config.database_name())
    record = BatchRunLog(config.DAG_ID, task_id, target)
    record.start()
    try:
        module = importlib.import_module(f"jobs.{task_id}")
        rows_in, rows_out, detail = module.run(target, options)
    except BaseException as exc:
        message = config.redact(f"{type(exc).__name__}: {exc}")[:800]
        try:
            record.finish("failed", detail={"error": message})
        finally:
            raise
    record.finish("success", rows_in, rows_out, detail)
    log.info("insight_daily.%s 완료: 입력 %s, 출력 %s, detail %s", task_id, rows_in, rows_out,
             {k: v for k, v in detail.items() if k not in ("tables", "watermarks")})
    return {"target_date": target.isoformat(), "rows_in": rows_in, "rows_out": rows_out, "detail": detail}
