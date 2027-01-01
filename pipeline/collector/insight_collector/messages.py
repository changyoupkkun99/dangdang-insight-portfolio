"""Kafka 메시지 모양(규약 §2). 표준 라이브러리만 쓴다.

- 날짜는 YYYY-MM-DD(서울 날짜, 원천 그대로), bucket_start는 HH:MM:SS(서울 시각, 원천 그대로).
- 시각(source_updated_at, sent_at)은 UTC ISO-8601 밀리초 + Z (예: 2026-12-21T11:00:00.000Z).
"""

from __future__ import annotations

import json
from datetime import date, datetime, time, timezone


def iso_utc_ms(value: datetime) -> str:
    """시간대가 있는 시각을 UTC 밀리초 문자열로 바꾼다(밀리초 아래는 버린다)."""
    if value.tzinfo is None or value.utcoffset() is None:
        raise ValueError("시간대가 없는 시각은 보낼 수 없습니다")
    utc = value.astimezone(timezone.utc)
    return utc.strftime("%Y-%m-%dT%H:%M:%S.") + f"{utc.microsecond // 1000:03d}Z"


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def walker_message(user_key: str, is_active: bool, observed_at: datetime, sent_at: datetime) -> dict:
    # 원천 app_user에는 수정 시각 열 권한이 없어서, 수집기가 바뀐 것을 알아챈 시각을 source_updated_at으로 쓴다.
    return {
        "user_key": user_key,
        "is_active": bool(is_active),
        "source_updated_at": iso_utc_ms(observed_at),
        "sent_at": iso_utc_ms(sent_at),
    }


def daily_message(
    user_key: str,
    stat_date: date,
    steps: int,
    quality_flag: str,
    source_updated_at: datetime,
    sent_at: datetime,
) -> dict:
    return {
        "user_key": user_key,
        "stat_date": stat_date.isoformat(),
        "steps": int(steps),
        "quality_flag": quality_flag,
        "source_updated_at": iso_utc_ms(source_updated_at),
        "sent_at": iso_utc_ms(sent_at),
    }


def interval_message(
    user_key: str,
    stat_date: date,
    bucket_start: time,
    steps: int,
    quality_flag: str,
    source_updated_at: datetime,
    sent_at: datetime,
) -> dict:
    return {
        "user_key": user_key,
        "stat_date": stat_date.isoformat(),
        "bucket_start": bucket_start.strftime("%H:%M:%S"),
        "steps": int(steps),
        "quality_flag": quality_flag,
        "source_updated_at": iso_utc_ms(source_updated_at),
        "sent_at": iso_utc_ms(sent_at),
    }


def encode(message: dict) -> bytes:
    return json.dumps(message, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def topic_names(prefix: str) -> dict[str, str]:
    """수집 원천 이름 → 토픽 이름. 시험 때는 prefix를 insight.test로 바꾼다."""
    return {
        "walker": f"{prefix}.walker",
        "step_daily": f"{prefix}.step.daily",
        "step_interval": f"{prefix}.step.interval",
    }
