-- 댕댕 인사이트 스트림 가공 (F1303 → F1302)
-- Kafka insight.* (JSON) → 가공 → insight-db 서비스 원본 표 upsert (insight.walker / step_daily / step_interval)
--
-- 이 파일은 틀이다. 제출기(bin/submit-once.sh)가 아래 이름의 변수만 envsubst로 채워 sql-client에 넘긴다
-- (주석에는 달러 기호 표기를 쓰지 않는다. 주석 안도 치환되기 때문이다).
--   JOB_NAME        작업 이름 (운영 insight-stream)
--   TOPIC_PREFIX    토픽 앞부분 (운영 insight, 시험 insight.test)
--   GROUP_ID        Kafka 소비자 그룹 (운영 insight-flink)
--   KAFKA_BOOTSTRAP, JDBC_URL, JDBC_USER, JDBC_PASSWORD
--
-- 시각 규칙: 세션 시간대를 UTC로 두고 TIMESTAMP_LTZ → TIMESTAMP(UTC 벽시계)로 바꿔 쓴다. JVM 시간대도 UTC라서
-- JDBC 드라이버가 +00 오프셋을 붙여 보내고, timestamptz 열에는 메시지와 같은 순간이 들어간다(insight-db는 Asia/Seoul).
-- updated_at은 쓰지 않는다. 표의 트리거(insight.touch_if_changed)가 내용이 바뀔 때만 올린다.
-- walker.first_seen_at도 쓰지 않는다(처음 넣을 때 기본값 now(), 이후 upsert가 건드리지 않음).

SET 'pipeline.name' = '${JOB_NAME}';
SET 'table.local-time-zone' = 'UTC';
SET 'parallelism.default' = '1';
SET 'execution.checkpointing.interval' = '30s';
SET 'execution.checkpointing.mode' = 'EXACTLY_ONCE';
-- 입력이 추가 전용이라 upsert 물질화(상태 저장)가 필요 없다.
SET 'table.exec.sink.upsert-materialize' = 'NONE';
-- NOT NULL 열에 NULL이 오면 작업을 멈추지 않고 그 행만 버린다(아래 WHERE에서도 거른다).
SET 'table.exec.sink.not-null-enforcer' = 'DROP';

-- ── Kafka 원천 ─────────────────────────────────────────────────────────────
-- 커밋된 오프셋부터, 없으면 처음부터 읽는다. 오프셋은 체크포인트가 끝날 때 Kafka에 커밋된다.
CREATE TABLE kafka_walker (
    user_key          STRING,
    is_active         BOOLEAN,
    source_updated_at TIMESTAMP_LTZ(3),
    sent_at           TIMESTAMP_LTZ(3)
) WITH (
    'connector' = 'kafka',
    'topic' = '${TOPIC_PREFIX}.walker',
    'properties.bootstrap.servers' = '${KAFKA_BOOTSTRAP}',
    'properties.group.id' = '${GROUP_ID}',
    'properties.auto.offset.reset' = 'earliest',
    'properties.client.id.prefix' = '${GROUP_ID}-walker',
    'scan.startup.mode' = 'group-offsets',
    'format' = 'json',
    'json.timestamp-format.standard' = 'ISO-8601',
    'json.fail-on-missing-field' = 'false',
    'json.ignore-parse-errors' = 'true'
);

CREATE TABLE kafka_step_daily (
    user_key          STRING,
    stat_date         DATE,
    steps             INT,
    quality_flag      STRING,
    source_updated_at TIMESTAMP_LTZ(3),
    sent_at           TIMESTAMP_LTZ(3)
) WITH (
    'connector' = 'kafka',
    'topic' = '${TOPIC_PREFIX}.step.daily',
    'properties.bootstrap.servers' = '${KAFKA_BOOTSTRAP}',
    'properties.group.id' = '${GROUP_ID}',
    'properties.auto.offset.reset' = 'earliest',
    'properties.client.id.prefix' = '${GROUP_ID}-daily',
    'scan.startup.mode' = 'group-offsets',
    'format' = 'json',
    'json.timestamp-format.standard' = 'ISO-8601',
    'json.fail-on-missing-field' = 'false',
    'json.ignore-parse-errors' = 'true'
);

