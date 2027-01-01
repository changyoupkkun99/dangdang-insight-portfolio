# 스트림 단계 (수집 → Kafka → Flink → 서비스 원본, 검색 색인)

규약은 [`docs/contract/pipeline-contract.md`](../docs/contract/pipeline-contract.md), 표는 [`db/init/001_insight.sql`](../db/init/001_insight.sql)이 기준이다.
서비스 정의는 [`compose/stream.yml`](../compose/stream.yml)(루트 `docker-compose.yml`이 include).

```
운영 앱 DB(core.*, 읽기 전용) ─ insight-collector ─▶ 운영 Kafka insight.walker / insight.step.daily / insight.step.interval
                                                        │
                                   insight-flink-jm/tm (SQL 작업 insight-stream) ─▶ insight-db insight.walker / step_daily / step_interval
                                                                                        │
                                                                     insight-indexer ─▶ insight-es 색인 insight-step-daily (nori)
```

## 서비스

| 서비스 | 하는 일 | 네트워크 | 메모리 상한 |
| --- | --- | --- | --- |
| `insight-topic-init` | 한 번 실행. `insight.*` 토픽 3개 생성(파티션 1, 복제 1, `retention.ms=604800000`, `segment.ms=86400000`), 이미 있으면 설정만 맞춤. `insight.*`가 아닌 이름은 거부 | prod | 256m (끝나면 종료) |
| `insight-collector` | 60초마다 원천을 읽어 Kafka로 보냄(아래) | default, prod | 96m |
| `insight-flink-jm` | Flink 1.20.1 JobManager(프로세스 448m). Kafka 분할 탐색이 여기서 돌아 운영망에도 붙음 | default, prod | 480m |
| `insight-flink-tm` | TaskManager(프로세스 704m, 슬롯 2: 운영 작업 1 + 시험 작업 1), 체크포인트 30초 → 볼륨 `insight-flink-checkpoints` | default, prod | 736m |
| `insight-flink-submit` | 30초마다 JM REST `/jobs/overview`를 보고 살아 있는 `insight-stream`이 없으면 SQL을 제출(JM 재시작 복구) | default | 320m |
| `insight-es` | Elasticsearch 8.14.3 + `analysis-nori`, 단일 노드, 보안 끔, 호스트 포트 없음, 힙 256m | default | 768m |
| `insight-indexer` | 60초마다 바뀐 날을 색인, 비활성 계정 문서 삭제 | default | 96m |

상주 서비스 상한 합계 2,496MiB, 실사용 약 1.4GB(2026-12-21 측정: 수집기 28, JM 262, TM 325, 제출기 7(제출 순간 약 230), ES 616, 색인기 34MiB).

## 고른 버전

- 이미지: `flink:1.20.1-java17`, `docker.elastic.co/elasticsearch/elasticsearch:8.14.3`(+ nori), `python:3.12-slim`, `apache/kafka:3.8.0`(토픽 생성 도구만).
- Flink 커넥터(Maven Central, Dockerfile에서 SHA-1(게시값)과 SHA-256(고정값) 둘 다 확인):
  - `flink-sql-connector-kafka 3.4.0-1.20`
  - `flink-connector-jdbc-core 3.4.0-1.20` + `flink-connector-jdbc-postgres 3.4.0-1.20` (3.3.0부터 방언이 모듈로 나뉘어 둘 다 필요)
  - `org.postgresql:postgresql 42.7.15`
- 파이썬: `confluent-kafka 2.16.2`(arm64 휠), `psycopg[binary] 3.3.10`, `elasticsearch 8.14.0`.

## 계정 키 (웹도 똑같이 만들어야 함)

[`collector/insight_collector/userkey.py`](collector/insight_collector/userkey.py) (표준 라이브러리만, 그대로 복사해 써도 됨)

```python
hmac.new(INSIGHT_UID_PEPPER.encode("utf-8"), firebase_uid.encode("utf-8"), hashlib.sha256).hexdigest()
```

- 키 = `.env`의 `INSIGHT_UID_PEPPER` **문자열의 UTF-8 바이트**. hex처럼 보여도 hex 디코딩하지 않는다. 공백도 지우지 않는다.
- 메시지 = Firebase UID 문자열의 UTF-8 바이트. 결과 = 소문자 hex 64자.
- 원문 UID와 원천 `user_id`는 메시지·DB·로그 어디에도 남기지 않는다.

## 동작

