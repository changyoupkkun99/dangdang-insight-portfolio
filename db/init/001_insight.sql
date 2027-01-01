-- 댕댕 인사이트 서비스 DB (PostgreSQL 16 + pgvector).
-- 파이프라인(수집기·Flink·Airflow·Spark)이 쓰고, Django 웹은 읽기만 한다(F1309).
-- 계정은 Firebase UID를 서버 비밀값(INSIGHT_UID_PEPPER)으로 HMAC-SHA256한 가명 키(64자 hex)로만 저장한다.
-- 원문 UID·이메일·이름은 이 DB에 없다. 처음 한 번만 실행된다(docker-entrypoint-initdb.d).

CREATE EXTENSION IF NOT EXISTS vector;
CREATE SCHEMA IF NOT EXISTS insight;

-- 바뀐 내용이 있을 때만 updated_at을 올린다(같은 값이 다시 와도 색인·배치가 다시 읽지 않게).
CREATE OR REPLACE FUNCTION insight.touch_if_changed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF (to_jsonb(NEW) - 'updated_at' - 'processed_at' - 'source_updated_at')
           IS NOT DISTINCT FROM (to_jsonb(OLD) - 'updated_at' - 'processed_at' - 'source_updated_at') THEN
            NEW.updated_at := OLD.updated_at;
            RETURN NEW;
        END IF;
    END IF;
    NEW.updated_at := now();
    RETURN NEW;
END $$;

-- ── 서비스 원본 (F1302) : Flink가 들어오는 대로 upsert ──────────────────────
-- 산책러(계정). is_active=false가 되면 그 계정의 모든 행을 지운다(계정 삭제 반영).
CREATE TABLE IF NOT EXISTS insight.walker (
    user_key        CHAR(64)    PRIMARY KEY CHECK (user_key ~ '^[0-9a-f]{64}$'),
    is_active       BOOLEAN     NOT NULL DEFAULT TRUE,
    first_seen_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    processed_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 하루 걸음. 원천: 운영 core.step_daily. activity_level은 Flink 분류(Tudor-Locke 기준).
CREATE TABLE IF NOT EXISTS insight.step_daily (
    user_key            CHAR(64)    NOT NULL,
    stat_date           DATE        NOT NULL,
    steps               INTEGER     NOT NULL CHECK (steps >= 0),
    quality_flag        TEXT        NOT NULL,
    weekday             SMALLINT    NOT NULL CHECK (weekday BETWEEN 1 AND 7),   -- 1=월 … 7=일
    is_weekend          BOOLEAN     NOT NULL,
    activity_level      TEXT        NOT NULL,   -- 쉬는 날·가벼운 날·보통·활발·아주 활발
    keywords            TEXT        NOT NULL DEFAULT '',   -- 쉼표 구분(요일·주말/평일·활동 수준)
    source_updated_at   TIMESTAMPTZ NOT NULL,
    processed_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_key, stat_date)
);
CREATE INDEX IF NOT EXISTS idx_step_daily_date ON insight.step_daily (stat_date);
CREATE INDEX IF NOT EXISTS idx_step_daily_updated ON insight.step_daily (updated_at);

-- 15분 걸음. 원천: 운영 core.step_interval. day_part는 Flink 분류.
CREATE TABLE IF NOT EXISTS insight.step_interval (
    user_key            CHAR(64)    NOT NULL,
    stat_date           DATE        NOT NULL,
    bucket_start        TIME        NOT NULL,
    steps               INTEGER     NOT NULL CHECK (steps >= 0),
    quality_flag        TEXT        NOT NULL,
    hour                SMALLINT    NOT NULL CHECK (hour BETWEEN 0 AND 23),
    day_part            TEXT        NOT NULL,   -- 새벽·아침·낮·저녁·밤
    is_weekend          BOOLEAN     NOT NULL,
    source_updated_at   TIMESTAMPTZ NOT NULL,
    processed_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_key, stat_date, bucket_start)
);
CREATE INDEX IF NOT EXISTS idx_step_interval_date ON insight.step_interval (stat_date);
CREATE INDEX IF NOT EXISTS idx_step_interval_updated ON insight.step_interval (updated_at);

DROP TRIGGER IF EXISTS trg_walker_touch ON insight.walker;
CREATE TRIGGER trg_walker_touch BEFORE INSERT OR UPDATE ON insight.walker
    FOR EACH ROW EXECUTE FUNCTION insight.touch_if_changed();
