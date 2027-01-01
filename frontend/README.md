# 댕댕 인사이트 — 프런트엔드

만보기 앱 "댕댕워커즈" 사용자가 **앱과 같은 계정으로 로그인해** 자기 걸음 통계와 AI 요약을 보는 Vue 화면이다.
백엔드(Django, 같은 출처의 `/api/…`)가 주는 값만 그린다.

- Vue 3(`<script setup>`) + Vite + vue-router 4, JavaScript(TypeScript 없음)
- 로그인: Firebase JS SDK(모듈형) `firebase/auth` — Google·Apple 팝업
- 상태 관리는 작은 모듈(`lib/auth.js`, `composables/useMe.js`, `useAsync`)만 쓴다. Pinia·UI 프레임워크·차트 라이브러리 없이 CSS와 SVG로 그린다.
- 외부 폰트·CDN을 불러오지 않는다. 글꼴은 Pretendard가 깔려 있으면 쓰고, 없으면 시스템 글꼴.

## 실행

Node 22 이상.

```sh
cd frontend
npm install

npm run dev                       # /api → http://127.0.0.1:8000 (Django)
VITE_API_TARGET=http://127.0.0.1:8765 npm run dev   # 다른 주소로 보낼 때

# 산책 일기를 실제 계정으로 볼 때: 로그인 설정(/api/config/)과 아직 배포 전인 일기 API(/api/me/pets/, /api/diary/)는 내 컴퓨터 Django로,
# 나머지(기록 검색 등)는 운영 서버로. 운영 서버가 답하지 않아도 로그인하고 앱 걸음(me/pets/의 steps)과 펫을 볼 수 있다.
VITE_API_TARGET=https://dangdang-insight.tail81ab5d.ts.net VITE_DIARY_API_TARGET=http://127.0.0.1:8000 npm run dev
# (다른 창) cd backend && DEBUG=True DATABASE_URL=sqlite:////tmp/insight-dev.sqlite3 python manage.py runserver 8000
# 예시로 둘러보기와 가짜 로그인(VITE_FIXTURES=1)에서는 산책 일기에 앱 걸음 · 펫을 붙이지 않는다(지어낸 값이라서).

VITE_FIXTURES=1 npm run dev       # 백엔드·Firebase 없이 예시 데이터 + 가짜 로그인(개발 서버 전용)

npm run test                      # vitest + @vue/test-utils (jsdom), firebase/auth는 대역
npm run build                     # → frontend/dist (Django가 / 에서 서빙)
```

## 로그인 흐름

1. 시작할 때 `GET /api/config/`로 Firebase 웹 설정·로그인 방법·처리방침 주소를 받는다(코드에 설정을 적지 않는다).
   같은 시간에 `firebase/auth` 묶음을 불러온 뒤 `initializeApp` → `getAuth`.
2. `onAuthStateChanged`가 로그인 상태를 정한다. 라우터 가드는 첫 상태를 받을 때까지 기다린 뒤
   로그인하지 않았으면 개인 화면을 `/login?next=<가려던 주소>`로 보낸다. 세션은 SDK 기본 저장 방식(브라우저에 유지)을 쓴다.
3. `/login`의 버튼이 `signInWithPopup`을 부른다. Google은 `GoogleAuthProvider`(계정 고르기 창), Apple은 `OAuthProvider('apple.com')`에 `email`·`name` 범위.
   팝업 오류: 사용자가 닫음 → 아무 표시 없음, 팝업 차단 → 허용 안내, 도메인·방법 오류와 그 밖 → 짧은 문구 + 작은 코드.
4. `/api/me/…` 요청마다 `Authorization: Bearer <await user.getIdToken()>`을 붙인다(`api/client.js`).
   401을 받으면 로그아웃하고 `/login?next=…&reason=expired`("로그인이 풀렸어요")로 보낸다(`lib/session.js`).
5. 헤더의 로그아웃은 `signOut` 후 로그인 화면으로 간다. 로그아웃하면 들고 있던 내 정보(`/api/me/`)를 비운다.

