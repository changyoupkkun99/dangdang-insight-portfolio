"""환경 설정. 비밀값(DSN 비밀번호)은 환경변수에서만 읽고 로그에 남기지 않는다."""
from __future__ import annotations

import os
from urllib.parse import unquote, urlsplit, urlunsplit

DAG_ID = "insight_daily"
DEFAULT_HDFS_BASE = "hdfs://insight-namenode:8020/dangdang"
SCRATCH_SUFFIX = "_scratch"


def dsn() -> str:
    """insight DB 접속 문자열.

    INSIGHT_SCRATCH_DB가 있으면 같은 계정으로 연습용 DB(이름이 _scratch로 끝나야 함)에 붙는다.
    합성 데이터 시험에서 실제 표를 건드리지 않기 위한 장치다.
    """
    value = os.environ.get("INSIGHT_DSN")
    if not value:
        raise RuntimeError("INSIGHT_DSN 환경변수가 없다")
    scratch = os.environ.get("INSIGHT_SCRATCH_DB")
    if scratch:
        if not scratch.endswith(SCRATCH_SUFFIX):
            raise RuntimeError("INSIGHT_SCRATCH_DB는 이름이 _scratch로 끝나야 한다")
        parts = urlsplit(value)
        value = urlunsplit((parts.scheme, parts.netloc, "/" + scratch, parts.query, parts.fragment))
    return value


def database_name(value: str | None = None) -> str:
    return urlsplit(value or dsn()).path.lstrip("/")


def password(value: str | None = None) -> str | None:
    pw = urlsplit(value or dsn()).password
    return unquote(pw) if pw else None


def jdbc(value: str | None = None) -> tuple[str, dict[str, str]]:
    """postgresql://user:pw@host:port/db → (jdbc URL, 접속 속성)."""
    parts = urlsplit(value or dsn())
    host = parts.hostname or "localhost"
    port = parts.port or 5432
    url = f"jdbc:postgresql://{host}:{port}/{parts.path.lstrip('/')}"
    props = {
        "user": unquote(parts.username or ""),
        "password": unquote(parts.password or ""),
        "driver": "org.postgresql.Driver",
    }
    return url, props


def hdfs_base() -> str:
    return os.environ.get("INSIGHT_HDFS_BASE", DEFAULT_HDFS_BASE).rstrip("/")


def redact(text: str) -> str:
    """오류 메시지에 비밀번호가 섞여 들어가도 기록 전에 가린다."""
    try:
        pw = password()
    except RuntimeError:
        pw = None
    if pw:
        text = text.replace(pw, "***")
    return text
