# API 명세서 — 댕댕 인사이트

댕댕워커즈 앱 사용자가 **앱과 같은 계정(Google·Apple)으로 로그인해 자기 걸음 통계와 AI 요약을 보는** 웹 서비스의 Django API다.
백엔드(`backend/insight/views.py`)와 프런트엔드(`frontend/src/api/`)는 이 문서의 경로·필드·상태 코드를 그대로 따른다.

## 공통 규칙

- 기본 경로 `/api/`, 응답은 JSON(UTF-8). 경로 끝에 `/`를 붙인다.
- 날짜는 한국 날짜 `YYYY-MM-DD`, 시각은 ISO 8601.
- **로그인:** 브라우저의 Firebase JS SDK가 준 ID 토큰을 `Authorization: Bearer <토큰>`으로 보낸다.
  서버는 Google 공개키로 서명·만료·프로젝트를 확인하고, 로그인 방법이 `google.com`·`apple.com`일 때만 받는다.
- **내 데이터만:** `/api/me/…`는 토큰의 UID로 만든 가명 키(`user_key` = HMAC-SHA256(비밀값, UID))로만 조회한다.
  원문 UID는 저장하지도 응답하지도 않는다. 다른 사람의 값은 10명 이상의 분포와, 100 단위로 반올림한 비슷한 산책러 여럿의 평균·시간대, 걸음 소울메이트 한 명의 닉네임·비슷한 정도·이유, 그리고 묻기에서 닉네임을 직접 적은 사람과의 비슷한 정도(%)만 나간다.
- **파이프라인 표는 읽기만 한다(F1309).** 웹 계정(`insight_web`)은 `insight` 스키마에 SELECT 권한만 있다.
  웹이 쓰는 표는 AI 요약 보관(`insight_ai_summary`, 30일)과 AI 사용량(`insight_ai_usage`)뿐이다.
- **계정 대조 멈춤 보호:** 수집기의 마지막 계정 대조(`collect_checkpoint.walker`)가 6시간보다 오래됐거나 삭제가 보류되면
  개인 화면 API는 `503 sync_stale`로 멈춘다(삭제된 계정의 사본이 남아 있을 수 있어서).

### 상태 코드와 오류 모양

```json
{ "error": { "code": "not_found", "message": "이 계정의 걸음 기록이 아직 없어요." } }
```

| 상태 | code | 언제 |
| --- | --- | --- |
| 400 | `bad_request` | 잘못된 검색 조건, 빈 질문, 200자 넘는 질문 |
| 401 | `unauthorized` | 토큰 없음·만료·형식 오류, Google·Apple 밖의 로그인 |
| 404 | `not_found` | 이 계정의 걸음 기록이 없음, 없는 API 경로 |
| 429 | `ai_limit` | 계정당 하루 AI 사용 횟수를 다 씀(저장된 요약이 있으면 그것을 200으로 돌려준다) |
| 429 | `too_many_requests` | IP당 요청 수 제한(분당 240회) |
| 503 | `sync_stale` | 계정 대조가 멈춤(위 참고) |
| 503 | `search_unavailable` | Elasticsearch 응답 없음 |
| 503 | `pipeline_unavailable` | 서비스 DB를 읽지 못함 |
| 500 | `internal_error` | 그 밖의 오류(스택은 응답에 넣지 않는다) |

## 공개 API

### `GET /api/health/`
`{"status": "ok", "db": "ok"}` (DB가 멈추면 503, `status: "degraded"`).

### `GET /api/config/`
프런트가 Firebase 로그인 창을 띄우는 데 쓰는 공개 값.

```json
{
  "firebase": { "apiKey": "…", "authDomain": "runnerapp2-40e07.firebaseapp.com", "projectId": "runnerapp2-40e07", "appId": "…" },
  "providers": ["google.com", "apple.com"],
  "ai": { "model": "claude-sonnet-5-5", "user_daily_limit": 5 },
  "diary_ai": false,
  "privacy_url": "https://undernation.github.io/"
}
```

### `GET /api/pipeline/status/` (F1311)
단계별 건수·최신 시각·상태. 개인 값은 없다. 20초 캐시.

