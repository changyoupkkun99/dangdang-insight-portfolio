-- 파이프라인은 insight 스키마를 쓰고, 웹은 읽기만 한다. 웹 자기 표는 public 스키마에 Django 마이그레이션으로 만든다.
GRANT USAGE ON SCHEMA insight TO insight_pipeline, insight_web;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA insight TO insight_pipeline;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA insight TO insight_pipeline;
GRANT SELECT ON ALL TABLES IN SCHEMA insight TO insight_web;
ALTER DEFAULT PRIVILEGES IN SCHEMA insight GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO insight_pipeline;
ALTER DEFAULT PRIVILEGES IN SCHEMA insight GRANT SELECT ON TABLES TO insight_web;
GRANT CREATE ON SCHEMA public TO insight_web;
