# 댕댕 인사이트 백엔드 (Django)

만보기 앱 "댕댕워커즈" 사용자가 **자기 데이터**에서 인사이트를 얻는 서비스의 API다.
응답 모양은 [`docs/api-spec.md`](../docs/api-spec.md)를 그대로 따른다. 모든 개인 API는 `/api/users/{id}/…` 아래에 있고
그 사용자의 데이터만 읽는다. 다른 사용자의 ID·가명 ID는 응답에 넣지 않는다(비슷한 산책러는 닉네임·친구·세그먼트·평균만).

지금은 **목업 단계**다. 수집기→Kafka→Flink→PostgreSQL→(Elasticsearch, HDFS, pgvector, AI) 파이프라인 대신
가상 사용자 시뮬레이터가 만든 씨앗 데이터를 DB에 넣고, 저장소별 조회 계층(`insight/sources/`)이
명세와 같은 모양으로 답한다. 실제 저장소로 바꿀 때는 해당 조회 모듈의 내부만 바꾼다.
데이터는 전부 가상이다(가명 `u_0001`, 가상 닉네임. 이메일·기기 ID·실명 없음).
로그인 대신 `GET /api/demo-users/`의 체험 계정 6명 중 하나를 골라 그 `id`로 부른다.

## 설치

Python 3.12 이상(3.12·3.14에서 테스트함).

```sh
cd backend
uv venv .venv --python 3.12
uv pip install --python .venv/bin/python -r requirements.txt
cp .env.example .env        # SECRET_KEY 를 긴 무작위 문자열로 바꾼다
.venv/bin/python manage.py migrate
```

## 씨앗 데이터와 실행

```sh
# 사용자 120명, 지난 30일 + 오늘(현재 시각까지). 다시 돌리면 지우고 새로 만든다(멱등).
.venv/bin/python manage.py seed_demo --users 120 --days 30 --seed 42

# 개발 서버
.venv/bin/python manage.py runserver 8000

# 수집 주기 흉내: "방금 일어난" 이벤트 몇 건 추가(한 번 / 60초마다 계속)
.venv/bin/python manage.py simulate_tick
.venv/bin/python manage.py simulate_tick --loop
```

- `seed_demo --days 30`은 리포트가 나오는 지난 날짜 수다. 원본(이벤트·걸음)은 `오늘-30일 ~ 오늘 현재 시각`을 만들고,
  일일 집계는 01:00이 지난 날짜(보통 어제까지)만 만든다. `--now 2026-12-11T16:40:00+09:00`으로 기준 시각을 고정할 수 있다.
- `simulate_tick`은 이벤트를 넣고 오늘 걸음·아이템 보유를 바로 갱신한다(내 오늘·내 기록에 바로 보인다).
  날짜가 바뀌어 01:00이 지나면 어제 집계를 만들고(Airflow 대역), 정시가 지나면 매시간 작업(비슷한 산책러·아이템 추천·인사이트)을
  다시 돌린다. cron으로 1분마다 불러도 된다.

운영 배포 예:

```sh
DEBUG=False SECRET_KEY=... ALLOWED_HOSTS=example.com .venv/bin/python manage.py collectstatic --noinput
.venv/bin/gunicorn config.wsgi --bind 0.0.0.0:8000 --workers 2
```

`frontend/dist`(또는 `FRONTEND_DIST`)가 있으면 Django가 `/`에서 SPA를 서빙한다. 정적 파일은 WhiteNoise가,
그 밖의 경로는 `index.html`이 받는다(`/api/`, `/admin/`, `/static/` 제외). dist가 없어도 API는 동작한다.

## 구조