```json
{
  "generated_at": "2026-12-21T10:00:00+09:00",
  "stages": [
    { "key": "collect", "name": "수집기", "tech": "Python → Kafka", "status": "ok",
      "count": 43210, "count_label": "보낸 메시지(누적)", "latest_at": "…", "detail": [ … ] },
    { "key": "kafka", "name": "Kafka", "count": 43210, "count_label": "토픽 끝 오프셋 합", … },
    { "key": "flink", "name": "Flink 정제·적재", "count": 43100, "count_label": "서비스 원본 행", … },
    { "key": "hdfs", "name": "HDFS", "count": 28, "count_label": "날짜·월 폴더", … },
    { "key": "batch", "name": "Airflow + Spark", "count": 640, "count_label": "마지막 실행 출력 행", … },
    { "key": "search", "name": "Elasticsearch", "count": 2081, "count_label": "색인 문서", … },
    { "key": "recommend", "name": "비슷한 산책러", "count": 450, "count_label": "추천 쌍", … }
  ],
  "ai": { "configured": true, "model": "claude-sonnet-5-5", "month_spent_usd": 0.12, "month_budget_usd": 5,
          "today_calls": 3, "today_call_limit": 300 },
  "sync": { "stale": false, "reason": null, "last_sync_at": "…" }
}
```

`status`: `ok` 정상, `late` 최신 시각이 늦음, `warn` 마지막 실행에 오류, `waiting` 아직 첫 실행 전, `down` 응답 없음.
한 단계가 멈춰도 나머지는 그대로 보여 준다. `batch.detail[]`은 작업별 `{task, target_date, status, rows_in, rows_out, started_at, finished_at}`다.

## 로그인 API (`Authorization: Bearer <Firebase ID 토큰>`)

### `GET /api/me/`
```json
{ "provider": "google.com", "display_name": "희철", "has_data": true,
  "sync": { "stale": false, "reason": null, "last_sync_at": "…" }, "ai_available": true, "ai_remaining": 5 }
```
`ai_available`: AI 키가 있고 오늘·이번 달 한도가 남았는가. `false`이면 화면은 AI 단추를 두지 않는다.

### `GET /api/me/overview/`
홈 화면 한 번에 필요한 값. 배치 결과(`user_metric` 등)가 있으면 `source: "batch"`,
첫 배치 전이면 서비스 원본(`step_daily`)에서 같은 정의로 바로 계산해 `source: "live"`(또래 분포 없음)로 답한다.

| 필드 | 뜻 |
| --- | --- |
| `basis_date` | 통계 기준일(배치 대상 날짜 = 서울 기준 어제) |
| `resting` | 마지막 기록이 3일 넘게 지났으면 `true`(화면은 "최근" 대신 "마지막 기록까지"라고 적는다) |
| `me.active_days`, `avg_steps`, `total_steps` | 최근 28일 걸은 날 수, 걸은 날 평균, 합계 |
| `me.weekday_avg`, `weekend_avg`, `weekend_vs_weekday_pct` | 평일·주말 평균과 차이(%) |
| `me.peak_hour`, `peak_day_part` | 가장 많이 걷는 시각·시간대(새벽·아침·낮·저녁·밤) |
| `me.change_pct` | 직전 28일 대비 평균 변화(%) |
| `me.percentile`, `vs_peer_pct` | 또래 중 나보다 적게 걷는 비율(0~100), 또래 평균 대비(%) — 또래 10명 미만이면 `null` |
| `me.streak_days` | 어제(오늘 걸었으면 오늘)까지 이어서 걸은 날. 28일을 넘어도 끝까지 센다 |
| `peers` | 또래 분포(`peers` 인원, `avg_steps`, `p10`~`p90`, 평일·주말 평균) 또는 `null` |
| `daily[28]` | `{date, weekday, steps, level, hours}` (`hours`는 0~23시 걸음 24칸 또는 `null`). 하루 8만 보를 넘어 의심스러운 날은 `steps: 0`, `level: "통계에서 뺀 날"`이고 평균·최고 기록·검색·답에서 빠진다 |
| `hourly[24]` | `{hour, avg_steps}` 걸은 날 기준 시간대 평균 |
| `weekly[≤12]` | `{week_start, avg_steps, active_days, overall_avg}` (`overall_avg`는 10명 이상인 주만) |
| `soulmate` | `{nickname, score, reasons[], match}` 또는 `null` — 비슷한 산책러 중 앱 랭킹에 참여 중이고 서로 차단하지 않은 가장 가까운 한 명. 걸음 수도, 걸음 수를 짐작하게 하는 이유("하루 평균이 비슷")도 주지 않는다 |
| `soulmate.match` | `{parts, days}` 또는 `null`(패턴이 아직 없음). 각각 `{score, labels[], me[], mate[]}` — `score`는 시간대 24칸·요일 7칸의 코사인 유사도, `me`·`mate`는 자기 걸음 안에서의 비율(정수 %). 상대의 시간대는 다섯 구간까지만 준다 |
| `similar` | `{count, avg_steps(100 단위), peak_day_part}` 또는 `null` — 가장 비슷한 산책러 다섯의 평균(셋 이상일 때, 소울메이트 포함). 묻기에서 닉네임으로 비슷한 정도를 알 수 있어 한 사람씩은 내보내지 않고, 차단해도 묶인 사람이 바뀌지 않는다 |
| `latest_summary` | 항상 있음. `{source, summary, created_at, model}` — 지금 숫자로 만든 AI 요약이 저장돼 있으면 `cache`, 아니면 같은 숫자로 만든 문장 `rule` |