### 수집기 (`collector/`)
- 원천 연결은 하나만, 주기마다 새로 열고 닫는다. 읽기 전용 세션 + autocommit이라 SELECT 하나가 트랜잭션 하나다(원천 계정의 statement_timeout 30s·idle_in_transaction 60s·연결 3개 제한에 맞춤). 허용된 열만 이름으로 고른다.
- 산책러: 원천 활성 계정 키 ↔ `insight.walker` 활성 키. 새 키 → `is_active:true`, 사라진 키(원천은 CASCADE 삭제라 사라짐이 삭제 신호) → `is_active:false`. 이미 비활성인데 걸음 사본이 남은 키(재처리 등)도 `false`를 다시 보낸다.
  한 주기에 활성 키의 20%(최소 5)를 넘게 사라지면 원천 이상으로 보고 삭제만 보류하고 `last_error`에 남긴다(사본 전체가 지워지는 사고 방지).
  `source_updated_at`은 원천에 수정 시각 열 권한이 없어 수집기가 알아챈 시각이다.
- 걸음: `(updated_at, user_id, stat_date[, bucket_start])` 키셋 페이지(1,000행). 하한은
  처음 = 전체, 평소 = **앞 주기 읽기 시작 시각(원천 시계) − 5분**, 수집기 재시작 직후 = 체크포인트 − 5분.
  원천 `updated_at`이 트랜잭션 시작 시각이라 늦게 커밋된 행을 놓치지 않게 겹쳐 읽고, 원천이 한동안 안 바뀌어도 같은 행을 매번 다시 보내지 않는다. 받는 쪽은 기본 키 upsert라 겹친 전송은 결과를 바꾸지 않는다.
- flush가 성공한 뒤에만 `insight.collect_checkpoint`(원천 `walker`/`step_daily`/`step_interval`)에 체크포인트(본 행의 가장 늦은 `updated_at`)·건수를 남긴다. 실패하면 `last_error`만 남기고 다음 주기에 다시 읽는다.
- `INSIGHT_SOURCE_DSN`이 비어 있으면 수집하지 않고 그 사실을 로그와 `last_error`에 남긴 채 기다린다.

### Flink (`flink/`)
- 작업 [`sql/insight_job.sql`](flink/sql/insight_job.sql): Kafka JSON 원천 3개 → 가공 → JDBC upsert 3개를 `EXECUTE STATEMENT SET` 하나로(작업 이름 `insight-stream`, 소비자 그룹 `insight-flink`, 커밋된 오프셋부터·없으면 처음부터).
  파일은 틀이고 제출기가 `envsubst`로 토픽·그룹·접속 정보를 채운다(채운 파일과 sql-client 출력은 임시 폴더에만 두고 지운다).
- 가공: ISO 요일 `MOD(DAYOFWEEK(d) + 5, 7) + 1`(Flink DAYOFWEEK는 1=일요일), 주말, 활동 수준(Tudor-Locke), `keywords`(`요일,주말|평일,활동수준`), 시·시간대, `processed_at`.
  길이가 다른 문자열 상수의 CASE가 CHAR(n)이 되어 공백이 붙지 않도록 상수를 `CAST(… AS STRING)`으로 감쌌다.
- `updated_at`·`first_seen_at`은 쓰지 않는다(트리거·기본값). 같은 내용이 다시 오면 `processed_at`만 바뀌고 `updated_at`은 그대로다(시험으로 확인).
- 시각: 세션 시간대 UTC + JVM UTC에서 `TIMESTAMP_LTZ → TIMESTAMP`로 바꿔 쓰면 드라이버가 `+00`을 붙여 보내 timestamptz에 같은 순간이 들어간다(insight-db는 Asia/Seoul). 실데이터 400행을 Kafka 메시지와 비교해 400/400 일치.
- 깨진 JSON·잘못된 키는 버린다(`json.ignore-parse-errors`, WHERE 거르기, NOT NULL 위반 행 버림). 재시작은 exponential-delay.
- JM은 HA가 없어 재시작하면 작업이 사라진다. 제출기가 30초 안에 알아채 다시 제출하고, 오프셋은 Kafka 그룹에 커밋돼 있어 이어서 읽는다(재시작 시험: 약 80초 뒤 RUNNING, 다시 처리한 행 0).

### 색인기 (`search/indexer/`)
- 색인 `insight-step-daily`(샤드 1, 복제 0, `dynamic: strict`), 문서 ID `{user_key}:{stat_date}`.
  분석기 `ko_nori`(nori_tokenizer mixed + 품사 거르기 + readingform), 자동완성용 `text.prefix`·`keywords.prefix`(edge n-gram 1~12).
- 하한은 수집기와 같은 방식(앞 주기 시작 시각 − 2분, 재시작 직후 체크포인트 − 2분, 색인을 새로 만들면 전체). step_daily **또는** step_interval이 바뀐 날을 다시 넣고, 그날 15분 걸음을 시별로 더해 최다 시·시간대를 붙인다. step_daily 행이 없어진 날은 문서를 지운다.
- 비활성 산책러 문서는 **매 주기** `delete_by_query`로 지운다. 10주기마다(그리고 색인을 새로 만든 직후) 색인 전체를 표와 맞춘다(남은 문서 삭제, 빠진 문서 추가).
- `insight.index_checkpoint`에 체크포인트·넣은 수·지운 수·오류를 남긴다.