| 파일 | 하는 일 |
| --- | --- |
| `insight/models.py` | 원본(`AppUser`·`AppEvent`·`StepDaily`·`StepHourly`), 매시간 결과(`SimilarUser`·`UserItem`·`ItemRecommendation`·`UserInsight`), 매일 결과(`UserDaily` 사용자별 일일 집계, `DailyMetric` 전체 평균), `PipelineStat` |
| `insight/derive.py` | 공통 계산: 거리·걷는 시간·상위 %·주간 구간·변화율·조사 |
| `insight/jobs.py` | `build_day`(매일 01:00 집계), `rebuild_hourly`(임베딩·비슷한 산책러 → 아이템 보유 → 아이템 추천 → 인사이트) |
| `insight/simulation.py` | 씨앗 데이터(`seed`)와 수집 흉내(`tick`) |
| `insight/sources/store.py` | 원본 조회: 프로필, 오늘, 내 기록 |
| `insight/sources/search.py` | 내 기록 검색(Elasticsearch 대역) |
| `insight/sources/archive.py` | 리포트·주간 비교·추이·인사이트(HDFS 대역) |
| `insight/sources/recommend.py` | 비슷한 산책러·아이템 추천(pgvector 대역) |
| `insight/sources/ai.py` | AI 질문(RAG·Agent 대역) |
| `insight/sources/demo.py` | 체험 계정 고르기 |
| `insight/sources/pipeline.py` | 파이프라인 상태 |

## 테스트

```sh
.venv/bin/python manage.py test
# PostgreSQL 로도: DATABASE_URL=postgres://user@127.0.0.1:5432/db .venv/bin/python manage.py test
```

경로별 정상·결과 없음·400·404·503, 숫자 정합성(오늘 카드·`last7`·리포트·추이 = `step_daily`, 주간 합 = 리포트 합,
거리·시간·상위 % 공식, 연속 달성, 인사이트 근거 숫자 = 실제 집계, 추천에 가진 아이템 없음, 다른 사용자 ID 없음),
AI 질문 예시, seed 멱등, tick(어제 집계·매시간 재계산), 오류 모양, 예전 전역 경로 404, SPA 서빙을 확인한다.

## 환경변수

| 이름 | 기본 | 설명 |
| --- | --- | --- |
| `SECRET_KEY` | (없음) | `DEBUG=False`면 필수. 저장소에 넣지 않는다 |
| `DEBUG` | `False` | `True`면 개발 모드 |
| `ALLOWED_HOSTS` | `localhost,127.0.0.1` | 쉼표 구분 |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | 쉼표 구분, `/api/`에만 적용 |
| `DATABASE_URL` | (없음 → `backend/db.sqlite3`) | `postgres://…`면 PostgreSQL |
| `FRONTEND_DIST` | `<저장소>/frontend/dist` | SPA 빌드 위치 |
| `ENABLE_ADMIN` | `DEBUG`와 같음 | 켜면 `/admin/`을 연다. 공개 배포에서는 끈다 |
| `API_THROTTLE` | (끔) | IP당 요청 수 제한, 예 `240/min`. 테스트 때는 끈다 |
| `NUM_PROXIES` | `0` | 앞단 프록시 수(요청 수 제한의 IP 판단용) |
| `SEARCH_BACKEND` | `mock` | `down`이면 `/search/`가 503 `search_unavailable` |
| `ARCHIVE_BACKEND` | `mock` | `down`이면 `/insights/`·`/reports/`·`/weekly/`·`/trends/`가 503 `storage_unavailable` |
| `AI_BACKEND` | `mock` | `down`이면 `/ask/`가 503 `ai_unavailable` |

`backend/.env`가 있으면 시작할 때 읽는다(이미 있는 환경변수가 우선). 테스트 실행 때는 읽지 않는다.

## 목업 대역 ↔ 실제 구성 요소