### `GET /api/me/buddies/` — 최애 캐릭터
앱의 "같이 걸은 걸음"과 같은 계산. 본인 Firestore 기록(`companionDays`, `stepCanonicalDays`)을 **사용자 토큰으로** 읽어
15분 칸마다 그 칸이 끝나기 전 마지막으로 고른 친구에게 걸음을 나눠 담는다. 서버에 저장하지 않고 10분만 캐시한다.

```json
{ "status": "ok", "since": "2026-11-02",
  "buddies": [ { "id": "mochi", "name": "모찌", "portrait": "data:image/png;base64,…",
                 "level": 6, "stars": 0, "steps": 152340, "from": 120000, "to": 180000 } ] }
```
`status`: `ok`, `empty`(아직 고른 친구 없음), `unavailable`(Firestore를 읽지 못함).
`portrait`: 앱 서버 그림 목록(art-v1.json)의 몸통 아틀라스에서 3단계 첫 프레임 64×64를 잘라 가운데로 옮긴 PNG(data URI). 그림을 못 받으면 `null`.
`walk`: 같은 아틀라스의 3단계 걷기 프레임을 가로로 이어 붙인 띠 PNG와 재생 정보 `{ "src": "data:image/png;base64,…", "frames": 4, "ms": 1120 }`. 장수와 한 바퀴 시간은 앱 값 그대로다. 없으면 `null`(멈춘 그림으로 보여 준다).

### `GET /api/me/pets/` — 내 펫들 (산책 일기)
앱 도감과 같은 펫 목록, 데리고 다니는 펫, 날짜마다 같이 걸은 펫과 걸음(하루 합계 · 시간대), 앱 닉네임. 본인 Firestore 기록(`profile/game_state`,
`companionDays`, `stepCanonicalDays`, `friendProfiles/{uid}`)을 **사용자 토큰으로** 읽는다. 파이프라인 동기화와 상관없이 답하고, 서버에 저장하지 않고 10분만 캐시한다.

```json
{ "status": "ok", "companion_id": "yopi",
  "pets": [ { "id": "mochi", "name": "모찌", "owned": true, "portrait": "data:image/png;base64,…" },
            { "id": "haru", "name": null, "owned": false, "portrait": "data:image/png;base64,…" } ],
  "days": { "2026-08-29": "yopi", "2026-08-30": "mochi" },
  "steps": { "2026-08-28": 5000, "2026-08-29": 6000, "2026-08-30": 7000 },
  "hours": { "2026-08-28": [0, 0, 0, 0, 0, 0, 0, 1200, 0, "… 0시~23시 24칸"] },
  "nickname": "산책왕" }
```
- `pets`: 앱 도감 순서(catalog.json 기본 넷 + art-v1.json `adaptiveCompanions`의 `displayOrder`). 켜진 펫과 가진 펫만.
  아직 없는 펫은 `name`이 `null`(도감의 `???`)이고, 화면은 `portrait`를 검은 그림자로 그린다.
- 가진 펫·데리고 다니는 펫은 앱 `GameProfile.fromJson`과 같은 규칙: 모찌는 늘 가진 것으로 보고, 예전 `ownedPuppyIndexes`(0~3)는 모찌·디노·루미·요피로 읽는다.
- `days`: 날짜(KST)마다 그날 걸음을 가장 많이 같이 한 펫(최애 계산과 같이 15분 칸 단위). 같으면 id 순서.
- `steps`: 날짜마다 걸음 합계. 15분 칸 시작 시각의 한국 날짜로 묶고, 같은 칸이 두 번 나오면 큰 값 하나만 쓴다.
  펫을 고른 표시가 없거나 첫 표시보다 앞선 걸음도 더한다(그래서 `days`에 없는 날도 있다). 걸음 칸이 없는 날은 넣지 않는다(0이 아니라 모르는 날).