DROP TRIGGER IF EXISTS trg_step_daily_touch ON insight.step_daily;
CREATE TRIGGER trg_step_daily_touch BEFORE INSERT OR UPDATE ON insight.step_daily
    FOR EACH ROW EXECUTE FUNCTION insight.touch_if_changed();
DROP TRIGGER IF EXISTS trg_step_interval_touch ON insight.step_interval;
CREATE TRIGGER trg_step_interval_touch BEFORE INSERT OR UPDATE ON insight.step_interval
    FOR EACH ROW EXECUTE FUNCTION insight.touch_if_changed();

-- ── 배치 결과물 (F1304·F1307·F1312) : Airflow + Spark가 HDFS를 읽어 만든다 ─────────
-- 사용자별 최근 28일 지표. snapshot_date(서울 날짜)마다 한 벌, 같은 날짜를 다시 돌리면 덮어쓴다.
CREATE TABLE IF NOT EXISTS insight.user_metric (
    snapshot_date   DATE        NOT NULL,
    user_key        CHAR(64)    NOT NULL,
    window_start    DATE        NOT NULL,
    window_end      DATE        NOT NULL,
    active_days     SMALLINT    NOT NULL,           -- 걸음이 0보다 큰 날
    total_steps     BIGINT      NOT NULL,
    avg_steps       INTEGER     NOT NULL,           -- 걸은 날 평균
    weekday_avg     INTEGER,                        -- 평일(월~금) 걸은 날 평균, 없으면 NULL
    weekend_avg     INTEGER,                        -- 주말(토·일) 걸은 날 평균
    peak_hour       SMALLINT,                       -- 28일 동안 가장 많이 걸은 시(0~23)
    peak_day_part   TEXT,
    best_date       DATE,
    best_steps      INTEGER,
    prev_avg_steps  INTEGER,                        -- 그 전 28일 걸은 날 평균
    peer_eligible   BOOLEAN     NOT NULL,           -- 또래 비교 대상(28일 중 7일 이상 걸음)
    percentile      NUMERIC(5,1),                   -- 또래 중 나보다 적게 걷는 사람 비율(0~100), 대상이 아니면 NULL
    computed_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (snapshot_date, user_key)
);

