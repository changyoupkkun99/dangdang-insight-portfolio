"""댕댕 인사이트 일 배치 `insight_daily` (F1304·F1307·F1305·F1312·F1315).

매일 서울 03:30(앱 운영 집계가 끝난 뒤). 대상 날짜 = 서울 기준 어제.

    load_hdfs → aggregate → trend → recommend → compact

- **load_hdfs**: 서비스 원본(insight.step_daily·step_interval)을 HDFS Parquet 날짜 폴더
  `/dangdang/<표>/dt=YYYY-MM-DD/`로 다시 쓴다(원본 전체, 스테이징 후 폴더째 교체 → 삭제된 계정은 다음 날 사라짐).
- **aggregate**: 28일 창 → `insight.user_metric`, `insight.peer_distribution` (snapshot_date = 대상 날짜).
- **trend**: 최근 26주(월요일 시작) → `insight.weekly_trend`, `insight.weekly_overall`.
- **recommend**: 31차원 걷기 패턴 → `insight.walk_pattern`, pgvector 코사인 거리 → `insight.similar_walker`(5명).
- **compact**: 매월 1일에만 지난달 날짜 폴더를 월 폴더 하나로 합친다(그 밖의 날은 건너뜀).

각 작업은 `insight.batch_run`에 시작(running)과 끝(success/failed, 입력·출력 건수, detail)을 남긴다.
수동 실행: `airflow dags trigger insight_daily -c '{"target_date": "2026-12-20"}'`
"""
from __future__ import annotations

from datetime import timedelta

import pendulum
from airflow import DAG
from airflow.models.param import Param
from airflow.operators.python import PythonOperator

TASK_IDS = ("load_hdfs", "aggregate", "trend", "recommend", "compact")


def _callable(task_id: str):
    def _run(**context):
        # 무거운 모듈(pyspark 등)은 DAG를 읽을 때가 아니라 작업이 돌 때 불러온다.
        from jobs.runner import run_task

        return run_task(task_id, context)

    _run.__name__ = f"run_{task_id}"
    return _run


with DAG(
    dag_id="insight_daily",
    description="걸음 원본 → HDFS → Spark 28일 지표·주간 추이·비슷한 산책러",
    schedule="30 3 * * *",
    start_date=pendulum.datetime(2026, 12, 1, tz="Asia/Seoul"),
    catchup=False,
    max_active_runs=1,
    max_active_tasks=1,
    default_args={
        "owner": "dangdang-insight",
        "retries": 1,
        "retry_delay": timedelta(minutes=5),
        "execution_timeout": timedelta(minutes=40),
    },
    params={
        "target_date": Param(None, type=["null", "string"], title="대상 날짜",
                             description="YYYY-MM-DD. 비우면 서울 기준 어제"),
        "compact": Param(False, type="boolean", title="월 합치기 강제",
                         description="켜면 1일이 아니어도 지난달 날짜 폴더를 월 폴더로 합친다"),
    },
    tags=["insight", "hdfs", "spark", "pgvector"],
    doc_md=__doc__,
) as dag:
    previous = None
    for task_id in TASK_IDS:
        task = PythonOperator(task_id=task_id, python_callable=_callable(task_id))
        if previous is not None:
            previous >> task
        previous = task
