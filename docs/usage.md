# 사용 방법과 구조

댕댕 인사이트를 띄우고, 시험하고, 서버에 배포하는 방법이다. 서비스 소개는 [README](../README.md), 기획서는 [plan.md](plan.md),
API는 [api-spec.md](api-spec.md), 파이프라인 표·토픽·색인의 약속은 [contract/pipeline-contract.md](contract/pipeline-contract.md)에 있다.

## 폴더 구조

```
final-pjt/
├── README.md                짧은 소개(기획서는 docs/plan.md)
├── docker-compose.yml       전체 구성: insight-db, insight-web, insight-tunnel + 아래 두 파일 include
├── compose/
│   ├── stream.yml           수집기·Kafka 토픽·Flink·Elasticsearch·색인기
│   └── batch.yml            HDFS·Airflow(+Spark)
├── web.Dockerfile           Vue 빌드 + Django(gunicorn, WhiteNoise) 한 이미지
├── .env.example             서버 .env 양식(값은 서버에만, 커밋하지 않음)
├── db/init/                 insight 스키마·역할·권한·삭제 트리거(001_insight.sql, 002_grants.sql)
├── backend/                 Django API (insight 앱: 인증, 통계, 검색, AI, 최애 캐릭터, 파이프라인 상태)
├── frontend/                Vue 3 화면 (Vite, vitest)
├── pipeline/
│   ├── collector/           수집기 (Python, 운영 DB → Kafka)
│   ├── flink/               Flink SQL 작업과 제출기
│   ├── search/              Elasticsearch(nori) 이미지와 색인기
│   ├── hdfs/                Hadoop 3.4.3 arm64 이미지
│   ├── batch/               Airflow DAG insight_daily와 Spark 작업
│   ├── README-stream.md     스트림 단계 실행·확인
│   └── README-batch.md      배치 단계 실행·확인
└── docs/                    기획서(plan.md), API 명세, 계약, 데이터 흐름 그림(pipeline.svg → pipeline.png), 화면 캡처
```

## 로컬에서 화면 보기

필요한 것: Node 22 이상.

```sh
cd frontend
npm ci
VITE_FIXTURES=1 npm run dev        # 예시 데이터와 가짜 로그인으로 모든 화면(개발 서버에서만, 빌드에는 안 들어감)
npm run dev                        # 실제 API: /api 는 VITE_API_TARGET(기본 http://127.0.0.1:8000)으로 넘어간다
```

백엔드를 로컬에서 띄우려면 PostgreSQL 16 + pgvector에 `db/init`을 깔고 `backend/.env`에 `DATABASE_URL`, `INSIGHT_UID_PEPPER`,
Firebase 공개 설정을 넣는다. 실제 사용자 데이터는 서버에만 있으므로 로컬에서는 시험용 DB만 쓴다.

## 시험

```sh
cd frontend && npx vitest run && npm run build                       # 화면 단위 시험, 빌드에 예시 데이터가 없는지
cd backend && .venv/bin/python manage.py test                       # API 계약·오류 응답(PostgreSQL+pgvector 필요, DATABASE_URL)
cd backend && .venv/bin/python manage.py test insight.tests.test_units --testrunner django.test.runner.DiscoverRunner   # DB 없이 도는 계산 시험
cd pipeline/collector && uv run --python 3.12 --with pytest --no-project -- python -m pytest -q
cd pipeline/search/indexer && uv run --python 3.12 --with pytest --no-project -- python -m pytest -q
uv run --python 3.12 --with pytest python -m pytest -q pipeline/batch/tests          # 저장소 루트에서. Spark 시험은 서버 이미지 안에서(README-batch)
```

Flink 가공·색인 경로와 배치 전체는 서버에서 시험 DB·시험 토픽·HDFS `/scratch`로 끝까지 돌린다(각 README의 "시험").

## 서버 배포 (OCI, `~/dangdang-insight`)

운영 앱 컨테이너(`dangdang-*`)와 같은 서버라서 아래만 지킨다.

- compose는 이 폴더에서만, 서비스 이름을 꼭 적어 `docker compose build <서비스>` / `docker compose up -d --no-deps <서비스>`로만 실행한다.
- 운영 Kafka에서는 `insight.*` 토픽만 만들고 쓴다. 원천 DB는 읽기 전용 계정으로만 읽는다.
- `.env`(권한 600)는 서버에만 있다. `docker compose config`는 값이 펼쳐지므로 `docker compose config -q`로 검사한다.