-- 또래(앱 사용자 전체) 분포. 대상자 10명 미만이면 행을 만들지 않는다.
CREATE TABLE IF NOT EXISTS insight.peer_distribution (
    snapshot_date   DATE        PRIMARY KEY,
    peers           INTEGER     NOT NULL CHECK (peers >= 10),
    avg_steps       INTEGER     NOT NULL,
    p10 INTEGER NOT NULL, p25 INTEGER NOT NULL, p50 INTEGER NOT NULL, p75 INTEGER NOT NULL, p90 INTEGER NOT NULL,
    weekday_avg     INTEGER,
    weekend_avg     INTEGER,
    peak_hour       SMALLINT,
    computed_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 주 단위 추이(월요일 시작). 사용자별과 전체(대상자 평균).
CREATE TABLE IF NOT EXISTS insight.weekly_trend (
    user_key        CHAR(64)    NOT NULL,
    week_start      DATE        NOT NULL,
    total_steps     BIGINT      NOT NULL,
    active_days     SMALLINT    NOT NULL,
    avg_steps       INTEGER     NOT NULL,
    computed_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_key, week_start)
);
CREATE TABLE IF NOT EXISTS insight.weekly_overall (
    week_start      DATE        PRIMARY KEY,
    walkers         INTEGER     NOT NULL,
    avg_steps       INTEGER     NOT NULL,           -- 그 주에 걸은 사람들의 걸은 날 평균
    computed_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── 추천 (F1305) : 걷기 패턴 임베딩과 비슷한 산책러 ────────────────────────────
-- 31차원 = 시간대별 걸음 비율 24 + 요일별 걸음 비율 7 (각각 합 1로 정규화한 뒤 이어 붙여 L2 정규화).
CREATE TABLE IF NOT EXISTS insight.walk_pattern (
    user_key        CHAR(64)    PRIMARY KEY,
    embedding       vector(31)  NOT NULL,
    avg_steps       INTEGER     NOT NULL,
    peak_day_part   TEXT,
    weekend_share   NUMERIC(4,3),                   -- 주말 걸음 비율
    computed_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS insight.similar_walker (
    user_key        CHAR(64)    NOT NULL,
    rank            SMALLINT    NOT NULL CHECK (rank BETWEEN 1 AND 10),
    similar_key     CHAR(64)    NOT NULL CHECK (similar_key <> user_key),
    score           DOUBLE PRECISION NOT NULL,      -- 코사인 유사도
    reasons         JSONB       NOT NULL DEFAULT '[]'::jsonb,
    similar_avg_steps INTEGER   NOT NULL,
    similar_peak_day_part TEXT,
    computed_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_key, rank)
);

-- 걸음 소울메이트에 보일 닉네임: 앱 랭킹에 참여 중인 사람만(운영 core.public_nickname, 매시 갱신)을 수집기가 그대로 맞춘다.
-- 닉네임은 이 표에만 둔다(Kafka·HDFS·검색 색인에 넣지 않는다). 서로 차단한 짝은 두 방향 모두 walker_name_block에 있다.
CREATE TABLE IF NOT EXISTS insight.walker_name (
    user_key        CHAR(64)    PRIMARY KEY,
    nickname        TEXT        NOT NULL CHECK (char_length(nickname) BETWEEN 1 AND 12),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS insight.walker_name_block (
    user_key        CHAR(64)    NOT NULL,           -- 이 사람 화면에
    other_key       CHAR(64)    NOT NULL,           -- 이 사람 닉네임을 보이지 않는다
    PRIMARY KEY (user_key, other_key)
);

-- ── 파이프라인 기록 (F1311 단계별 건수·최신 시각) ─────────────────────────────
CREATE TABLE IF NOT EXISTS insight.collect_checkpoint (
    source          TEXT        PRIMARY KEY,        -- step_daily | step_interval | walker
    last_updated_at TIMESTAMPTZ,                    -- 원천 updated_at 기준 어디까지 보냈나
    last_run_at     TIMESTAMPTZ,
    last_sent       INTEGER     NOT NULL DEFAULT 0,
    total_sent      BIGINT      NOT NULL DEFAULT 0,
    last_error      TEXT
);
CREATE TABLE IF NOT EXISTS insight.index_checkpoint (
    index_name      TEXT        PRIMARY KEY,
    last_updated_at TIMESTAMPTZ,
    last_run_at     TIMESTAMPTZ,
    last_indexed    INTEGER     NOT NULL DEFAULT 0,
    last_deleted    INTEGER     NOT NULL DEFAULT 0,
    last_error      TEXT
);
CREATE TABLE IF NOT EXISTS insight.batch_run (
    run_id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    dag_id          TEXT        NOT NULL,
    task_id         TEXT        NOT NULL,
    target_date     DATE        NOT NULL,
    status          TEXT        NOT NULL CHECK (status IN ('running', 'success', 'failed')),
    rows_in         BIGINT,
    rows_out        BIGINT,
    detail          JSONB       NOT NULL DEFAULT '{}'::jsonb,
    started_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at     TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_batch_run_task ON insight.batch_run (task_id, started_at DESC);

-- 계정 삭제: walker 행이 지워지거나 비활성이 되면 그 계정의 모든 사본을 지운다.
CREATE OR REPLACE FUNCTION insight.purge_walker() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE k CHAR(64);
BEGIN
    IF TG_OP = 'DELETE' THEN k := OLD.user_key;
    ELSIF NEW.is_active THEN RETURN NEW;
    ELSE k := NEW.user_key;
    END IF;
    DELETE FROM insight.step_daily WHERE user_key = k;
    DELETE FROM insight.step_interval WHERE user_key = k;
    DELETE FROM insight.user_metric WHERE user_key = k;
    DELETE FROM insight.weekly_trend WHERE user_key = k;
    DELETE FROM insight.walk_pattern WHERE user_key = k;
    DELETE FROM insight.similar_walker WHERE user_key = k OR similar_key = k;
    DELETE FROM insight.walker_name WHERE user_key = k;
    DELETE FROM insight.walker_name_block WHERE user_key = k OR other_key = k;
    -- 웹이 만든 AI 요약 보관 표(Django 마이그레이션이 만들고 insight_pipeline에 DELETE를 준다)
    IF to_regclass('public.insight_ai_summary') IS NOT NULL THEN
        EXECUTE 'DELETE FROM public.insight_ai_summary WHERE user_key = $1' USING k;
    END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_walker_purge ON insight.walker;
CREATE TRIGGER trg_walker_purge AFTER UPDATE OF is_active OR DELETE ON insight.walker
    FOR EACH ROW EXECUTE FUNCTION insight.purge_walker();

-- 웹(Django)은 자기 표(public 스키마, 마이그레이션)를 따로 갖고, 이 스키마는 읽기만 한다.