CREATE TABLE kafka_step_interval (
    user_key          STRING,
    stat_date         DATE,
    bucket_start      TIME(0),
    steps             INT,
    quality_flag      STRING,
    source_updated_at TIMESTAMP_LTZ(3),
    sent_at           TIMESTAMP_LTZ(3)
) WITH (
    'connector' = 'kafka',
    'topic' = '${TOPIC_PREFIX}.step.interval',
    'properties.bootstrap.servers' = '${KAFKA_BOOTSTRAP}',
    'properties.group.id' = '${GROUP_ID}',
    'properties.auto.offset.reset' = 'earliest',
    'properties.client.id.prefix' = '${GROUP_ID}-interval',
    'scan.startup.mode' = 'group-offsets',
    'format' = 'json',
    'json.timestamp-format.standard' = 'ISO-8601',
    'json.fail-on-missing-field' = 'false',
    'json.ignore-parse-errors' = 'true'
);

-- ── JDBC 결과 표 (기본 키가 있으면 INSERT … ON CONFLICT DO UPDATE upsert) ──────────────
CREATE TABLE pg_walker (
    user_key     STRING,
    is_active    BOOLEAN,
    processed_at TIMESTAMP(3),
    PRIMARY KEY (user_key) NOT ENFORCED
) WITH (
    'connector' = 'jdbc',
    'url' = '${JDBC_URL}',
    'table-name' = 'insight.walker',
    'username' = '${JDBC_USER}',
    'password' = '${JDBC_PASSWORD}',
    'sink.buffer-flush.max-rows' = '500',
    'sink.buffer-flush.interval' = '2s',
    'sink.max-retries' = '3'
);

CREATE TABLE pg_step_daily (
    user_key          STRING,
    stat_date         DATE,
    steps             INT,
    quality_flag      STRING,
    weekday           SMALLINT,
    is_weekend        BOOLEAN,
    activity_level    STRING,
    keywords          STRING,
    source_updated_at TIMESTAMP(3),
    processed_at      TIMESTAMP(3),
    PRIMARY KEY (user_key, stat_date) NOT ENFORCED
) WITH (
    'connector' = 'jdbc',
    'url' = '${JDBC_URL}',
    'table-name' = 'insight.step_daily',
    'username' = '${JDBC_USER}',
    'password' = '${JDBC_PASSWORD}',
    'sink.buffer-flush.max-rows' = '1000',
    'sink.buffer-flush.interval' = '2s',
    'sink.max-retries' = '3'
);

CREATE TABLE pg_step_interval (
    user_key          STRING,
    stat_date         DATE,
    bucket_start      TIME(0),
    steps             INT,
    quality_flag      STRING,
    `hour`            SMALLINT,
    day_part          STRING,
    is_weekend        BOOLEAN,
    source_updated_at TIMESTAMP(3),
    processed_at      TIMESTAMP(3),
    PRIMARY KEY (user_key, stat_date, bucket_start) NOT ENFORCED
) WITH (
    'connector' = 'jdbc',
    'url' = '${JDBC_URL}',
    'table-name' = 'insight.step_interval',
    'username' = '${JDBC_USER}',
    'password' = '${JDBC_PASSWORD}',
    'sink.buffer-flush.max-rows' = '2000',
    'sink.buffer-flush.interval' = '2s',
    'sink.max-retries' = '3'
);

-- ── 가공 ────────────────────────────────────────────────────────────────────
-- ISO 요일(1=월 … 7=일). Flink DAYOFWEEK는 1=일요일 … 7=토요일이라 바꿔 준다.
-- 문자열 상수는 CAST(… AS STRING)으로 감싼다(길이가 다른 상수의 CASE가 CHAR(n)이 되어 뒤에 공백이 붙지 않게).
CREATE TEMPORARY VIEW v_step_daily AS
SELECT
    user_key, stat_date, steps, quality_flag,
    COALESCE(source_updated_at, sent_at) AS source_updated_at,
    MOD(DAYOFWEEK(stat_date) + 5, 7) + 1 AS iso_wd,
    CASE
        WHEN steps <= 0     THEN CAST('쉬는 날' AS STRING)
        WHEN steps < 5000   THEN CAST('적게 걸은 날' AS STRING)
        WHEN steps < 7500   THEN CAST('가벼운 날' AS STRING)
        WHEN steps < 10000  THEN CAST('보통' AS STRING)
        WHEN steps < 12500  THEN CAST('활발' AS STRING)
        ELSE CAST('아주 활발' AS STRING)
    END AS activity_level
