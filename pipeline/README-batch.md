# 배치 단계 (HDFS · Airflow · Spark · 추천)

규약: [docs/contract/pipeline-contract.md §5](../docs/contract/pipeline-contract.md). 구성: [compose/batch.yml](../compose/batch.yml).

## 서비스

| 서비스 | 이미지 | 하는 일 | 메모리 상한 |
| --- | --- | --- | --- |
| `insight-namenode` | `dangdang-insight/hdfs:3.4.3` ([pipeline/hdfs](hdfs/)) | HDFS 이름 노드. RPC 8020, WebHDFS 9870(컨테이너 안에서만). 첫 시작 때만 포맷 | 512m (힙 256m) |
| `insight-datanode` | 같은 이미지 | 데이터 노드 1대, 복제 1 | 384m (힙 192m) |
| `insight-airflow-init` | `dangdang-insight/batch:airflow2.10.5-spark3.5.10` ([pipeline/batch](batch/)) | 한 번만: `airflow db migrate` (insight-db의 `airflow` DB) | 768m |
| `insight-airflow-scheduler` | 같은 이미지 | LocalExecutor. 작업(Spark local[2], 드라이버 576m)도 이 안에서 돈다 | 1400m |
| `insight-airflow-webserver` | 같은 이미지 | 프로필 `ui`에서만. `127.0.0.1:18093`, 로그인 없이 읽기 전용. 캡처 뒤 내린다 | 1g |