```sh
# 맥에서 바뀐 경로만 보낸다(루트에서 --delete 금지, .env 덮어쓰기 금지)
rsync -a --exclude node_modules --exclude dist frontend/ dangdang-oci:dangdang-insight/frontend/
rsync -a --exclude .venv --exclude __pycache__ backend/ dangdang-oci:dangdang-insight/backend/

# 서버에서 웹만 다시 빌드·재시작
ssh dangdang-oci 'cd ~/dangdang-insight && docker compose build insight-web && docker compose up -d --no-deps insight-web'
```

### 자동 배포 (GitLab master → 서버)

master에 푸시하면 1~5분 안에 서버에 반영된다. 서버 cron이 1분마다 `~/.local/bin/insight-auto-deploy`(원본 [ops/auto-deploy.sh](../ops/auto-deploy.sh))를 부른다.

1. `~/dangdang-insight-git`에 master를 받아 와 `~/dangdang-insight`로 파일을 옮긴다. `.env`, `tailscale/` 같은 서버 전용 파일은 그대로 둔다.
2. 바뀐 경로의 서비스만 빌드하고 `docker compose up -d --no-deps`로 다시 띄운다. DAG·Spark 작업(`pipeline/batch/dags`, `jobs`)은 폴더째 붙어 있어 빌드 없이 바로 반영된다.
3. 모든 서비스가 떠 있고 웹 `/api/health/`가 ok면 끝이다. 웹을 다시 만들었으면 `/api/health/`의 `commit`이 그 커밋으로 바뀐다.

- 확인: <https://dangdang-insight.tail81ab5d.ts.net/api/health/>의 `commit`, 서버 기록 `~/.local/state/insight-deploy/deploy.log`(빌드 출력은 `build.log`).
- 실패하면 돌던 컨테이너는 그대로 두고, 그 커밋은 다시 시도하지 않는다. 고쳐서 새로 푸시한다. master는 곧 운영이니 브랜치에서 시험하고 합친다.
- 자동으로 하지 않는 것: `db/init` SQL(새 표·권한), `insight-airflow-init`, `.env` 값 넣기, 이미지·캐시 정리. Airflow를 다시 빌드해야 하는 변경은 새벽 배치가 끝난 05:00 KST 뒤로 미룬다.
- 잠시 멈추기: `ssh dangdang-oci 'touch ~/.local/state/insight-deploy/paused'` (다시 켜기는 그 표시 파일을 지운다).
- 배포 스크립트를 고치면 서버에 다시 설치해야 바뀐다: `scp ops/auto-deploy.sh dangdang-oci:.local/bin/insight-auto-deploy`
- GitLab 읽기: 저장소의 배포 토큰(`read_repository`만)을 서버 `~/.config/insight-deploy/git-credentials`(권한 600)에만 둔다. 서버에서 GitLab SSH(22번)는 막혀 있어 HTTPS로 받는다.

스트림·배치 서비스의 순서와 확인 명령은 [pipeline/README-stream.md](../pipeline/README-stream.md), [pipeline/README-batch.md](../pipeline/README-batch.md)에 있다.

### AI 키 넣기(소유자가 직접)

키는 서버 `.env`의 `ANTHROPIC_API_KEY`에만 둔다. 화면에 보이지 않게 입력하고 웹만 다시 띄운다.

```sh
ssh -t dangdang-oci 'cd ~/dangdang-insight && read -rs -p "ANTHROPIC_API_KEY: " K && echo && sed -i "s|^ANTHROPIC_API_KEY=.*|ANTHROPIC_API_KEY=$K|" .env && unset K && docker compose up -d --no-deps insight-web'
```

넣은 뒤 파이프라인 화면의 "AI 사용량"이 "키 있음"으로 바뀐다. Claude Console에서도 월 사용 한도를 걸어 두면 이중으로 막힌다.
요청은 서버 쪽 대체 모델(server-side fallback, `fallbacks="default"`)을 켜 두어, Sonnet이 거절하면 같은 요청을 다른 모델로 한 번 더 받는다.

### Airflow 화면 잠깐 보기

```sh
ssh dangdang-oci 'cd ~/dangdang-insight && docker compose --profile ui up -d --no-deps insight-airflow-webserver'
ssh -N -L 18093:127.0.0.1:18093 dangdang-oci      # 맥에서 http://127.0.0.1:18093
ssh dangdang-oci 'cd ~/dangdang-insight && docker compose --profile ui stop insight-airflow-webserver'   # 다 보면 내린다
```

## 공개 주소

`insight-tunnel`(Tailscale Funnel)이 443 → `http://insight-web:8000`을 연다. 주소는 <https://dangdang-insight.tail81ab5d.ts.net>.
Tailscale 상태는 서버의 `./tailscale`(커밋하지 않음)에 있어 컨테이너를 다시 만들어도 다시 승인할 필요가 없다.