FROM kafka_step_daily
WHERE user_key IS NOT NULL AND REGEXP(user_key, '^[0-9a-f]{64}$')
  AND stat_date IS NOT NULL AND steps IS NOT NULL AND steps >= 0
  AND quality_flag IS NOT NULL
  AND COALESCE(source_updated_at, sent_at) IS NOT NULL;

CREATE TEMPORARY VIEW v_step_interval AS
SELECT
    user_key, stat_date, bucket_start, steps, quality_flag,
    COALESCE(source_updated_at, sent_at) AS source_updated_at,
    CAST(EXTRACT(HOUR FROM bucket_start) AS INT) AS hr,
    MOD(DAYOFWEEK(stat_date) + 5, 7) + 1 AS iso_wd
FROM kafka_step_interval
WHERE user_key IS NOT NULL AND REGEXP(user_key, '^[0-9a-f]{64}$')
  AND stat_date IS NOT NULL AND bucket_start IS NOT NULL
  AND steps IS NOT NULL AND steps >= 0
  AND quality_flag IS NOT NULL
  AND COALESCE(source_updated_at, sent_at) IS NOT NULL;

EXECUTE STATEMENT SET
BEGIN

INSERT INTO pg_walker
SELECT
    user_key,
    is_active,
    CAST(CURRENT_TIMESTAMP AS TIMESTAMP(3)) AS processed_at
FROM kafka_walker
WHERE user_key IS NOT NULL AND REGEXP(user_key, '^[0-9a-f]{64}$') AND is_active IS NOT NULL;

INSERT INTO pg_step_daily
SELECT
    user_key,
    stat_date,
    steps,
    quality_flag,
    CAST(iso_wd AS SMALLINT) AS weekday,
    iso_wd >= 6 AS is_weekend,
    activity_level,
    CONCAT_WS(',',
        CASE iso_wd
            WHEN 1 THEN CAST('월요일' AS STRING)
            WHEN 2 THEN CAST('화요일' AS STRING)
            WHEN 3 THEN CAST('수요일' AS STRING)
            WHEN 4 THEN CAST('목요일' AS STRING)
            WHEN 5 THEN CAST('금요일' AS STRING)
            WHEN 6 THEN CAST('토요일' AS STRING)
            ELSE CAST('일요일' AS STRING)
        END,
        CASE WHEN iso_wd >= 6 THEN CAST('주말' AS STRING) ELSE CAST('평일' AS STRING) END,
        activity_level
    ) AS keywords,
    CAST(source_updated_at AS TIMESTAMP(3)) AS source_updated_at,
    CAST(CURRENT_TIMESTAMP AS TIMESTAMP(3)) AS processed_at
FROM v_step_daily;

INSERT INTO pg_step_interval
SELECT
    user_key,
    stat_date,
    bucket_start,
    steps,
    quality_flag,
    CAST(hr AS SMALLINT) AS `hour`,
    CASE
        WHEN hr <= 5  THEN CAST('새벽' AS STRING)
        WHEN hr <= 10 THEN CAST('아침' AS STRING)
        WHEN hr <= 16 THEN CAST('낮' AS STRING)
        WHEN hr <= 20 THEN CAST('저녁' AS STRING)
        ELSE CAST('밤' AS STRING)
    END AS day_part,
    iso_wd >= 6 AS is_weekend,
    CAST(source_updated_at AS TIMESTAMP(3)) AS source_updated_at,
    CAST(CURRENT_TIMESTAMP AS TIMESTAMP(3)) AS processed_at
FROM v_step_interval;

END;
