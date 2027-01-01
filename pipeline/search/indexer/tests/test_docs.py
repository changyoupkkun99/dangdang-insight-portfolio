from datetime import date, datetime, timezone

import pytest

from insight_indexer.docs import DailyRow, build_doc, build_text, day_part, doc_id, hour_phrase, peak_hour

KEY = "b" * 64


def test_contract_example_text():
    text = build_text(date(2026, 12, 20), 6, True, 12345, "아주 활발", 19)
    assert text == "2026년 12월 20일 토요일 주말, 12,345걸음, 아주 활발한 날, 저녁 7시에 가장 많이 걸음"


def test_text_without_interval_data_omits_peak():
    assert build_text(date(2026, 12, 21), 1, False, 0, "쉬는 날", None) == "2026년 12월 21일 월요일 평일, 0걸음, 쉬는 날"


@pytest.mark.parametrize("hour,part", [(0, "새벽"), (5, "새벽"), (6, "아침"), (10, "아침"), (11, "낮"), (16, "낮"),
                                       (17, "저녁"), (20, "저녁"), (21, "밤"), (23, "밤")])
def test_day_part_boundaries(hour, part):
    assert day_part(hour) == part


def test_hour_phrase_twelve_hour_clock():
    assert hour_phrase(0) == "새벽 12시"
    assert hour_phrase(12) == "낮 12시"
    assert hour_phrase(13) == "낮 1시"
    assert hour_phrase(21) == "밤 9시"


def test_peak_hour_ties_pick_earliest_and_zero_is_none():
    assert peak_hour({7: 500, 19: 900, 20: 900}) == 19
    assert peak_hour({3: 0, 4: 0}) is None
    assert peak_hour({}) is None


def test_build_doc_fields():
    row = DailyRow(KEY, date(2026, 12, 20), 12345, 6, True, "아주 활발", "토요일,주말,아주 활발")
    doc = build_doc(row, {19: 4000, 8: 1200}, datetime(2026, 12, 21, tzinfo=timezone.utc))
    assert doc["user_key"] == KEY
    assert doc["stat_date"] == "2026-12-20"
    assert doc["weekday_name"] == "토요일"
    assert doc["peak_hour"] == 19 and doc["peak_day_part"] == "저녁"
    assert doc["keywords"] == ["토요일", "주말", "아주 활발"]
    assert doc["activity_level"] == "아주 활발"
    assert doc["text"].endswith("저녁 7시에 가장 많이 걸음")
    assert doc_id(KEY, date(2026, 12, 20)) == f"{KEY}:2026-12-20"
