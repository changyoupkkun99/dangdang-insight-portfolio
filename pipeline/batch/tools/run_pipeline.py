"""Airflow 없이 insight_daily 작업을 차례로 돌린다(연습용 DB 시험·디버깅). batch_run에도 남는다.

    docker compose run --rm --no-deps -e INSIGHT_SCRATCH_DB=insight_scratch \
        -e INSIGHT_HDFS_BASE=hdfs://insight-namenode:8020/scratch insight-airflow-scheduler \
        python /opt/insight/tools/run_pipeline.py --target 2026-12-20

--absent-key는 HDFS 사본(날짜 폴더+월 폴더)에 그 계정 행이 하나도 없는지 확인한다(합성 키로만 쓴다).
출력은 건수·집계뿐이다.
"""
from __future__ import annotations

import argparse
import json
import logging
import sys

sys.path.insert(0, "/opt/insight")
from jobs import config, hdfs_store, spark_util  # noqa: E402
from jobs.dates import parse_date  # noqa: E402
from jobs.runner import TASKS, run_job  # noqa: E402


def count_key_in_hdfs(key: str) -> dict[str, int]:
    spark = spark_util.get_spark("insight-check-absent")
    try:
        out = {}
        for table in hdfs_store.TABLES:
            df = hdfs_store.read_table(spark, table, config.hdfs_base())
            out[table] = df.filter(df.user_key == key).count()
        return out
    finally:
        spark.stop()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--target", required=True)
    ap.add_argument("--tasks", default=",".join(TASKS))
    ap.add_argument("--compact", action="store_true")
    ap.add_argument("--absent-key")
    args = ap.parse_args()
    logging.basicConfig(level=logging.WARNING)

    target = parse_date(args.target)
    options = {"compact": True} if args.compact else {}
    for task in [t.strip() for t in args.tasks.split(",") if t.strip()]:
        result = run_job(task, target, options)
        print(json.dumps({"task": task, **result}, ensure_ascii=False, default=str))
    if args.absent_key:
        found = count_key_in_hdfs(args.absent_key)
        print(json.dumps({"absent_check": found, "ok": not any(found.values())}, ensure_ascii=False))
        if any(found.values()):
            raise SystemExit(1)


if __name__ == "__main__":
    main()