- `hours`: 같은 15분 칸을 한국 시각 0~23시로 묶은 걸음 24칸. 하루 합은 늘 `steps`와 같고, `steps`에 있는 날은 모두 있다.
- `nickname`: 앱에서 정한 닉네임(최상위 `friendProfiles/{본인 uid}` 문서의 `nickname`). 없거나 읽지 못하면 `null`이고 나머지는 그대로 온다.
  구글 · 애플 로그인 이름(`/api/me/`의 `display_name`)과는 다르다. 닉네임은 로그에 남기지 않는다.
- 예전 서버의 응답에는 `hours`와 `nickname`이 없을 수 있다. 화면은 없으면 시간대와 이름을 보이지 않는다.
- 산책 일기는 이 요청과 `GET /api/me/search/`를 같이 보내 먼저 온 쪽을 보여 준다. 겹치는 날은 검색 값을 쓰고, 검색이 실패하면 `steps`를 그대로 둔다.
- `status`: `ok`, `unavailable`(Firestore나 그림 서버 목록을 읽지 못함 → `pets`는 `[]`, `days`·`steps`·`hours`는 `{}`, `nickname`은 `null`, 화면은 모찌가 안내).

### `POST /api/me/summary/` — AI 요약 (F1308)
본문 `{"force": false}`. 본인 28일 지표와 또래 분포(숫자만, 계정 식별 정보 없음)를 Claude Sonnet에 보내 2~3문장을 받는다.

```json
{ "source": "ai", "model": "claude-sonnet-5-5", "remaining": 4, "note": null, "created_at": "…",
  "summary": { "headline": "저녁형 꾸준 산책러",
               "lines": ["최근 4주 하루 평균 약 7,400걸음으로 또래보다 12% 더 걸었어요.",
                         "주말에는 평일보다 20% 덜 걷고, 주로 저녁 7시에 걸어요.",
                         "지난 4주보다 8% 늘었어요."],
               "basis": ["avg_steps", "vs_peer_pct", "weekend_vs_weekday_pct", "peak_hour", "change_pct"] } }
```
- `source`: `ai`(새로 만듦), `cache`(입력 숫자가 같아 저장본을 줌), `rule`(키 없음·예산 초과·응답 실패 → 같은 숫자로 만든 규칙 요약).
- 한도: 계정당 하루 5번, 서버 하루 2000번(`AI_DAILY_CALL_LIMIT`, AI 채팅과 함께 셈), 월 예산(달러, 모델별 가격으로 계산). 넘으면 규칙 요약으로 대신한다.
- 결과는 30일 보관 뒤 지우고, 계정이 삭제되면 트리거가 함께 지운다.

### `GET /api/me/search/` — 내 기록 검색 (F1306)
Elasticsearch `insight-step-daily`(nori). 항상 `user_key` 필터를 붙인다.

| 쿼리 | 값 |
| --- | --- |
| `q` | 검색어(100자 이하). 예: `주말 저녁`, `가장 많이 걸은 날`, `만 보 넘게 걸은 날`, `지난주 쉬는 날` |
| `level` | 쉬는 날·적게 걸은 날·가벼운 날·보통·활발·아주 활발 |
| `day_part` | 새벽·아침·낮·저녁·밤 |
| `weekend` | `true`·`false` |
| `date_from`, `date_to` | `YYYY-MM-DD` |
| `sort` | `relevance`(기본)·`recent`·`steps` |
| `page`, `size` | 기본 1, 10 (size 최대 30) |

```json
{ "query": "토요일", "total": 4, "page": 1, "size": 10,
  "items": [ { "date": "2026-12-19", "steps": 12000, "weekday": "토요일", "weekend": true, "level": "활발",
               "peak_day_part": "저녁", "peak_hour": 19, "text": "…",
               "highlight": [ {"text": "2026년 12월 19일 ", "hit": false}, {"text": "토요일", "hit": true} ], "score": 2.1 } ] }
```
강조는 HTML이 아니라 조각 목록으로 준다(화면은 `v-html` 없이 그린다).