- Hadoop: Apache aarch64 배포본 3.4.3을 공개 sha512로 확인해 `eclipse-temurin:11-jre` 위에 올렸다(공식 이미지는 arm64가 없다).
- 배치 이미지: `apache/airflow:2.10.5-python3.12` + `openjdk-17-jre-headless` + `pyspark==3.5.10`(Hadoop 3.3 클라이언트가 HDFS 3.4와 hdfs://로 통신) + PostgreSQL JDBC 42.7.15(sha256 확인).
- 호스트 포트를 열지 않고 운영 네트워크에도 붙지 않는다. 비밀번호는 서버 `.env`에서 `${VAR}`로만 들어온다.
- HDFS 폴더: `/dangdang/step_daily/dt=YYYY-MM-DD/`, `/dangdang/step_interval/dt=…/`(Parquet), 합친 달은 `/dangdang/monthly/<표>/month=YYYY-MM/`.

## DAG `insight_daily`

매일 서울 03:30, `catchup=False`, `max_active_runs=1`. 대상 날짜 = 실행 시점(서울) 기준 어제.

```
load_hdfs → aggregate → trend → recommend → compact
```

| 작업 | 읽기 | 쓰기 |
| --- | --- | --- |
| `load_hdfs` | `insight.step_daily`, `step_interval`(JDBC) | HDFS 날짜 폴더. 매번 원본 전체를 스테이징에 쓰고 건수를 맞춘 뒤 폴더째 바꿔 끼운다 |
| `aggregate` | HDFS(28일 창 + 그 전 28일) | `user_metric`, `peer_distribution` (snapshot_date = 대상 날짜) |
| `trend` | HDFS(최근 26주, 월요일 시작) | `weekly_trend`, `weekly_overall` (통째로 교체) |
| `recommend` | HDFS(28일 15분 걸음) | `walk_pattern`(vector(31)), `similar_walker`(pgvector `<=>`로 5명, 이유 1~3개) |
| `compact` | HDFS 날짜 폴더 | 매월 1일만: 지난달 날짜 폴더 → 월 폴더 하나 (그 밖의 날은 skipped) |

- 또래 = 28일 중 7일 이상 걸은 사람. 또래가 10명 미만이면 `peer_distribution` 행과 백분위를 만들지 않는다.
  백분위 = 또래 중 나보다 `avg_steps`가 적은 사람 비율(나를 뺀 또래가 분모, 0.0~100.0).
- 패턴 31차원 = 시간대별 걸음 비율 24 + 요일별 걸음 비율 7(각각 합 1) → L2 정규화. `weekend_share`는 하루 걸음 기준 주말/전체.
  비슷한 산책러의 평균 걸음은 100 단위로 반올림해서만 넣는다.
- 결과 표는 표마다 한 트랜잭션(범위 DELETE → INSERT → 비활성 계정 행 정리)으로 바꾼다. 실패하면 이전 결과가 남는다.
  `walk_pattern`과 `similar_walker`는 서로 맞물리므로 한 트랜잭션으로 함께 바꾼다.
- 작업마다 `insight.batch_run`에 `running` → `success`/`failed`와 `rows_in`, `rows_out`, `detail`(건수·집계만)을 남긴다.
  `load_hdfs`의 detail에는 `partitions`(날짜 폴더 수), `latest_date`, 표별 행·사용자·바뀐 날짜 수가 있다.
- **계정 삭제 반영:** `walker.is_active=false`가 되면 트리거가 원본 행을 지우고, 다음 `load_hdfs`가 원본 전체(비활성 계정 제외)로
  날짜 폴더와 월 폴더를 새로 만들어 바꿔 끼우므로 HDFS 사본에서도 다음 날 배치 안에 사라진다(HDFS 휴지통은 끔). `compact`는 방금 다시 쓴 폴더만 합치므로 지운 계정을 되살리지 않는다.

## 띄우기 (서버 `~/dangdang-insight`)

```sh
docker compose build insight-namenode insight-airflow-scheduler
docker compose up -d --no-deps insight-namenode insight-datanode
docker compose run --rm insight-airflow-init
docker compose up -d --no-deps insight-airflow-scheduler
```

DAG 코드(`pipeline/batch/dags`, `jobs`)는 읽기 전용으로 붙어 있어 rsync만 하면 다음 파싱(최대 1분)부터 반영된다.

## 실행

```sh
# 수동 실행(스케줄러가 돌린다). target_date를 비우면 서울 기준 어제
docker compose exec insight-airflow-scheduler airflow dags trigger insight_daily -c '{"target_date": "2026-12-20"}'
# 매월 합치기를 1일이 아니어도 돌리기
docker compose exec insight-airflow-scheduler airflow dags trigger insight_daily -c '{"target_date": "2026-12-20", "compact": true}'
# 화면 캡처: ssh -L 18093:127.0.0.1:18093 dangdang-oci 후 http://localhost:18093
docker compose --profile ui up -d --no-deps insight-airflow-webserver
docker compose --profile ui rm -sf insight-airflow-webserver   # 캡처가 끝나면 내린다
```

## 확인

```sh
docker compose ps insight-namenode insight-datanode insight-airflow-scheduler   # (healthy)
docker compose exec insight-namenode hdfs dfs -ls /dangdang/step_daily | tail -3
docker compose exec insight-db psql -U insight_admin -d insight -c \
  "select task_id, status, rows_in, rows_out, finished_at from insight.batch_run order by run_id desc limit 5"
docker stats --no-stream $(docker ps --format '{{.Names}}' | grep insight-)
```

시험:

```sh
# 순수 함수(맥, pyspark 없이)
uv run --python 3.12 --with pytest python -m pytest -q pipeline/batch/tests
# Spark·HDFS 포함 전체(배치 이미지 안, 임시 폴더 사용)
docker compose run --rm --no-deps insight-airflow-scheduler python -m pytest -q -p no:cacheprovider /opt/insight/tests
# 합성 데이터 끝까지: 연습용 DB(이름이 _scratch로 끝나야 함)와 HDFS /scratch에서만 돈다
docker compose run --rm --no-deps -e INSIGHT_SCRATCH_DB=insight_batch_scratch insight-airflow-scheduler \
  python /opt/insight/tools/seed_scratch.py
docker compose run --rm --no-deps -e INSIGHT_SCRATCH_DB=insight_batch_scratch \
  -e INSIGHT_HDFS_BASE=hdfs://insight-namenode:8020/scratch insight-airflow-scheduler \
  python /opt/insight/tools/run_pipeline.py --target 2026-12-20
```
