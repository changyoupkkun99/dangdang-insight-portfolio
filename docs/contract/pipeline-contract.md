# 파이프라인 규약 (웹·수집기·Flink·배치가 함께 지키는 약속)

이 문서는 단계 사이에 오가는 데이터 모양만 적는다. 표 정의는 [`db/init/001_insight.sql`](../../db/init/001_insight.sql)이 기준이다.

## 1. 계정 키

- 원천(운영 앱 DB)의 Firebase UID는 서비스 밖으로 나가지 않는다.
- `user_key = HMAC-SHA256(key=INSIGHT_UID_PEPPER, msg=firebase_uid)`의 소문자 hex 64자.
  수집기와 웹(Django)이 같은 비밀값으로 같은 키를 만든다. 비밀값은 서버 `.env`에만 있다.
- 웹은 로그인 토큰을 검증한 뒤 토큰의 UID로 user_key를 만들어 자기 행만 읽는다. UID 원문은 저장하지 않는다.

## 2. Kafka 토픽 (운영 Kafka `kafka:9092`를 함께 쓰고, 이름으로 나눈다)

| 토픽 | 키 | 값(JSON) | 보내는 시점 |
| --- | --- | --- | --- |
| `insight.walker` | user_key | `{"user_key", "is_active", "source_updated_at", "sent_at"}` | 새 계정, 그리고 원천에서 사라지거나 비활성이 된 계정(`is_active:false`) |
| `insight.step.daily` | user_key | `{"user_key", "stat_date", "steps", "quality_flag", "source_updated_at", "sent_at"}` | 원천 `core.step_daily.updated_at`이 체크포인트보다 새 행 |
| `insight.step.interval` | user_key | `{"user_key", "stat_date", "bucket_start", "steps", "quality_flag", "source_updated_at", "sent_at"}` | 원천 `core.step_interval.updated_at`이 체크포인트보다 새 행 |

- 날짜는 `YYYY-MM-DD`(서울 날짜, 원천 그대로), `bucket_start`는 `HH:MM:SS`(서울 시각, 15분 단위).
- 시각(`source_updated_at`, `sent_at`)은 UTC ISO-8601 밀리초와 `Z` (`2026-12-21T11:00:00.000Z`).
- `insight.walker`의 `source_updated_at`은 수집기가 변화를 알아챈 시각이다(원천 `app_user`의 수정 시각 열은 읽기 권한 밖).
- 토픽은 파티션 1개, 보관 7일. 운영 Kafka는 자동 생성이 꺼져 있어 `insight-topic-init`이 만든다.
- 같은 행이 여러 번 와도 결과가 같아야 한다(받는 쪽은 기본 키로 upsert).

## 3. Flink 스트림 가공 → 서비스 원본 표 (F1303 → F1302)

| 입력 | 출력 표 | 덧붙이는 값 |
| --- | --- | --- |
| `insight.walker` | `insight.walker` | `processed_at` |
| `insight.step.daily` | `insight.step_daily` | `weekday`(1=월…7=일), `is_weekend`, `activity_level`, `keywords`, `processed_at` |
| `insight.step.interval` | `insight.step_interval` | `hour`, `day_part`, `is_weekend`, `processed_at` |

- 활동 수준(Tudor-Locke 걸음 기준): 0 = `쉬는 날`, 1~4,999 = `적게 걸은 날`, 5,000~7,499 = `가벼운 날`,
  7,500~9,999 = `보통`, 10,000~12,499 = `활발`, 12,500 이상 = `아주 활발`.
- 시간대: 0~5시 `새벽`, 6~10시 `아침`, 11~16시 `낮`, 17~20시 `저녁`, 21~23시 `밤`.
- `keywords`: `요일이름,주말|평일,활동수준` (예: `토요일,주말,아주 활발`).
- `updated_at`은 표의 트리거가 내용이 바뀔 때만 올린다. 색인기와 배치는 이 값으로 바뀐 행만 읽는다.
- `walker.is_active=false`가 되면 트리거가 그 계정의 모든 사본(원본·지표·추천)을 지운다. 색인기는 같은 계정의 문서를 지운다.