`/api/config/`를 받지 못하면 로그인 화면에 서버 메시지와 "다시 시도"가 나온다.

## 화면

| 경로 | 화면 | API |
| --- | --- | --- |
| `/login` | 브랜드, 한 줄 설명, Google(흰 알약+옅은 그림자)·Apple(검정 알약) 버튼, 처리방침·파이프라인 링크 | `config/` |
| `/` | 내 통계: AI 요약 카드, 숫자 타일 5개(하루 평균·또래 대비+상위 N%·주말 vs 평일·연속으로 걸은 날·지난 4주 대비), 28일 막대(주말 옅게), 시간대 24칸(가장 많이 걷는 시각 검정), 또래 분포 띠(10~90%·25~75%·내 평균), 주별 선(나 실선·전체 평균 점선), 최애 캐릭터, 비슷한 산책러 | `me/`, `me/overview/`, `me/buddies/`, `POST me/summary/` |
| `/search` | 기록 검색: 검색어, 걸음 수준·주로 걷는 때·평일/주말·기간, 정렬, 쪽 나눔. 조건은 주소 쿼리에 담긴다. 맞은 부분은 `<mark>` | `me/search/` |
| `/ask` | AI에게 묻기: 200자, 예시 칩 4개, 답변 + 근거 기록 카드 + 찾은 경로 | `POST me/ask/` |
| `/pipeline` | 파이프라인(로그인 없이): 수집→Kafka→Flink→HDFS→배치→검색→추천 카드, 상태 점, 20초마다 새로 받음, AI 예산 막대, 계정 동기화 시각 | `pipeline/status/` |
| `/diary` | 산책 일기: 앱 기록만으로 바로 보거나(동의 없음) Google 타임라인 파일을 브라우저 안에서 읽어 앱 기록과 합친 일기장. 돌아보기(요약·상장·일상·달력), 하루하루(특별한 날 목차와 한 장씩, 걸은 길·하루 언덕길), 내 펫에게 묻기. 파일은 서버로 보내지 않는다. 묻기 답과 일기 글은 AI가 앱 기록 요약을 보고 쓴다(묻기에서 끌 수 있고, 닉네임과 정확한 날짜는 보내지 않는다). 선택 체크박스(기본 꺼짐)를 켜면 도시 수준의 장소·여행·걸은 거리도 보낸다 | `me/pets/`(펫·닉네임·날짜별 앱 걸음·시간대별 걸음), `me/search/`(날짜별 앱 걸음, 겹치면 이 값), `me/overview/`(묻기의 통계), `POST me/ask/`(묻기에서 닉네임으로 비교할 때만), `POST diary/ask/`·`diary/write/`, 선택 시 `diary/place-names/`·`diary/pet-pose/` |
| 그 밖 | 404 | - |

산책 일기의 계산은 `src/lib/`에 있다: `diary.js`(앱·구글 기록 합치기, 한 해 정리, 조사), `hours.js`(시간대), `awards.js`(상장), `specialDays.js`(특별한 날과 펫의 말),
묻기의 규칙 답 `askTalk.js`(말 알아듣기·앞 대화 잇기)·`petAsk.js`(일기 답)·`statAsk.js`(닉네임·통계 답)·`mateAsk.js`(다른 산책러의 닉네임을 대는 말: AI로 보내지 않는다), 대화 보관 `askStore.js`(브라우저 메모리),
AI에 보내는 `askNotes.js`(기록 쪽지·날짜 이름표)·`nameTags.js`(이름표 되돌리기와 조사)·`diaryWrite.js`(일기 글)·`diaryAi.js`(먼 곳 이름·펫 자리), `awardArt.js`·`hillArt.js`·`scene.js`(도트 그림). 화면은 `src/components/diary/`, 묶는 곳은 `views/WalkDiaryView.vue`다.

- 오류는 서버 `{"error":{"code","message"}}`의 `message`를 그대로 보여 준다. `sync_stale`(503)·`not_found`(404)는 화면 전체를 대신하는 차분한 안내 카드로,
  `search_unavailable`·`ai_limit` 등은 붉은 경고 없이 보여 준다.