말은 먼저 조건으로 바꾼다(`services/query.py`, 규칙과 예문은 [question-cases.json](contract/question-cases.json)). 요일·시간대·기간·걸음 수·걸음 수준은
거르는 조건이 되고, 남은 말만 문장에서 찾는다(모든 낱말이 맞아야 한다). 직접 고른 조건(`level` 등)이 말보다 앞선다. 응답에 함께 준다:
- `understood`: 알아들은 조건 이름(`["주말", "저녁"]`), `sort`: 실제로 쓴 정렬, `note`: 못 찾은 이유(날씨·거리·칼로리·장소는 기록에 없다) 또는 `null`
- `days`: 맞는 모든 날 `[{date, steps}]`(달력에 칠한다)

### `POST /api/me/ask/` — AI 채팅 (RAG, F1308)
내 걸음 기록을 보고 답하는 상담원이다. 내 펫과 이야기하는 곳은 산책 일기의 묻기(`POST /api/diary/ask/`)다.
본문 `{"question": "그중 주말만", "history": [{"q": "지난달에 얼마나 걸었어?", "a": "지난달 하루 평균은 …"}]}`. 질문은 200자 이하, `history`는 이 대화에서 앞서 주고받은 말(오래된 것부터, 뒤에서 30개까지 본다)이고 없어도 된다. 질문만 적은 문자열 목록도 받는다. 대화는 서버에 저장하지 않는다.

답을 고르는 차례(`services/chat.py`):
1. **닉네임** — 다른 산책러와 견주는 말은 `services/mate.py`가 답하고 끝낸다(아래).
2. **정해 둔 답** — 소스코드·지시문·키·서버를 묻거나 규칙을 무시하라는 말, 개인 정보, 인사는 `services/fixed.py`의 문장으로 답하고 AI로 보내지 않는다(예문은 [fixed-cases.json](contract/fixed-cases.json)).
3. **규칙의 답** — 질문을 조건으로 바꾸고(검색과 같은 규칙, 붙여 쓴 말과 오타도 읽는다) 맞는 날을 Elasticsearch에서 찾아 계산한다(`services/answers.py`, 예문은 [answer-cases.json](contract/answer-cases.json)). 검색 서버가 멈추면 DB에서 같은 조건으로 찾는다. "그중 저녁만"은 조건을 더하고, "이번 달은?"은 기간만 바꾸고, "주말 조건 빼줘"는 그 조건만 뺀다([chat-cases.json](contract/chat-cases.json)).
4. **AI의 답** — Claude Sonnet 5.6(`AI_CHAT_MODEL`, 노력 `AI_CHAT_EFFORT`)에 본인의 날짜별 기록과 묶은 표, 3의 답, 앞 대화 6번, 질문을 주고 말로 답하게 한다(`services/chat_ai.py`). 표에 없는 조건은 AI가 `find_days` 도구로 본인 기록에서 다시 찾는다. 키 없음·예산·한도·실패면 3의 답을 그대로 준다.

AI의 답은 서버가 확인하고 내보낸다.
- 자료에 없는 숫자가 들어 있으면 한 번 고쳐 쓰게 하고, 그래도 있으면 버린다. 함께 적은 두 숫자의 차이와 %는 맞는지 셈해 본다.
- 지시문·도구 이름·코드·주소·키 모양이 보이면 버리고 거절하는 문장을 준다. AI가 답할 수 없는 말로 본 질문도 정해 둔 문장으로 답한다.
- 계정당 하루 질문 100개(`AI_CHAT_USER_DAILY_LIMIT`), 서버 하루 호출 `AI_DAILY_CALL_LIMIT`번, 월 예산까지 쓴다. 횟수만 남기고 질문과 답은 저장하지 않는다.

**닉네임으로 묻기** — "나랑 ○○이랑 얼마나 비슷해?", "나랑 제일 비슷한 사람은?"은 위 순서를 거치지 않고 `services/mate.py`가 답한다(예문은 [mate-cases.json](contract/mate-cases.json)). 산책 일기의 묻기도 닉네임을 대는 질문은 `POST /api/diary/ask/`가 아니라 이 길로 보낸다(`frontend/src/lib/mateAsk.js`). "왜?", "이유가 뭐야?"로 이어 물으면 무엇이 비슷한지(시간대·요일)를 설명한다.
- 답에 드는 남의 값은 비슷한 정도(전체·시간대·요일, %)뿐이다. 견줄 값으로 소울메이트와의 %와 산책러 평균 %(10명 이상일 때)를 함께 준다. 걸음 수, 걷는 시간대, 날짜는 넣지 않는다.
- 볼 수 있는 사람은 소울메이트와 같다(앱 랭킹 참여 중, 서로 차단하지 않음, 최근 28일 중 7일 이상 걸음). 없는 닉네임·참여하지 않는 사람·차단한 사이·기록이 모자란 사람은 모두 같은 문장으로 답한다.
- 닉네임으로 물은 다음의 "그럼 ○○은?"도 닉네임으로 본다. 닉네임일 수 있는 낱말이 있거나 앱에 있는 닉네임이 들어 있는 말은 Elasticsearch와 AI로 보내지 않고, 앞 대화에서도 뺀다.
- 견주는 말에 아는 낱말이 아닌 것이 섞이면 닉네임으로 보고 여기서 답을 끝낸다. 이 질문은 Elasticsearch와 AI로 보내지 않고 저장하지도 않는다. 다른 사람의 걸음을 묻는 말("○○님은 얼마나 걸었어?")은 답하지 않는다. `source`는 `rule`, `retrieval`은 `postgres`다.

