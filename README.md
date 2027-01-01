<img src="docs/screens/readme/logo.png" alt="" width="80">

# 댕댕 인사이트

만보기 앱 **댕댕워커즈**의 걸음 기록으로 내 걷는 습관을 보여 주는 웹 서비스입니다.
SSAFY 16기 대전 6반 관통 프로젝트로 2026년 12월 11일부터 24일까지 이희철, 이창엽 두 명이 만들었습니다.

**[체험 사이트 열기](https://changyoupkkun99.github.io/dangdang-insight/)**: 로그인 없이 예시 기록으로 모든 화면을 써 볼 수 있습니다.

[![내 통계 화면. 예시 기록](docs/images/home.png)](https://changyoupkkun99.github.io/dangdang-insight/)

- 운영 사이트: <https://dangdang-insight.tail81ab5d.ts.net> (앱과 같은 계정으로 로그인하면 내 기록이 나옵니다)
- 댕댕워커즈 앱: [App Store](https://apps.apple.com/kr/app/id6824345558), [Google Play](https://play.google.com/store/apps/details?id=com.solom.picrewclone)
- 정리한 글: [이창엽의 노션 포트폴리오](https://app.notion.com/p/4485041f766f81bb8176d35f50536eeb)

## 왜 만들었나요

앱에서는 오늘 걸음과 주간 그래프만 볼 수 있습니다. "또래보다 많이 걷나?", "주말에 덜 걷나?", "그날 누구와 걸었지?" 같은 질문에는 답하기 어렵습니다.
그래서 앱에 쌓인 실제 걸음 기록을 모아 통계, 검색, 일기, 대화로 돌아볼 수 있게 만들었습니다.

## 기능

### 내 통계

**맡은 사람: 이희철**

최근 4주 걸음, 또래 중 내 위치, 많이 걷는 요일과 시간, 12주 추이를 한 화면에 보여 줍니다.

<img src="docs/images/stats.gif" alt="내 통계 화면을 위에서 아래로 내려 보는 모습" width="760">

### 걸음 소울메이트

**맡은 사람: 이희철**

걷는 시간대와 요일이 나와 가장 닮은 사람을 찾아 줍니다. 걸음 수는 감추고 비슷한 정도만 보여 줍니다.

<img src="docs/images/soulmate.gif" alt="나와 소울메이트의 시간대와 요일을 비교하는 화면" width="760">

### 기록 검색

**맡은 사람: 이희철**

"주말 저녁", "만 보 넘게 걸은 날"처럼 말로 날짜를 찾습니다. 알아들은 조건을 함께 보여 줍니다.

<img src="docs/images/search.gif" alt="주말 저녁을 검색해 맞는 날만 나오는 화면" width="760">

### 산책 일기

**맡은 사람: 이창엽**

같은 기록을 그래프 대신 일기장으로 돌아봅니다. 앱 기록만으로 바로 열 수 있고, 구글 지도 타임라인 파일을 더하면 걸은 길까지 나옵니다. 지도 파일은 브라우저 안에서만 읽고 서버로 보내지 않습니다.

| 하루 언덕길 | 걸은 길 |
| --- | --- |
| ![하루 동안의 걸음으로 만든 언덕을 펫이 걷는 화면](docs/images/diary-hill.gif) | ![위에서 본 도트 땅에서 걸은 길을 따라가는 화면](docs/images/diary-route.gif) |
| 많이 걸은 시간일수록 높아지는 언덕을 그날의 펫과 걷습니다 | 지도 파일이 있는 날은 걸은 길을 따라 걷습니다(지어낸 파일) |

기록으로 받는 상장은 만보상, 한 달 개근상처럼 모두 14종입니다.

<img src="docs/images/diary-awards.png" alt="걸음 기록으로 받은 상장을 모은 화면" width="760">

내 펫에게 물으면 내 기록을 근거로 펫의 말투로 답하고, 근거가 된 날짜를 보여 줍니다.

<img src="docs/images/diary-ask.gif" alt="펫에게 물으면 펫의 말투로 답하는 화면" width="420">

### AI 채팅

**맡은 사람: 이창엽**

"지난달 주말에 얼마나 걸었어?"라고 물으면 맞는 날을 먼저 찾고 그 기록으로 답합니다. "그중 저녁만"이라고 이어 물으면 앞 조건에 저녁을 더해 다시 찾습니다.

<img src="docs/images/ai-chat.gif" alt="걸음 기록을 묻고 이어서 물어보는 화면" width="420">

### 데이터 파이프라인

**맡은 사람: 이희철**

앱에 새로 쌓인 걸음을 1분마다 가져오고, 매일 새벽 3시 30분에 또래 비교와 소울메이트를 계산합니다. 단계마다 건수와 상태를 볼 수 있습니다.

<img src="docs/images/pipeline.gif" alt="수집부터 추천까지 단계별 상태를 보여 주는 화면" width="760">

펫에게 묻기와 AI 채팅 화면은 이창엽의 계정 기록이고, 나머지 화면의 숫자와 닉네임은 모두 예시입니다. 펫은 댕댕워커즈 앱의 캐릭터입니다.

## 어떻게 만들어졌나요

노란 상자는 이창엽, 나머지는 이희철이 맡았습니다.

```mermaid
flowchart TB
  APP["댕댕워커즈 앱"]
  FS[("Firestore<br/>본인 펫, 걸음")]

  subgraph PIPE["데이터 파이프라인"]
    C1["1분마다<br/>수집기 → Kafka → Flink"]
    B1["매일 03:30<br/>Airflow + Spark, HDFS"]
  end

  PG[("PostgreSQL<br/>+ pgvector")]
  ES[("Elasticsearch")]

  subgraph WEB["웹 서버 (Django REST Framework)"]
    A1["통계, 검색 API"]
    A4["AI 채팅 API"]
    A2["내 펫과 걸음 API"]
    A3["산책 일기 AI API"]
  end

  subgraph BR["브라우저 (Vue 3)"]
    P1["내 통계, 검색,<br/>파이프라인 화면"]
    P2["AI 채팅 화면"]
    D1["산책 일기 계산과 화면"]
  end

  GF["구글 지도<br/>타임라인 파일"]
  CL["Claude API"]

  APP --> C1 --> PG
  APP --> FS
  PG <--> B1
  PG --> ES
  PG --> A1
  PG --> A4
  ES --> A1
  ES --> A4
  FS --> A1
  FS --> A2
  A1 --> P1
  A4 --> P2
  A1 --> D1
  A2 --> D1
  GF -->|"서버로<br/>보내지 않음"| D1
  D1 <--> A3
  A1 <--> CL
  A3 <--> CL
  A4 <--> CL

  classDef mine fill:#ffcf4a,stroke:#9a5b00,stroke-width:3px,color:#1a1a1a
  class D1,A2,A3,A4,P2 mine
```

## 쓴 기술

| 구분 | 기술 | 쓴 곳 |
| --- | --- | --- |
| 화면 | Vue 3, Vue Router, Vite | 다섯 화면. 그래프는 차트 라이브러리 없이 CSS와 SVG로 그림 |
| 서버 | Django REST Framework | 통계, 검색, AI, 산책 일기 API |
| AI | Claude API | 통계 요약, AI 채팅, 산책 일기 답과 글 |
| 로그인, 앱 기록 | Firebase Authentication, Firestore | 앱과 같은 계정으로 로그인, 본인의 펫과 걸음 읽기 |
| 실시간 처리 | Kafka, Flink | 새 걸음을 모으고 다듬어 저장 |
| 하루 한 번 계산 | Airflow, Spark, HDFS | 또래 비교, 추이, 소울메이트 계산과 보관 |
| 저장, 검색 | PostgreSQL + pgvector, Elasticsearch(nori) | 걸음 기록 저장, 걷는 모양이 닮은 사람 찾기, 한국어 검색 |
| 운영 | Docker Compose, OCI 서버 한 대, Tailscale Funnel | 전체 서비스와 자동 배포 |
| 시험 | Vitest, Django 시험, pytest | 화면, 서버, 파이프라인 |

## 누가 무엇을 맡았나요

| 이희철 | 이창엽 |
| --- | --- |
| 기획과 화면 디자인 | 산책 일기 전체 |
| 데이터 파이프라인 | AI 채팅 |
| 통계, 소울메이트, 기록 검색 | 구글 지도 타임라인 연동 |
| 서버 운영과 앱 출시 | 앱 아이템 디자인 |

AI 채팅은 기록 검색에서 만든 조건 읽기와 검색을 함께 씁니다.

앱 아이템은 겨울 아이템 11종을 디자인했습니다. AI로 초안을 만들고 다듬었습니다. 이 가운데 몽글 산타 수염과 체리 루돌프 코는 앱에서 크리스마스 한정으로 판매했고, 수염은 이희철이 한 번 더 다듬은 그림으로 나갔습니다.

<img src="docs/images/items.png" alt="겨울 아이템 11종" width="760">

## 문제 해결

이창엽이 맡은 부분에서 풀었던 문제입니다.

### 1. AI가 기록에 없는 숫자를 말하지 못하게 하기

- **문제:** AI는 말뜻을 잘 알아듣지만 걸음 수를 지어낼 수 있습니다.
- **해결:** 숫자는 코드가 계산하고 AI는 말만 하게 나눴습니다. 서버가 답 속의 숫자를 기록과 하나씩 맞춰 보고, 없는 숫자가 있으면 그 답을 버리고 규칙으로 만든 답을 보여 줍니다.
- **결과:** 12월 22일 시험에서 펫에게 25개를 물어 24개를 AI가 답했고 틀린 숫자는 찾지 못했습니다. 나머지 1개는 장소 질문이라 일부러 규칙으로 답하게 했습니다.
- **코드:** [diary_numbers.py](backend/insight/services/diary_numbers.py), [diary_ai.py](backend/insight/services/diary_ai.py)

### 2. 날짜가 AI로 그대로 가지 않게 막기

- **문제:** 질문에 적은 날짜가 가려지지 않고 AI로 갈 수 있었습니다. 날짜를 읽는 규칙과 가리는 규칙이 따로 있어서 "10.24" 같은 모양이 빠져나갔습니다.
- **해결:** 날짜 찾는 함수를 하나로 합쳐 읽기와 가리기에 같이 썼습니다. 날짜와 닉네임은 이름표로 바꿔 보내고 답을 받은 뒤 되돌립니다. 서버가 한 번 더 지웁니다.
- **결과:** 날짜 모양을 바꿔 가며 만든 질문 377개에서 새어 나간 날짜가 없었습니다.
- **코드:** [dateText.js](frontend/src/lib/dateText.js), [nameTags.js](frontend/src/lib/nameTags.js)

### 3. 불러오지 못한 기록을 "기록 없음"으로 보여 준 문제

- **문제:** 앱을 이미 쓰던 날인데 일기가 "앱을 쓰기 전이었나 봐"라고 말했습니다. 요청이 실패한 것과 기록이 없는 것을 구분하지 않은 탓이었습니다.
- **해결:** 불러오는 중, 불러오지 못함, 알 수 없음을 나눴습니다. 요청이 중간에 끊겨도 이미 받은 기록은 남깁니다.
- **결과:** 고친 뒤 확인할 때 요청 하나가 세 번 끊겼지만 화면은 정상으로 나왔습니다.
- **코드:** [diary.js](frontend/src/lib/diary.js)

## 결과

- 앱 사용자가 같은 계정으로 로그인해 자기 기록을 볼 수 있는 사이트로 배포했습니다.
- 자동 시험 약 1,000개를 통과했습니다.
- AI 채팅은 새 질문 24개 중 맞힌 답이 13개에서 20개로 늘었습니다(예시 기록, 2026년 12월 22일 채점).

## 실행해 보기

Node.js 22 이상만 있으면 예시 기록으로 모든 화면을 볼 수 있습니다.

```sh
cd frontend
npm ci
VITE_FIXTURES=1 npm run dev
```

서버까지 띄우는 방법은 [사용 방법](docs/usage.md)에 있습니다. 비밀값과 실제 사용자 기록은 저장소에 없습니다.

| 폴더 | 내용 |
| --- | --- |
| [frontend](frontend/) | Vue 화면. 체험 사이트는 `npm run build:demo`로 만듭니다 |
| [backend](backend/) | Django API |
| [pipeline](pipeline/) | 수집기, Flink, Elasticsearch 색인기, Airflow와 Spark, HDFS |
| [db](db/), [compose](compose/), [ops](ops/) | 표와 권한, 서비스 구성, 자동 배포 |
| [docs](docs/) | [기획서](docs/plan.md), [API 명세](docs/api-spec.md), [표와 토픽](docs/contract/pipeline-contract.md). `presentation`은 이전 발표 자료입니다 |

댕댕워커즈 앱 소스와 SSAFY에서 받은 자료는 넣지 않았습니다.