- `source: "live"`(일 배치 전)면 제목 옆에 "오늘 밤 배치 뒤 또래 비교가 채워져요". 또래가 없으면(`peers: null`) 분포 띠 대신 "또래가 10명 이상 모이면 보여요".
- 최애 캐릭터 초상화(64×64 도트)는 `image-rendering: pixelated`로 2배(128px)로 그린다.
- 그래프는 마우스를 올리거나, 그래프에 초점을 둔 뒤 ←/→ 키로 값을 본다.

## 예시 데이터(개발 서버 전용)

`VITE_FIXTURES=1 npm run dev`일 때만 `src/dev/fixtures.js`가 API 응답과 가짜 로그인을 대신한다.
`client.js`·`auth.js`가 `import.meta.env.DEV && import.meta.env.VITE_FIXTURES === '1'` 조건 안에서만 불러오므로 `npm run build` 결과에는 들어가지 않는다
(빌드 뒤 `grep -l fixture dist/assets/*`가 비어 있어야 한다).

주소에 `?fx=<상황>`을 붙이면 바뀐다(탭을 닫기 전까지 기억):
`default` · `nopeers`(또래 없음·배치 전·저장된 요약 없음) · `stale`(503 sync_stale) · `nodata`(404) · `buddy-empty` · `buddy-unavailable` ·
`signedout` · `popup-blocked` · `expired`(첫 통계 요청이 401) · `ai-limit`.
가짜 로그인에서 로그아웃하면 그 탭에서는 로그아웃 상태가 이어진다(로그인 버튼으로 다시 들어온다).

## 폴더

```
frontend/
├── index.html, vite.config.js      # /api 프록시(VITE_API_TARGET), vitest 설정
├── src/
│   ├── main.js, App.vue, router.js  # router.js: 로그인 가드, safeNext
│   ├── api/client.js                # request(): 토큰, 오류 모양 → ApiError, 401 처리기
│   ├── api/index.js                 # API 함수
│   ├── lib/auth.js                  # Firebase 로그인 상태·팝업·토큰·오류 문구
│   ├── lib/session.js               # 로그인 상태 ↔ API·라우터 연결
│   ├── lib/format.js, chart.js, highlight.js, errors.js, labels.js
│   ├── composables/                 # useAsync, useMe, useInterval, useNow, useWidth
│   ├── components/                  # AppHeader, Panel, StateBlock, NoticeCard, Pagination, HighlightText, DayCard,
│   │   │                            # SummaryCard, KpiTiles, PeerStrip, BuddyCard, SimilarList
│   │   └── charts/                  # BarChart, LineChart (SVG)
│   ├── views/                       # Login, Home, Search, Ask, Pipeline, NotFound
│   ├── dev/fixtures.js              # 개발 서버 전용 예시 데이터
│   └── styles/base.css
└── tests/
    ├── setup.js
    ├── mocks/firebase.js            # firebase/app·firebase/auth 대역
    └── unit/                        # client(오류 읽기·토큰·401), highlight(<mark>, v-html 없음), format(상위 N%),
                                     # router(가드·next·401 뒤 로그인 화면), auth, 카드(KPI null·캐릭터 empty/unavailable·요약), HomeView
```

## 디자인 규칙

댕댕워커즈 앱과 같다. 흰 바탕, 카드 `#F5F5F5` 둥근 모서리(20~28px), 테두리 선 없음, 주 버튼 검정 알약·보조 버튼 `#ECECEC` 알약.
강조색은 검정 `#202020`, 보조 값은 회색. 연두·올리브 초록은 쓰지 않는다. 상태 점만 조용한 색(정상 짙은 회색, 늦음·확인 필요 호박색, 대기 회색, 멈춤 옅은 빨강).
숫자는 고정폭 숫자(tabular-nums)와 쉼표. 키보드로 초점을 옮길 때만 검정 초점 표시가 보인다.
