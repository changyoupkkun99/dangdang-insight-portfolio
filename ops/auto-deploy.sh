#!/usr/bin/env bash
# 댕댕 인사이트 자동 배포: GitLab master가 바뀌면 OCI 서버(~/dangdang-insight)에 반영한다.
# 서버 cron이 1분마다 부른다. 설치·멈추기·기록 보기는 docs/usage.md "자동 배포".
#
# 지키는 것
# - compose는 서비스 이름을 적고 `build <서비스>` / `up -d --no-deps <서비스>`로만 부른다.
# - .env, tailscale/ 같은 서버 전용 파일은 덮어쓰지도 지우지도 않는다.
# - 빌드가 실패하면 돌던 컨테이너는 그대로 둔다. 실패한 커밋은 다음 커밋이 올 때까지 다시 빌드하지 않는다.
# - 이미지·빌드 캐시를 지우지 않는다(서버 공용, 정리는 소유자가 한다).
# - 이 파일은 서버의 ~/.local/bin/insight-auto-deploy 에 복사해 쓴다. 저장소의 이 파일이 바뀌어도
#   서버의 배포 방식은 소유자가 다시 설치할 때까지 그대로다.
set -uo pipefail
export PATH=/usr/local/bin:/usr/bin:/bin
export GIT_TERMINAL_PROMPT=0

SRC="${INSIGHT_SRC:-$HOME/dangdang-insight-git}"            # GitLab 저장소 사본(작업 트리)
DST="${INSIGHT_DST:-$HOME/dangdang-insight}"                # compose 폴더(.env는 여기에만)
STATE="${INSIGHT_DEPLOY_STATE:-$HOME/.local/state/insight-deploy}"
CRED="${INSIGHT_DEPLOY_CRED:-$HOME/.config/insight-deploy/git-credentials}"
BRANCH="${INSIGHT_BRANCH:-master}"
MIN_FREE_GB=3

mkdir -p "$STATE"
LOG="$STATE/deploy.log"
log() { echo "$(TZ=Asia/Seoul date '+%F %T') $*" >>"$LOG"; }
# 같은 내용이면 한 번만 남긴다(1분마다 같은 줄이 쌓이지 않게)
log_once() {
    local key="$1"; shift
    if [ "$(cat "$STATE/once.$key" 2>/dev/null)" != "$*" ]; then
        log "$*"; printf '%s' "$*" >"$STATE/once.$key"
    fi
}
clear_once() { rm -f "$STATE/once.$1"; }

exec 9>"$STATE/lock"
flock -n 9 || exit 0
[ -e "$STATE/paused" ] && exit 0

if [ ! -s "$CRED" ]; then
    log_once cred "GitLab 읽기 토큰이 아직 없어 기다림"
    exit 0
fi
clear_once cred

cd "$SRC" || { log_once src "저장소 사본이 없음: $SRC"; exit 1; }
if ! git -c credential.helper= -c "credential.helper=store --file=$CRED" \
        fetch -q origin "+refs/heads/$BRANCH:refs/remotes/origin/$BRANCH" 2>"$STATE/fetch.err"; then
    log_once fetch "GitLab에서 받아 오기 실패: $(tr '\n' ' ' <"$STATE/fetch.err" | cut -c1-200)"
    exit 1
fi
clear_once fetch

new="$(git rev-parse "refs/remotes/origin/$BRANCH")"
old="$(cat "$STATE/deployed" 2>/dev/null || true)"
[ "$new" = "$old" ] && exit 0
[ "$new" = "$(cat "$STATE/failed" 2>/dev/null || true)" ] && exit 0

short() { printf '%.7s' "$1"; }
fail() { log "배포 실패 $(short "$new"): $*"; echo "$new" >"$STATE/failed"; exit 1; }