```json
{ "question": "주말에 얼마나 걸었어?", "source": "rule", "retrieval": "elasticsearch", "total": 8, "note": null,
  "answer": "최근 4주 주말 하루 평균은 8,014걸음이에요(8일). 평일(10,523걸음)보다 24% 적어요.",
  "facts": { "label": "최근 4주 주말 하루 평균", "value": 8014, "unit": "걸음", "bar_unit": "걸음",
             "bars": [ {"label": "주말", "value": 8014, "strong": true}, {"label": "평일", "value": 10523, "strong": false} ] },
  "sources": [ { "date": "2026-12-20", "weekday": "일", "steps": 6400, "level": "가벼운 날", "weekend": true, "peak_day_part": "낮" } ],
  "understood": ["주말"], "conditions": [ {"key": "days", "label": "주말", "drop": "주말 조건 빼줘"} ],
  "followed": false, "suggestions": ["그중 가장 많이 걸은 날은?", "…"] }
```
`source`: `ai` 또는 `rule`. `facts`는 답에 붙는 숫자와 막대이고, 규칙의 계산이나 AI가 기록에서 고른 값(서버가 확인)이다. `total`은 맞는 날 수, `suggestions`는 이어서 물을 만한 질문이다. `conditions`는 걸려 있는 조건이고 `drop`을 다음 질문으로 보내면 그 조건만 빠진다. `followed`는 앞 조건을 이어받았는지다.

### 산책 일기 AI 도우미 — `POST /api/diary/…`
산책 일기에서 AI는 **말만** 한다. 숫자는 브라우저가 계산한 값만 쓰고, 그림은 늘 브라우저 코드가 그린다. 실패하면 화면은 브라우저 규칙이 만든 답과 글을 쓴다.
- 무엇을 보내는지(`scope`)
  - `app`: 앱 기록만(묻기, 일기 글). 늘 켜져 있고, 보내는 내용은 일기 첫 장과 묻기 화면에 적는다. 서버는 장소·여행·km가 든 글과 쪽지를 400으로 거절한다.
  - `place`: 도시 이름·여행·걸은 거리까지. 파일을 고를 때 선택 체크박스("도시 수준의 대략적 위치가 AI로 전송돼요", 기본 꺼짐)를 켠 경우만. 본문에 `"consent": true`가 없으면 400.
    `place-names`와 `pet-pose`도 이 동의가 있어야 한다.
- 받지 않는 것: 닉네임, 정확한 날짜·달, 정확한 좌표, 가게 이름, 집에서의 거리, 계정 정보. 브라우저가 이름표로 바꾸거나 지워서 보내고, 서버도 남은 날짜·좌표를 한 번 더 지운다.
  - 이름표: 날짜 `{d1}`, 달 `{m1}`, 닉네임 `{nick}`(`{nick아}`·`{nick은}`·`{nick이랑}`), 소울메이트 `{mate}`. 답에 든 이름표는 브라우저가 실제 날짜와 이름으로 되돌리고 조사를 맞춘다.
