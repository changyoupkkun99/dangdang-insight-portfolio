from datetime import date
from decimal import Decimal

from jobs import metrics
from jobs.metrics import build_user_metrics, build_weekly

TARGET = date(2026, 12, 20)


def stat(key, active_days, total, **kw):
    row = {
        "user_key": key, "active_days": active_days, "total_steps": total,
        "weekday_days": kw.get("weekday_days", active_days), "weekday_sum": kw.get("weekday_sum", total),
        "weekend_days": kw.get("weekend_days", 0), "weekend_sum": kw.get("weekend_sum", 0),
        "best_date": kw.get("best_date", date(2026, 12, 19)), "best_steps": kw.get("best_steps", 1000),
        "prev_active_days": kw.get("prev_active_days"), "prev_sum": kw.get("prev_sum"),
    }
    return row


def test_rounding_and_averages():
    assert metrics.round_half_up(2.5) == 3 and metrics.round_half_up(3.5) == 4
    assert metrics.active_avg(10, 4) == 3   # 2.5 → 3 (은행가 반올림 아님)
    assert metrics.active_avg(10, 0) is None
    assert metrics.mean_int([1, 2, None]) == 2


def test_percentile_below_range():
    values = [100, 200, 300, 400]
    assert metrics.percentile_below(100, values) == Decimal("0.0")
    assert metrics.percentile_below(400, values) == Decimal("100.0")
    assert metrics.percentile_below(200, values) == Decimal("33.3")
    assert metrics.percentile_below(200, [200, 200, 100]) == Decimal("50.0")   # 같은 값은 '적다'에 넣지 않는다
    assert metrics.percentile_below(5, [5]) is None


def test_quantile_matches_numpy_linear():
    vals = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
    assert metrics.quantile(vals, 0.5) == 5.5
    assert abs(metrics.quantile(vals, 0.1) - 1.9) < 1e-9
    assert abs(metrics.quantile(vals, 0.9) - 9.1) < 1e-9


def test_peak_hour_and_day_part():
    totals = {7: 100, 8: 100, 18: 150, 19: 40}
    assert metrics.peak_hour_of(totals) == 18
    assert metrics.peak_day_part_of(totals) == "아침"   # 가장 많은 시(18시)와 가장 많은 시간대(아침 200 > 저녁 190)는 다를 수 있다
    totals = {7: 100, 8: 100, 18: 150, 19: 80}
    assert metrics.peak_day_part_of(totals) == "저녁"
    assert metrics.peak_hour_of({3: 5, 4: 5}) == 3       # 동률이면 이른 시
    assert metrics.peak_hour_of({}) is None and metrics.peak_day_part_of({5: 0}) is None


def test_build_user_metrics_with_enough_peers():
    stats = [stat(f"u{i:02d}", 10, 10 * 1000 * (i + 1)) for i in range(12)]     # 평균 1000·2000·…·12000
    stats.append(stat("few", 3, 9000, weekday_days=2, weekday_sum=4000, weekend_days=1, weekend_sum=5000,
                      prev_active_days=4, prev_sum=10002))
    stats.append(stat("zero", 0, 0, best_steps=None))
    hours = [{"user_key": "u00", "hour": 18, "steps": 500}, {"user_key": "u00", "hour": 7, "steps": 300},
             {"user_key": "few", "hour": 22, "steps": 50}]
    result = build_user_metrics(TARGET, stats, hours)
    by_key = {m["user_key"]: m for m in result.metrics}

    assert "zero" not in by_key                       # 걸은 날이 없으면 행이 없다
    assert len(result.metrics) == 13
    few = by_key["few"]
    assert few["peer_eligible"] is False and few["percentile"] is None
    assert few["avg_steps"] == 3000 and few["weekday_avg"] == 2000 and few["weekend_avg"] == 5000
    assert few["prev_avg_steps"] == 2501 and few["peak_hour"] == 22 and few["peak_day_part"] == "밤"
    assert few["window_start"] == date(2026, 11, 23) and few["window_end"] == TARGET

    assert by_key["u00"]["percentile"] == Decimal("0.0")
    assert by_key["u11"]["percentile"] == Decimal("100.0")
    assert by_key["u00"]["peak_day_part"] == "저녁" and by_key["u00"]["peak_hour"] == 18
    assert by_key["u05"]["weekend_avg"] is None and by_key["u05"]["prev_avg_steps"] is None

    peer = result.peer
    assert peer["peers"] == 12 and peer["avg_steps"] == 6500
    assert peer["p50"] == 6500 and peer["p10"] == 2100 and peer["p90"] == 10900
    assert peer["peak_hour"] == 18 and peer["weekend_avg"] is None
    assert result.summary["percentile_min"] == 0.0 and result.summary["percentile_max"] == 100.0
    assert set(metrics.USER_METRIC_COLUMNS) <= set(result.metrics[0])
    assert set(metrics.PEER_COLUMNS) <= set(peer)


def test_no_peer_distribution_below_ten():
    stats = [stat(f"u{i}", 7, 7000 + i) for i in range(9)]
    result = build_user_metrics(TARGET, stats, [])
    assert result.peer is None
    assert all(m["peer_eligible"] and m["percentile"] is None for m in result.metrics)
    assert result.summary["peers"] == 9 and result.summary["peer_distribution"] is False


def test_build_weekly():
    rows = [
        {"user_key": "a", "week_start": date(2026, 12, 7), "total_steps": 21000, "active_days": 3},
        {"user_key": "b", "week_start": date(2026, 12, 7), "total_steps": 4000, "active_days": 1},
        {"user_key": "b", "week_start": date(2026, 12, 14), "total_steps": 0, "active_days": 0},
    ]
    trend, overall = build_weekly(rows)
    assert [(t["user_key"], t["avg_steps"]) for t in trend] == [("a", 7000), ("b", 4000), ("b", 0)]
    assert overall == [{"week_start": date(2026, 12, 7), "walkers": 2, "avg_steps": 5500}]
