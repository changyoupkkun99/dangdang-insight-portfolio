import math
from decimal import Decimal

import pytest

from jobs import patterns
from jobs.patterns import build_embedding, build_patterns, build_similar_rows, make_reasons


def test_embedding_parts_sum_to_one_then_l2():
    hours = {7: 300, 18: 700}
    days = {1: 100, 6: 300, 7: 600}
    vec = build_embedding(hours, days)
    assert len(vec) == 31
    assert math.isclose(math.sqrt(sum(x * x for x in vec)), 1.0, rel_tol=1e-12)
    # 정규화 전 비율 관계가 유지된다: 시간대 18시/7시 = 7/3, 요일 일/토 = 2
    assert math.isclose(vec[18] / vec[7], 7 / 3)
    assert math.isclose(vec[24 + 6] / vec[24 + 5], 2.0)
    assert build_embedding({}, days) is None and build_embedding(hours, {}) is None


def test_vector_literal_and_distance():
    vec = build_embedding({h: 1 for h in range(24)}, {d: 1 for d in range(1, 8)})
    lit = patterns.vector_literal(vec)
    assert lit.startswith("[") and lit.count(",") == 30
    assert patterns.cosine_distance(vec, vec) == pytest.approx(0.0, abs=1e-12)
    with pytest.raises(ValueError):
        patterns.vector_literal([0.1] * 30)


def test_weekend_share_and_rounding():
    assert patterns.weekend_share(300, 1000) == Decimal("0.300")
    assert patterns.weekend_share(1, 3) == Decimal("0.333")
    assert patterns.weekend_share(0, 0) is None
    assert patterns.round_to_hundred(7449) == 7400 and patterns.round_to_hundred(7450) == 7500
    assert patterns.top_weekday({6: 10, 7: 10, 1: 3}) == 6


def test_reasons_short_and_capped():
    me = {"avg_steps": 8000, "peak_day_part": "저녁", "weekend_share": Decimal("0.45"), "top_weekday": 6}
    other = {"avg_steps": 7600, "peak_day_part": "저녁", "weekend_share": Decimal("0.42"), "top_weekday": 6}
    reasons = make_reasons(me, other)
    assert reasons == ["둘 다 저녁에 가장 많이 걸어요", "둘 다 주말에 더 걸어요", "하루 평균이 비슷해요(±10%)"]
    assert all(len(r) <= 30 for r in reasons)
    # 공통점이 비율뿐일 때
    a = {"avg_steps": 3000, "peak_day_part": "아침", "weekend_share": Decimal("0.30"), "top_weekday": 1}
    b = {"avg_steps": 9000, "peak_day_part": "밤", "weekend_share": Decimal("0.27"), "top_weekday": 3}
    assert make_reasons(a, b) == ["주말 걸음 비율이 비슷해요"]
    c = {"avg_steps": 3000, "peak_day_part": "아침", "weekend_share": Decimal("0.10"), "top_weekday": 1}
    d = {"avg_steps": 9000, "peak_day_part": "밤", "weekend_share": Decimal("0.60"), "top_weekday": 3}
    assert make_reasons(c, d) == [patterns.FALLBACK_REASON]
    for day in range(1, 8):
        e = dict(c, top_weekday=day)
        assert all(len(r) <= 30 for r in make_reasons(e, dict(e, peak_day_part="아침")))


def test_build_patterns_only_peers_with_interval():
    stats = [
        {"user_key": "a", "active_days": 10, "total_steps": 80000, "weekend_sum": 32000},
        {"user_key": "b", "active_days": 7, "total_steps": 49000, "weekend_sum": 7000},
        {"user_key": "c", "active_days": 6, "total_steps": 60000, "weekend_sum": 0},     # 또래 아님
        {"user_key": "d", "active_days": 9, "total_steps": 90000, "weekend_sum": 0},     # 15분 걸음 없음
    ]
    hours = [{"user_key": k, "hour": 18, "steps": 100} for k in "abc"]
    days = [{"user_key": k, "weekday": 6, "steps": 100} for k in "abc"]
    out, summary = build_patterns(stats, hours, days)
    assert [p["user_key"] for p in out] == ["a", "b"]
    assert summary == {"peers": 3, "patterns": 2, "skipped_no_interval": 1}
    assert out[0]["avg_steps"] == 8000 and out[0]["weekend_share"] == Decimal("0.400")
    assert out[0]["peak_day_part"] == "저녁" and out[0]["top_weekday"] == 6


def test_build_similar_rows_rank_score_privacy():
    profiles = {
        k: {"avg_steps": v, "peak_day_part": "낮", "weekend_share": Decimal("0.3"), "top_weekday": 2}
        for k, v in {"a": 5000, "b": 7449, "c": 7451, "d": 100, "e": 1, "f": 2, "g": 3}.items()
    }
    neighbors = [("a", "c", 0.2), ("a", "b", 0.1), ("a", "a", 0.0), ("a", "d", 0.3),
                 ("a", "e", 0.4), ("a", "f", 0.5), ("a", "g", 0.6), ("b", "a", -1e-9)]
    rows = build_similar_rows(neighbors, profiles)
    a_rows = [r for r in rows if r["user_key"] == "a"]
    assert [r["similar_key"] for r in a_rows] == ["b", "c", "d", "e", "f"]
    assert [r["rank"] for r in a_rows] == [1, 2, 3, 4, 5]
    assert a_rows[0]["score"] == pytest.approx(0.9) and a_rows[0]["similar_avg_steps"] == 7400
    assert a_rows[1]["similar_avg_steps"] == 7500
    assert all(0.0 <= r["score"] <= 1.0 for r in rows)
    assert all(1 <= len(r["reasons"]) <= 3 for r in rows)