## 4. 검색 색인 (F1306)

- 색인 `insight-step-daily`: 문서 ID `{user_key}:{stat_date}`, nori 분석기.
  필드: `user_key`(keyword), `stat_date`(date), `steps`(integer), `weekday_name`, `is_weekend`(boolean),
  `activity_level`(keyword), `peak_day_part`(keyword), `peak_hour`(integer), `text`(nori 분석 본문).
  `text` 예: `2026년 12월 19일 토요일 주말, 12,345걸음, 아주 활발한 날, 저녁 7시에 가장 많이 걸음`.
- 색인기는 `step_daily` 또는 `step_interval`의 `updated_at`이 체크포인트보다 새 날짜만 다시 넣고(`insight.index_checkpoint`, 2분 겹쳐 읽기), 비활성 계정과 표에서 사라진 날의 문서는 지운다.
- 웹은 항상 `user_key` 필터를 붙여 자기 기록만 검색한다.
- `quality_flag = suspect_spike`(운영 앱의 판정, 하루 8만 보 초과)인 날은 색인하지 않는다. 웹의 통계·답(`stats.DAYS`)과 배치(`spark_aggs.counted_days`)도 같은 날을 뺀다. 원본 표와 HDFS 사본에는 그대로 남긴다.

## 5. 배치 (F1304 · F1307 · F1305 · F1312 · F1315)

Airflow DAG `insight_daily`, 매일 서울 03:30(앱 운영 집계가 끝난 뒤). 대상 날짜 = 서울 기준 어제.

1. `load_hdfs`: 서비스 원본에서 대상 날짜 전후 바뀐 행을 HDFS `hdfs://insight-namenode:8020/dangdang/step_daily/dt=YYYY-MM-DD/`,
   `.../step_interval/dt=YYYY-MM-DD/`(Parquet)에 날짜별로 덮어쓴다.
2. `aggregate` (Spark, HDFS를 읽음): 최근 28일 창으로 `insight.user_metric`, `insight.peer_distribution`을 `snapshot_date=대상 날짜`로 덮어쓴다.
   또래 = 28일 중 7일 이상 걸은 사용자, 10명 미만이면 분포를 만들지 않는다. 백분위는 대상자 안에서 `avg_steps` 기준.
3. `trend` (Spark): `insight.weekly_trend`(사용자별), `insight.weekly_overall`(전체)을 최근 26주 다시 계산해 덮어쓴다.
4. `recommend`: 28일 15분 걸음에서 31차원 패턴(시간대 24 + 요일 7)을 만들어 `insight.walk_pattern`에 넣고,
   pgvector 코사인 거리로 사용자마다 비슷한 산책러 5명을 `insight.similar_walker`에 덮어쓴다(28일 중 7일 이상 걸은 사람끼리).
   걸음 소울메이트의 닉네임은 배치가 다루지 않는다. 수집기가 매 주기 `core.public_nickname`·`core.public_nickname_block`(랭킹 참여자만, 매시 갱신)을
   `insight.walker_name`·`insight.walker_name_block`에 똑같이 맞추고, 웹이 `similar_walker`에서 닉네임이 있고 차단하지 않은 가장 가까운 한 명을 고른다. Kafka·HDFS·색인에는 넣지 않는다.
5. 매월 1일에는 `compact`: 지난달 날짜 폴더를 월 폴더 하나로 합친다(F1315, 선택).

각 작업은 시작과 끝을 `insight.batch_run`에 남긴다(입력·출력 건수, 오류).

## 6. 웹이 보여 주는 단계 현황 (F1311)

`/api/pipeline/status/`는 단계마다 `건수`와 `최신 시각`을 보여 준다.
수집(체크포인트) → Kafka(토픽 끝 오프셋) → Flink(작업 상태, 서비스 원본 건수·최신 `processed_at`) →
HDFS(날짜 폴더 수·최신 날짜) → 배치(`batch_run` 최신) → 검색(색인 문서 수·체크포인트) → 추천(행 수·계산 시각).
