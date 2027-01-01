"""시험 DB에 파이프라인 표(db/init/001·002)를 먼저 깐다.

파이프라인 표는 Django가 만들지 않으므로(managed=False) 시험 DB를 만든 뒤 같은 SQL을 실행한다.
시험은 PostgreSQL + pgvector가 필요하다(관리자 계정의 DATABASE_URL, 예: Docker pgvector/pgvector:pg16).
"""
from pathlib import Path

from django.db import connections
from django.test.runner import DiscoverRunner

INIT = Path(__file__).resolve().parents[3] / "db" / "init"


class InsightTestRunner(DiscoverRunner):
    def setup_databases(self, **kwargs):
        config = super().setup_databases(**kwargs)
        with connections["default"].cursor() as cur:
            for name in ("001_insight.sql", "002_grants.sql"):
                cur.execute((INIT / name).read_text(encoding="utf-8"))
        return config
