from datetime import date, datetime, timezone

import pytest

from jobs import dates
from jobs.dates import SEOUL


def test_day_part_boundaries():
    expected = {0: "새벽", 5: "새벽", 6: "아침", 10: "아침", 11: "낮", 16: "낮", 17: "저녁", 20: "저녁", 21: "밤", 23: "밤"}
    for hour, part in expected.items():
        assert dates.day_part(hour) == part
    with pytest.raises(ValueError):
        dates.day_part(24)


def test_week_start_is_monday():
    assert dates.week_start(date(2026, 12, 20)) == date(2026, 12, 14)   # 일요일 → 그 주 월요일
    assert dates.week_start(date(2026, 12, 14)) == date(2026, 12, 14)
    assert dates.iso_weekday(date(2026, 12, 20)) == 7
    assert dates.is_weekend(date(2026, 12, 19)) and not dates.is_weekend(date(2026, 12, 18))


def test_windows():
    assert dates.metric_window(date(2026, 12, 20)) == (date(2026, 11, 23), date(2026, 12, 20))
    assert dates.prev_window(date(2026, 12, 20)) == (date(2026, 10, 26), date(2026, 11, 22))
    first, last = dates.trend_range(date(2026, 12, 20))
    assert last == date(2026, 12, 14) and (last - first).days == 25 * 7 and first.weekday() == 0


def test_target_scheduled_uses_interval_end():
    # 12/21 03:30 서울 정기 실행: logical_date는 12/20 03:30, data_interval_end는 12/21 03:30
    end = datetime(2026, 12, 21, 3, 30, tzinfo=SEOUL)
    start = datetime(2026, 12, 20, 3, 30, tzinfo=SEOUL)
    got = dates.resolve_target_date(run_type="scheduled", logical_date=start, data_interval_end=end,
                                    now=datetime(2026, 12, 21, 3, 31, tzinfo=SEOUL))
    assert got == date(2026, 12, 20)


def test_target_manual_and_dags_test_use_logical_date():
    # dags test insight_daily 2026-12-21 → 12/20 (UTC로 들어와도 서울로 바꿔 계산)
    logical = datetime(2026, 12, 20, 15, 0, tzinfo=timezone.utc)   # = 12/21 00:00 서울
    got = dates.resolve_target_date(run_type="manual", logical_date=logical, data_interval_end=None,
                                    now=datetime(2026, 12, 21, 12, 0, tzinfo=SEOUL))
    assert got == date(2026, 12, 20)


def test_target_from_conf_wins_and_future_rejected():
    now = datetime(2026, 12, 21, 12, 0, tzinfo=SEOUL)
    logical = datetime(2026, 12, 21, 11, 0, tzinfo=SEOUL)
    got = dates.resolve_target_date(run_type="manual", logical_date=logical, data_interval_end=None,
                                    conf={"target_date": "2026-12-01"}, params={"target_date": None}, now=now)
    assert got == date(2026, 12, 1)
    got = dates.resolve_target_date(run_type="manual", logical_date=logical, data_interval_end=None,
                                    params={"date": "2026-11-30"}, now=now)
    assert got == date(2026, 11, 30)
    with pytest.raises(ValueError):
        dates.resolve_target_date(run_type="manual", logical_date=logical, data_interval_end=None,
                                  conf={"target_date": "2026-12-25"}, now=now)
    with pytest.raises(ValueError):
        dates.parse_date("20261220")


def test_compact_rules():
    assert dates.should_compact(date(2026, 11, 30), {})          # 12/1 실행
    assert not dates.should_compact(date(2026, 12, 20), {})
    assert dates.should_compact(date(2026, 12, 20), {"compact": "true"})
    parts = ["2026-10-30", "2026-11-01", "2026-11-30", "2026-12-01"]
    assert dates.months_to_compact(parts, date(2026, 12, 1)) == ["2026-10", "2026-11"]
    assert dates.months_to_compact(parts, date(2026, 11, 15)) == ["2026-10"]