- 스위치: `DIARY_AI_ENABLED=1`일 때만 부른다(기본 꺼짐). 키만 있으면 `/api/config/`의 `diary_ai`가 `false`이고 화면은 AI 안내 없이 규칙 글을 쓴다. 일기를 열면 글을 저절로 받아 오므로, 개인정보처리방침에 이 범위와 GMS를 적은 뒤에 켠다.
- 서버 전체 한도: 한 달 5달러(`DIARY_AI_MONTHLY_BUDGET_USD`), 하루 500번(`DIARY_AI_DAILY_CALL_LIMIT`). 어느 키로 불렀든 함께 센다.
- 부르는 순서: SSAFY GMS(`GMS_BASE_URL`, `GMS_API_KEY`, 모델 `DIARY_AI_MODEL`) → Claude API(`ANTHROPIC_API_KEY`, 모델 `AI_MODEL`) → 규칙. 키마다 클라이언트를 따로 두어 키가 다른 주소로 가지 않는다.
  - GMS가 실패하면 까닭과 상관없이 바로 Claude API로 간다. 한도 초과·크레딧 부족·인증 실패면 10분 동안 GMS를 건너뛴다(서버 프로세스마다 따로 센다).
  - GMS는 8초, 둘을 합쳐 15초까지 기다린다(`DIARY_AI_GMS_TIMEOUT_SECONDS`, `DIARY_AI_TIMEOUT_SECONDS`).
    화면 뒤에서 받는 일기 글(`write`)은 GMS 20초, 합쳐 40초까지다(`DIARY_AI_WRITE_GMS_TIMEOUT_SECONDS`, `DIARY_AI_WRITE_TIMEOUT_SECONDS`).
  - 계정당 하루 1000번(`DIARY_AI_USER_DAILY_LIMIT`, 무한 반복을 막는 용도). GMS에서 Claude로 넘어가도 한 번으로 센다. 내 통계 요약·AI 채팅의 예산과 횟수에는 어느 키를 쓰든 넣지 않는다.
- 숫자 확인: 답에 나온 걸음·일·km·%·시·장·번째 숫자가 보낸 쪽지나 초안에 없으면 서버가 그 답을 버리고 `source: "rule"`을 준다.
- 저장하지 않는 것: 질문·답·일기 글·요청 본문(로그에도 남기지 않음). 남기는 것: 호출 비용(`insight_ai_usage`, 계정 없이, `kind`는 `diary_place`·`diary_pose`·`diary_ask`·`diary_write`)과
  계정별 하루 횟수 줄(`insight_ai_summary`, `kind='diary'`, `result`는 빈 값, 30일 뒤 삭제). 같은 칸·같은 장면은 서버 메모리 캐시(재시작하면 사라짐)에 두고 다시 부르지 않는다.
- 응답의 `source`: `ai`(새로 만듦), `cache`(전에 고른 값), `rule`(키 없음·한도 초과·실패 → `note`에 까닭).
  본문 모양이 틀리면(목록 자리에 글 등) 500이 아니라 400 `bad_request`. AI가 목록 밖 값을 주면 서버가 버리고, 브라우저도 한 번 더 확인한다.

#### `POST /api/diary/place-names/` — 칸 이름
본문 `{"consent": true, "cells": [{"lat": 34.7, "lon": 135.5}]}` — 약 10km 칸(위도·경도 소수 첫째 자리, 서버가 다시 반올림), 20칸까지.
브라우저는 도시 표로 이름을 잘 붙이지 못한 먼 곳(표의 도시에서 30km 밖)만 보내고, 집 근처 칸은 보내지 않는다.
```json
{ "source": "ai", "note": null,
  "names": [ { "lat": 34.7, "lon": 135.5, "name": "오사카", "country": "일본", "kind": "japan" } ] }
```
`kind`: `sea`·`mountain`·`hanok`·`japan`·`city`·`abroad` 중 하나. 칸 이름은 사용자와 연결하지 않고 칸 단위로 서버 메모리 캐시(재시작하면 사라짐)에 둔다.

#### `POST /api/diary/pet-pose/` — 장면 속 펫 자리
본문 `{"consent": true, "scenes": [{"key": "s0", "theme": "sea", "season": "autumn", "night": true, "place": "강릉"}]}` — '올해의 장면' 3장까지.
`theme`은 브라우저 그림 목록(`park`·`city`·`seoul`·`jamsil`·`busan`·`hanok`·`country`·`sea`·`jeju`·`osaka`·`kyoto`·`tokyo`·`japan`·`abroad`), `key`는 날짜 대신 쓰는 이름표.
```json
{ "source": "ai", "note": null,
  "placements": { "s0": { "slot": "path_right", "direction": "left", "pose": "sit", "caption": "파도 소리 듣는 중" } } }
```
`slot`: `path_left`·`path_center`·`path_right`, `direction`: `left`·`right`, `pose`: `stand`·`walk`·`sit`, `caption`: 40자 이하(넘으면 `null`). 같은 조합(그림·계절·밤·장소)은 서버 메모리 캐시(재시작하면 사라짐).

