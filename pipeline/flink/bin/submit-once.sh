#!/usr/bin/env bash
# insight_job.sql 틀을 채워 sql-client로 한 번 제출한다.
# 비밀번호가 든 채운 SQL과 sql-client 출력·로그는 임시 폴더에만 두고 끝나면 지운다. 화면에는 요약 줄만 보여 준다.
set -euo pipefail

: "${JOB_NAME:?JOB_NAME}"
: "${TOPIC_PREFIX:?TOPIC_PREFIX}"
: "${GROUP_ID:?GROUP_ID}"
: "${KAFKA_BOOTSTRAP:?KAFKA_BOOTSTRAP}"
: "${JDBC_URL:?JDBC_URL}"
: "${JDBC_USER:?JDBC_USER}"
: "${JDBC_PASSWORD:?JDBC_PASSWORD}"
export JOB_NAME TOPIC_PREFIX GROUP_ID KAFKA_BOOTSTRAP JDBC_URL JDBC_USER JDBC_PASSWORD

SQL_TEMPLATE="${SQL_TEMPLATE:-/opt/insight/sql/insight_job.sql}"

umask 077
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

envsubst '${JOB_NAME} ${TOPIC_PREFIX} ${GROUP_ID} ${KAFKA_BOOTSTRAP} ${JDBC_URL} ${JDBC_USER} ${JDBC_PASSWORD}' \
    < "$SQL_TEMPLATE" > "$work/job.sql"

# sql-client JVM은 잠깐만 뜬다. 컨테이너 메모리 상한 안에 들도록 힙을 작게 둔다.
export JVM_ARGS="${SQL_CLIENT_JVM_ARGS:--Xmx192m -XX:MaxMetaspaceSize=192m -XX:+UseSerialGC -XX:TieredStopAtLevel=1}"
export FLINK_LOG_DIR="$work/log"
mkdir -p "$FLINK_LOG_DIR"

status=0
/opt/flink/bin/sql-client.sh embedded -f "$work/job.sql" > "$work/out.txt" 2>&1 || status=$?

# 요약만 출력: 작업 ID, 오류 줄. 비밀번호·password가 든 줄은 빼고 보여 준다.
grep -E "Job ID|\[ERROR\]|Exception|Caused by" "$work/out.txt" \
    | grep -viF -- "$JDBC_PASSWORD" | grep -vi "password" | head -n 40 || true

if [ "$status" -ne 0 ] || grep -q "\[ERROR\]" "$work/out.txt"; then
    echo "제출 실패 (sql-client 종료 코드 $status)" >&2
    exit 1
fi
echo "제출 완료: $JOB_NAME"