웹 검색 예(항상 `user_key` 필터):

```json
{"query": {"bool": {"filter": [{"term": {"user_key": "<키>"}}],
                    "must": [{"match": {"text": "토요일 저녁"}}]}}}
```
자동완성은 `{"match": {"keywords.prefix": "아주"}}` 또는 `text.prefix`.

## 실행 (서버 `~/dangdang-insight`)

```sh
docker compose build insight-collector insight-flink-jm insight-es insight-indexer
docker compose up --no-deps insight-topic-init                       # 토픽 만들고 끝남(exit 0)
docker compose up -d --no-deps insight-flink-jm insight-flink-tm insight-es
docker compose up -d --no-deps insight-flink-submit insight-collector insight-indexer
```
`insight-flink-tm`·`insight-flink-submit`은 `insight-flink-jm`과 같은 이미지(`dangdang-insight/flink:1.20.1`)를 쓴다.

## 확인 (단계별 건수)

```sh
# 0. 원천(건수만) — 수집기 컨테이너에서, 원천 연결 1개
docker exec dangdang-insight-insight-collector-1 python -c "
import os; from insight_collector.sources import connect_source
with connect_source(os.environ['INSIGHT_SOURCE_DSN']) as c:
    for s in ('select count(user_id) from core.app_user where is_active',
              'select count(d.user_id) from core.step_daily d join core.app_user u using (user_id) where u.is_active',
              'select count(i.user_id) from core.step_interval i join core.app_user u using (user_id) where u.is_active'):
        print(c.execute(s).fetchone()[0])"
# 1. 수집 체크포인트
docker compose exec insight-db psql -U insight_admin -d insight -c "select * from insight.collect_checkpoint order by 1"
# 2. Kafka 끝 오프셋과 Flink 소비 지연(LAG)
docker compose run --rm --no-deps --entrypoint /opt/kafka/bin/kafka-consumer-groups.sh insight-topic-init \
    --bootstrap-server kafka:9092 --describe --group insight-flink
# 3. Flink 작업·체크포인트
docker compose exec insight-flink-jm curl -s localhost:8081/jobs/overview
# 4. 서비스 원본 건수
docker compose exec insight-db psql -U insight_admin -d insight -c "select (select count(*) from insight.walker where is_active) walkers,
  (select count(*) from insight.step_daily) daily, (select count(*) from insight.step_interval) interval_rows, (select max(processed_at) from insight.step_daily)"
# 5. 색인
docker compose exec insight-es curl -s localhost:9200/insight-step-daily/_count
docker compose exec insight-db psql -U insight_admin -d insight -c "select * from insight.index_checkpoint"
```

2026-12-21 첫 실행 결과: 원천 활성 계정 132 · step_daily 2,084 · step_interval 41,134 = insight 표 같은 수 = 색인 문서 2,084, 걸음 합계도 원천과 같음. 소비 지연 0.
(`collect_checkpoint.total_sent`는 겹쳐 읽은 재전송까지 센 누적 전송 수라 행 수보다 크다.)

## 시험

```sh
# 맥: 단위 시험 (DB·Kafka 없이)
cd pipeline/collector && uv run --python 3.12 --with pytest --no-project -- python -m pytest -q
cd pipeline/search/indexer && uv run --python 3.12 --with pytest --no-project -- python -m pytest -q
# 서버: 가짜 데이터로 Flink 가공·색인 경로 시험(시험 DB·시험 토픽을 만들고 끝나면 지움)
bash pipeline/flink/tests/run_scratch_test.sh
```

서버 시험이 확인하는 것: 요일·주말·활동 수준 경계 11개·keywords·시간대 경계 20개, `source_updated_at`이 메시지 순간과 같음, 같은 내용 재전송 시 `updated_at` 그대로(`processed_at`만 늦어짐), 값이 바뀐 행만 `updated_at` 오름, `is_active:false` → 사본 삭제, 깨진 메시지에도 작업 유지, nori 검색·자동완성, 비활성 계정 문서 삭제, 사라진 날 문서 삭제.

## 주의

- 운영 서버 공용이다. compose는 이 폴더에서 `build <svc>`와 `up -d --no-deps <svc>`만 쓴다. 운영 컨테이너(`dangdang-*`, `zeta-director-*`)와 `insight.*`가 아닌 토픽은 건드리지 않는다.
- 비밀값은 `.env`에만 있다. `docker compose config`(값이 펼쳐져 나옴) 대신 `docker compose config -q`로 검사한다.
- 실데이터는 건수·합계만 본다. 시험은 가짜 키(`a`×64 등)로 시험 DB·시험 토픽에서만 한다.
- JM을 다시 만들면 볼륨에 예전 작업의 체크포인트 폴더(수 KB)가 남는다. 필요하면 정리한다.