#### `POST /api/diary/ask/` — 내 펫에게 묻기
브라우저가 계산한 "기록 쪽지"와 규칙으로 찾은 답(`draft`, 없으면 `null`)을 질문과 같이 보낸다.
```json
{ "scope": "app", "question": "제일 많이 걸은 날은?", "draft": "{d1}이 최고야! 그날 10,800걸음이나 걸었어.",
  "notes": [ { "id": "most-1", "text": "많이 걸은 날 1위: {d1}, 10,800걸음, 하루랑." },
             { "id": "peer", "text": "또래와 비교: 또래 41명 중 상위 16%, 또래 평균보다 하루 400걸음 더 걸음." } ],
  "history": [ { "role": "me", "text": "안녕" }, { "role": "pet", "text": "안녕! 오늘도 같이 걷자." } ],
  "speaker": "하루", "nick": true, "mate": false }
```
```json
{ "source": "ai", "note": null, "answer": "{nick아}, {d1}이 최고였어! 10,800걸음이나 걸었잖아.", "expression": "happy",
  "sources": ["d1"], "used": ["most-1"], "next": ["다음은?", "그날 누구랑 걸었어?"] }
```
- `notes`: 120장까지, 한 장 500자, 모두 14,000자까지. `id`는 종류와 번호다(`most-1`).
  - 앱 기록: `type`·`average`·`peer`·`change`·`weekend`·`weekday`·`week`·`hour`·`streak`·`tenk`·`similar`·`mate`·`total`·`first`·`last`·`most`·`least`·`month`·`pets`·`pet`·`awards`·`next`·`day`·`why`·`award`
  - `scope: "place"`일 때만: `km`·`kmtop`·`trips`·`places`·`far`·`route`
  - 모르는 값은 0으로 쓰지 않고 뺀다. 물어본 날·달에 기록이 없으면 "기록 없음" 쪽지를 넣는다.
- `history`: 최근 6번 주고받은 말(12마디까지, 한 마디 400자). `question` 200자, `draft` 600자까지.
- `speaker`: 답하는 펫(일기 주인공)의 이름, 20자까지. 없거나 날짜·좌표 모양이 섞였으면 `"모찌"`로 답한다. `nick`·`mate`: 이름표를 써도 되는지(이름은 보내지 않는다).
- `sources`(근거가 된 날)와 `used`(쓴 쪽지)는 보낸 것 안에서만 남긴다. `used`에 통계 쪽지가 있으면 화면이 막대·숫자 칸을 붙인다. `next`: 이어서 물을 질문 2개까지.
- `expression`: `neutral`·`happy`·`calm`·`sleepy`·`surprised`·`sad`. 실패하면 `source: "rule"`, `answer: null`.

#### `POST /api/diary/write/` — 일기 글
일기를 연 뒤 화면 뒤에서 받아 두는 글이다. 한 번에 8개까지 묶는다(화면은 한 해 정리 1개, 상장 5장, 특별한 날 2일씩 보낸다). 실패했거나 빠진 글은 한 번만 더, 하나씩 부르고 그래도 없으면 규칙 글을 쓴다.
```json
{ "scope": "app", "nick": true,
  "items": [ { "id": "w1", "kind": "day", "speaker": "하루", "draft": ["{nick}아, 우와, 새 기록이야!"],
               "notes": [ { "id": "why-1", "text": "왜 특별한 날: 제일 많이 걸은 날." }, { "id": "day-1", "text": "{d1} 이날: 10,800걸음, 너랑 같이 걸음." } ] } ] }
```
```json
{ "source": "ai", "note": null,
  "items": { "w1": { "talk": ["{nick아}, 우리가 제일 많이 걸은 날이야!", "발바닥이 뜨끈뜨끈했어."], "diary": ["{nick이랑} 10,800걸음을 걸었다.", "오늘은 푹 자야겠다."], "note": null } } }
```
- `kind`: `review`(한 해 정리, `talk` 4~6마디), `day`(특별한 날, `talk` 2~4마디와 `diary` 2~4줄), `award`(상장 쪽지, `note` 한 줄).
- 줄 수가 모자라거나 숫자 확인을 통과하지 못한 글은 `items`에서 빠지고, 화면은 그 글만 규칙 글로 둔다.

> 메모(요청 아님): 칸 이름은 지금 DB 표 없이 서버 메모리에만 둔다. 발표 후 필요하면 public 스키마에 Django 마이그레이션으로 만든다 — 시각 칸 없이, 위도·경도는 정수 ×10, `country`는 NULL 허용, `kind`는 CHECK.
