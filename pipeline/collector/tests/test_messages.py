import json
from datetime import date, datetime, time, timedelta, timezone

import pytest

from insight_collector.messages import (
    daily_message, encode, interval_message, iso_utc_ms, topic_names, walker_message,
)

SEOUL = timezone(timedelta(hours=9))
KEY = "a" * 64


def test_iso_utc_ms_converts_to_utc_and_truncates_to_millis():
    seoul = datetime(2026, 12, 21, 20, 0, 0, 123987, tzinfo=SEOUL)
    assert iso_utc_ms(seoul) == "2026-12-21T11:00:00.123Z"
    assert iso_utc_ms(datetime(2026, 1, 2, 3, 4, 5, tzinfo=timezone.utc)) == "2026-01-02T03:04:05.000Z"


def test_iso_utc_ms_rejects_naive():
    with pytest.raises(ValueError):
        iso_utc_ms(datetime(2026, 1, 1))


def test_daily_message_shape():
    updated = datetime(2026, 12, 21, 0, 30, tzinfo=SEOUL)   # 서울 0시 30분 = 전날 UTC
    sent = datetime(2026, 12, 21, 1, 0, tzinfo=timezone.utc)
    msg = daily_message(KEY, date(2026, 12, 20), 12345, "ok", updated, sent)
    assert msg == {
        "user_key": KEY,
        "stat_date": "2026-12-20",
        "steps": 12345,
        "quality_flag": "ok",
        "source_updated_at": "2026-12-20T15:30:00.000Z",
        "sent_at": "2026-12-21T01:00:00.000Z",
    }


def test_interval_message_shape():
    updated = datetime(2026, 12, 21, 1, 0, tzinfo=timezone.utc)
    msg = interval_message(KEY, date(2026, 12, 20), time(19, 15), 830, "suspect_spike", updated, updated)
    assert msg["bucket_start"] == "19:15:00"
    assert msg["stat_date"] == "2026-12-20"
    assert set(msg) == {"user_key", "stat_date", "bucket_start", "steps", "quality_flag", "source_updated_at", "sent_at"}


def test_walker_message_shape():
    now = datetime(2026, 12, 21, 1, 0, tzinfo=timezone.utc)
    msg = walker_message(KEY, False, now, now)
    assert msg == {"user_key": KEY, "is_active": False,
                   "source_updated_at": "2026-12-21T01:00:00.000Z", "sent_at": "2026-12-21T01:00:00.000Z"}


def test_encode_is_compact_utf8_json():
    raw = encode({"a": "주말", "b": 1})
    assert raw == '{"a":"주말","b":1}'.encode("utf-8")
    assert json.loads(raw) == {"a": "주말", "b": 1}


def test_topic_names():
    assert topic_names("insight") == {
        "walker": "insight.walker",
        "step_daily": "insight.step.daily",
        "step_interval": "insight.step.interval",
    }
    assert topic_names("insight.test")["step_daily"] == "insight.test.step.daily"
