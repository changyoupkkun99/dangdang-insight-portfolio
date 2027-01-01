"""계정 삭제 트리거(insight.purge_walker)가 insight_pipeline 권한으로 AI 요약 보관분을 지울 수 있게 한다."""
from django.db import migrations

GRANT = """
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'insight_pipeline') THEN
        GRANT SELECT, DELETE ON public.insight_ai_summary TO insight_pipeline;
    END IF;
END $$;
"""
REVOKE = """
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'insight_pipeline') THEN
        REVOKE SELECT, DELETE ON public.insight_ai_summary FROM insight_pipeline;
    END IF;
END $$;
"""


class Migration(migrations.Migration):
    dependencies = [("insight", "0001_initial")]
    operations = [migrations.RunSQL(GRANT, REVOKE)]
