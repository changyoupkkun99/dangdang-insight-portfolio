#!/usr/bin/env bash
# 스트림 경로 시험(가짜 데이터만). 서버 ~/dangdang-insight 에서:  bash pipeline/flink/tests/run_scratch_test.sh
#
#   1. 시험 DB insight_scratch(같은 스키마)와 시험 토픽 insight.test.* 를 만든다
#   2. 시험 Flink 작업 insight-stream-test 를 제출한다(TaskManager 두 번째 슬롯, 운영 작업과 따로)
#   3. scratch_e2e.py: 가공 값·시각·멱등 upsert·계정 삭제 확인
#   4. scratch_index_e2e.py: nori 색인·검색·비활성 계정 문서 삭제 확인(시험 색인 insight-test-step-daily)
#   5. 끝나면(실패해도) 시험 작업 취소, 시험 DB·시험 토픽 삭제
# 운영 토픽·운영 insight 표·운영 색인은 건드리지 않는다.
set -euo pipefail
cd "$(dirname "$0")/../../.."

TOPICS="insight.test.walker insight.test.step.daily insight.test.step.interval"
JOB=insight-stream-test

jm_rest() { docker compose exec -T insight-flink-jm curl -fsS "$@"; }

cleanup() {
    echo "== 정리"
    jid="$(jm_rest localhost:8081/jobs/overview 2>/dev/null \
        | jq -r --arg n "$JOB" '.jobs[] | select(.name == $n and .state == "RUNNING") | .jid' || true)"
    for id in $jid; do jm_rest -X PATCH "localhost:8081/jobs/$id?mode=cancel" >/dev/null && echo "시험 작업 취소 $id"; done
    sleep 3
    docker compose exec -T insight-db psql -U insight_admin -d postgres -qc "DROP DATABASE IF EXISTS insight_scratch" \
        && echo "시험 DB 삭제"
    docker compose run --rm --no-deps --entrypoint /bin/bash -e TOPICS="$TOPICS" insight-topic-init -c '
        for t in $TOPICS; do
            case "$t" in insight.test.*) /opt/kafka/bin/kafka-topics.sh --bootstrap-server "$KAFKA_BOOTSTRAP" --delete --if-exists --topic "$t" ;; esac
        done' 2>/dev/null && echo "시험 토픽 삭제"
}
trap cleanup EXIT

echo "== 시험 DB"
docker compose exec -T insight-db psql -U insight_admin -d postgres -v ON_ERROR_STOP=1 -q \
    -c "DROP DATABASE IF EXISTS insight_scratch" -c "CREATE DATABASE insight_scratch"
docker compose exec -T insight-db psql -U insight_admin -d insight_scratch -v ON_ERROR_STOP=1 -q < db/init/001_insight.sql 2>&1 \
    | grep -v NOTICE || true
docker compose exec -T insight-db psql -U insight_admin -d insight_scratch -v ON_ERROR_STOP=1 -q < db/init/002_grants.sql

echo "== 시험 토픽"
docker compose run --rm --no-deps -e INSIGHT_TOPICS="$TOPICS" insight-topic-init 2>&1 | grep -E "Created|already|Error" || true

echo "== 시험 Flink 작업 제출"
docker compose run --rm --no-deps -e JOB_NAME="$JOB" -e TOPIC_PREFIX=insight.test -e GROUP_ID=insight-flink-test \
    -e JDBC_URL=jdbc:postgresql://insight-db:5432/insight_scratch \
    insight-flink-submit /opt/insight/bin/submit-once.sh 2>&1 | grep -vE "Picked up|orphan|Container"
for _ in $(seq 1 30); do
    state="$(jm_rest localhost:8081/jobs/overview | jq -r --arg n "$JOB" '[.jobs[] | select(.name == $n) | .state] | last')"
    [ "$state" = RUNNING ] && break
    sleep 2
done
echo "시험 작업 상태: $state"

echo "== Flink 가공 시험"
docker compose run --rm --no-deps -v "$PWD/pipeline/flink/tests:/tests:ro" -e PYTHONPATH=/app \
    insight-collector python /tests/scratch_e2e.py 2>&1 | grep -vE "orphan|Container"

echo "== 색인 시험"
docker compose run --rm --no-deps -v "$PWD/pipeline/search/indexer/tests:/tests:ro" -e PYTHONPATH=/app \
    insight-indexer python /tests/scratch_index_e2e.py 2>&1 | grep -vE "orphan|Container"