# 바뀐 파일과 지워진 파일
if [ -n "$old" ] && git cat-file -e "$old^{commit}" 2>/dev/null; then
    changed="$(git diff --name-only "$old" "$new")"
    deleted="$(git diff --name-only --diff-filter=D "$old" "$new")"
else
    changed="$(git ls-tree -r --name-only "$new")"
    deleted=""
fi

# 바뀐 경로 → 다시 빌드할 서비스. 실행 중에 폴더째 붙어 있는 것(DAG·Spark 작업)은 빌드 없이 바로 반영된다.
declare -A build=()
db_changed=0
while IFS= read -r f; do
    [ -z "$f" ] && continue
    case "$f" in
        frontend/*|backend/*|web.Dockerfile|.dockerignore) build[insight-web]=1 ;;
        pipeline/collector/*) build[insight-collector]=1 ;;
        pipeline/search/es/*) build[insight-es]=1 ;;
        pipeline/search/indexer/*) build[insight-indexer]=1 ;;
        pipeline/flink/*) build[insight-flink-jm]=1; build[insight-flink-tm]=1; build[insight-flink-submit]=1 ;;
        pipeline/hdfs/*) build[insight-namenode]=1; build[insight-datanode]=1 ;;
        pipeline/batch/dags/*|pipeline/batch/jobs/*|pipeline/batch/tests/*|pipeline/batch/tools/*) ;;
        pipeline/batch/*) build[insight-airflow-scheduler]=1 ;;
        db/*) db_changed=1 ;;
        *.md|docs/*|*.pdf|ops/*|.gitignore|*.env.example) ;;
        docker-compose.yml|compose/*) ;;   # 설정만 바뀐 서비스는 아래 up이 알아서 다시 만든다
        pipeline/*) build[ALL]=1 ;;        # 모르는 파이프라인 경로: 전부 빌드(바뀌지 않은 층은 캐시)
        *) ;;
    esac
done <<<"$changed"

# 새벽 배치(03:30 KST) 도중에는 Airflow를 다시 띄우지 않는다
if [ -n "${build[insight-airflow-scheduler]:-}${build[ALL]:-}" ]; then
    now="$(TZ=Asia/Seoul date +%H%M)"
    if [ "$now" -ge 0320 ] && [ "$now" -lt 0500 ]; then
        log_once window "$(short "$new")는 Airflow를 다시 빌드해야 해서 새벽 배치가 끝난 05:00 KST 뒤에 배포"
        exit 0
    fi
fi
clear_once window

if [ "${#build[@]}" -gt 0 ]; then
    free_gb="$(df -BG --output=avail / | tail -1 | tr -dc 0-9)"
    if [ "${free_gb:-0}" -lt "$MIN_FREE_GB" ]; then
        log_once disk "디스크 여유가 ${free_gb}GB라 빌드하지 않고 기다림(${MIN_FREE_GB}GB 이상 필요)"
        exit 1
    fi
fi
clear_once disk

log "배포 시작 $(short "${old:-없음}") → $(short "$new"): $(git log -1 --format='%an, %s' "$new" | cut -c1-120)"
git checkout -q --detach --force "$new" || fail "체크아웃 실패"

# 파일 옮기기: 덮어쓰기만 하고(--delete 없음), 서버 전용 파일은 건너뛴다
rsync -rlt -c \
    --exclude=.git --exclude=.env --exclude='.env.bak*' --exclude=/tailscale/ --exclude=/compose.tunnel.yml \
    --exclude=/deploy/ --exclude=node_modules --exclude=.venv --exclude=__pycache__ --exclude=dist \
    --exclude='/*.pdf' --exclude=/backend/.build-commit \
    "$SRC/" "$DST/" 2>>"$LOG" || fail "파일 옮기기 실패"

# 저장소에서 지운 코드 파일은 서버 사본에서도 지운다(서버 전용 경로와 .env는 건드리지 않음)
removed=0
while IFS= read -r f; do
    [ -z "$f" ] && continue
    case "$f" in
        ..*|*/../*|/*|.env|*/.env|.env.*|tailscale/*|deploy/*|compose.tunnel.yml) continue ;;
    esac
    if [ -f "$DST/$f" ] && [ ! -e "$SRC/$f" ]; then rm -f -- "$DST/$f" && removed=$((removed + 1)); fi
done <<<"$deleted"
[ "$removed" -gt 0 ] && log "저장소에서 지운 파일 ${removed}개를 서버 사본에서도 지움"

cd "$DST" || fail "compose 폴더가 없음"
docker compose config -q 2>>"$LOG" || fail "compose 설정 검사 실패"

# 늘 떠 있어야 하는 서비스(프로필 없고 restart가 no가 아닌 것)
mapfile -t services < <(docker compose config --format json 2>/dev/null | python3 -c '
import json, sys
for name, svc in json.load(sys.stdin)["services"].items():
    if not svc.get("profiles") and svc.get("restart", "no") != "no":
        print(name)
')
[ "${#services[@]}" -gt 0 ] || fail "서비스 목록을 읽지 못함"

targets=()
if [ -n "${build[ALL]:-}" ]; then
    for s in "${services[@]}"; do
        docker compose config --format json 2>/dev/null | python3 -c 'import json,sys; sys.exit(0 if "build" in json.load(sys.stdin)["services"][sys.argv[1]] else 1)' "$s" && targets+=("$s")
    done
else
    for s in "${!build[@]}"; do targets+=("$s"); done
fi

: >"$STATE/build.log"
if [ "${#targets[@]}" -gt 0 ]; then
    # 웹 이미지에 커밋을 넣어 /api/health 의 commit 으로 보이게 한다
    for s in "${targets[@]}"; do [ "$s" = insight-web ] && echo "$new" >"$DST/backend/.build-commit"; done
    log "빌드: ${targets[*]}"
    nice -n 10 docker compose build "${targets[@]}" >>"$STATE/build.log" 2>&1 \
        || fail "빌드 실패(돌던 컨테이너는 그대로). 자세히: $STATE/build.log"
fi

# 이미지나 설정이 바뀐 서비스만 다시 만들어진다
docker compose up -d --no-deps "${services[@]}" >>"$STATE/build.log" 2>&1 || fail "컨테이너 올리기 실패. 자세히: $STATE/build.log"
# 컨테이너 이름은 dangdang-insight-<서비스>-1
recreated="$(grep -Eo 'dangdang-insight-insight-[a-z0-9-]+-1 +Recreated' "$STATE/build.log" | sed -E 's/^dangdang-insight-//; s/-1 +Recreated$//' | sort -u | tr '\n' ' ')"

# 확인: 모두 떠 있고(건강 검사가 있으면 healthy), 웹 /api/health 가 ok
ok=0
for _ in $(seq 1 36); do
    bad="$(docker compose ps --format '{{.Service}} {{.State}} {{.Health}}' "${services[@]}" 2>/dev/null \
        | awk '$2 != "running" || ($3 != "" && $3 != "healthy")')"
    if [ -z "$bad" ] && docker compose exec -T insight-web python -c \
        "import json,urllib.request,sys; sys.exit(0 if json.load(urllib.request.urlopen('http://localhost:8000/api/health/', timeout=10)).get('status')=='ok' else 1)" \
        >/dev/null 2>&1; then
        ok=1; break
    fi
    sleep 5
done
[ "$ok" = 1 ] || fail "배포 뒤 확인 실패: $(echo "${bad:-웹 health 응답 없음}" | tr '\n' ';' | cut -c1-200)"

echo "$new" >"$STATE/deployed"
rm -f "$STATE/failed"
msg="배포 완료 $(short "$new") (다시 만든 서비스: ${recreated:-없음})"
[ "$db_changed" = 1 ] && msg="$msg · db/ 변경은 자동 적용하지 않음(수동 적용 필요)"
log "$msg"
