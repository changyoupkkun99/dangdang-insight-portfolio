#!/usr/bin/env bash
# JobManager REST(/jobs/overview)를 주기적으로 보고, 이름이 JOB_NAME인 작업이 살아 있지 않으면 SQL을 다시 제출한다.
# JobManager가 재시작되면(HA 없음) 작업이 사라지므로 이 고리가 되살린다. 오프셋은 Kafka 그룹에 커밋돼 있어 이어서 읽는다.
set -u

REST="${FLINK_REST_URL:-http://insight-flink-jm:8081}"
JOB_NAME="${JOB_NAME:-insight-stream}"
INTERVAL="${SUBMIT_CHECK_SECONDS:-30}"
export JOB_NAME

log() { echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) [insight-flink-submit] $*"; }

log "시작: $REST 에서 '$JOB_NAME' 작업을 ${INTERVAL}초마다 확인"
while true; do
    if ! overview="$(curl -fsS --max-time 10 "$REST/jobs/overview" 2>/dev/null)"; then
        log "JobManager REST 응답 없음, 기다림"
        sleep "$INTERVAL"; continue
    fi
    # 끝난 상태(FINISHED·CANCELED·FAILED)가 아닌 같은 이름의 작업 수
    alive="$(jq -r --arg n "$JOB_NAME" \
        '[.jobs[] | select(.name == $n and (.state | IN("FINISHED","CANCELED","FAILED") | not))] | length' \
        <<<"$overview" 2>/dev/null || echo "?")"
    if [ "$alive" = "0" ]; then
        slots="$(curl -fsS --max-time 10 "$REST/overview" 2>/dev/null | jq -r '."slots-available" // 0' 2>/dev/null || echo 0)"
        if [ "${slots:-0}" -ge 1 ] 2>/dev/null; then
            log "살아 있는 '$JOB_NAME' 없음 → 제출 (빈 슬롯 $slots)"
            if /opt/insight/bin/submit-once.sh; then log "제출 성공"; else log "제출 실패, 다음 확인 때 다시"; fi
        else
            log "살아 있는 '$JOB_NAME' 없음, 그러나 빈 슬롯이 없어 TaskManager를 기다림"
        fi
    elif [ "$alive" = "?" ]; then
        log "REST 응답을 읽지 못함"
    fi
    sleep "$INTERVAL"
done