| 명세의 구성 요소 | 목업 단계 구현 | 바꿀 곳 |
| --- | --- | --- |
| 수집기 → Kafka | `simulate_tick`(가상 이벤트), `PipelineStat`(수신·중복 건수) | 수집기 + Kafka 토픽 |
| Flink 가공(category·summary·keywords, segment) | `insight/simulation.py`의 `make_event`, 세그먼트는 씨앗 데이터 값 | Flink 작업 |
| PostgreSQL 원본 `app_user`·`app_event`·`step_daily`·`step_hourly` | 같은 이름의 Django 모델(SQLite 또는 PostgreSQL) | `DATABASE_URL`만 바꾸면 됨 |
| pgvector 임베딩·`similar_user`·`item_recommendation` | `AppUser.embedding`(JSON 16차원), `jobs.rebuild_hourly`의 코사인 유사도·보유 아이템 집계 | VECTOR 열 + pgvector 연산 |
| Elasticsearch `dd_events` | `sources/search.py`: DB에서 내 이벤트만 토큰 AND + 점수·`<em>` highlight | ES 질의로 교체 |
| Airflow·Spark → HDFS `user_daily`·패턴 집계 | `UserDaily`·`UserInsight`·`DailyMetric` 테이블, `jobs.build_day`·`rebuild_insights` | `sources/archive.py`(WebHDFS·Parquet 읽기) |
| RAG·Agent(AI API) | `sources/ai.py`: 규칙으로 날짜·낱말을 읽고 내 리포트·추이·검색·추천을 실제 조회 | 외부 AI 호출 |
| 파이프라인 상태 | 위 대역의 실제 DB 건수. `components`는 PostgreSQL만 실제 DB가 PostgreSQL일 때 `ok`, 나머지 `mock`(또는 `down`) | 각 구성 요소 상태 확인 |

## 구현에서 정한 것(명세가 열어 둔 부분)

- `avg_steps_7d` = 어제까지 7일의 하루 평균(오늘은 진행 중이라 뺀다). 가입 전 날은 빼고, 기록 없는 날은 0으로 센다.
- 오늘 `previous`(어제 같은 시각까지) = 어제 지난 시간대 걸음 전부 + 지금 시간대 걸음 × (분 ÷ 60). 코인은 어제 같은 시각까지의 이벤트 합.
- 일일 집계는 그날 가입해 있던 모든 사용자에게 만든다(걷지 않은 날은 `steps: 0`). 그래서 추이·주간 비교에서 가입 뒤 쉰 날은 0으로 나온다.
- 주간 비교: 이번 주 = 월요일~어제, 지난주 = 같은 요일 구간. 오늘이 월요일이면 지난주 전체와 그 전 주를 비교한다.
  `avg_steps` = 걸음 합 ÷ 구간 날짜 수, `walk_minutes` = 걸음 합 ÷ 105.
- 인사이트: 기간은 어제까지 28일. 평일·주말 평균은 0보인 날도 넣는다. `best_weekday`는 기록이 7일 이상일 때만,
  `week_change`는 주간 비교와 같은 구간·같은 값(지난주나 이번 주 걸음이 0이면 뺀다). 기록이 28일보다 짧으면 "기록이 있는 N일 중"으로 쓴다.
- 아이템 추천은 매시간 상위 8개까지 저장하고, 읽을 때 그 뒤 새로 얻은 아이템을 빼고 5개를 준다(순위는 다시 1부터).
- 체험 계정: 꾸준형 2·주말형 1·수집가 1(기록 21일 이상, 비슷한 산책러 3명 이상, 추천·인사이트가 있는 사람 중 구매 기록·인사이트 수·걸은 날 순),
  새내기 1(인사이트가 비어 있는 사람), 쉬는 중 1(오늘 걸음 0). id는 고정하지 않고 같은 규칙으로 고른다.
- AI 질문: 기간이 없는 "제일 많이/적게", 코인 질문은 주간 비교와 같은 "이번 주", 목표 질문은 최근 4주, 뽑기 질문은 최근 4주로 본다.
  아이템은 줄임말(넥타이 → 검정 넥타이)로도 찾는다.
- 검색 `days`는 1~365 정수. 목록 `size`가 100을 넘으면 100으로 줄인다. 잘못된 `type`·`category`도 400.
- 명세 밖 상태도 같은 오류 모양: 405는 `method_not_allowed`, 429는 `too_many_requests`, 500은 `internal_error`(스택 없음).
