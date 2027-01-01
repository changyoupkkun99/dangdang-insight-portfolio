#!/bin/bash
# 처음 한 번만 실행된다. 역할 비밀번호는 환경변수에서 psql 변수로 넘긴다(파일·로그에 남기지 않음).
set -euo pipefail
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v pipeline_pw="$INSIGHT_PIPELINE_PASSWORD" -v web_pw="$INSIGHT_WEB_PASSWORD" -v airflow_pw="$AIRFLOW_DB_PASSWORD" <<'EOSQL'
CREATE ROLE insight_pipeline LOGIN PASSWORD :'pipeline_pw';   -- 수집기·Flink·색인기·배치(쓰기)
CREATE ROLE insight_web LOGIN PASSWORD :'web_pw';             -- Django(파이프라인 표는 읽기만)
CREATE ROLE airflow LOGIN PASSWORD :'airflow_pw';             -- Airflow 메타데이터
CREATE DATABASE airflow OWNER airflow;
EOSQL
