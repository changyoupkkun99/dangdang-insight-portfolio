"""걷기 패턴 임베딩과 비슷한 산책러 이유 문구 (F1305).

31차원 = 시간대별 걸음 비율 24 + 요일별 걸음 비율 7 (각각 합 1로 맞춘 뒤 이어 붙여 L2 정규화).
Spark·DB 없이 도는 순수 함수라 맥에서 pytest로 시험한다.
"""
from __future__ import annotations

import math
from collections import defaultdict
from decimal import ROUND_HALF_UP, Decimal
from typing import Any, Iterable, Mapping, Sequence

from .dates import WEEKDAY_NAMES
from .metrics import PEER_MIN_ACTIVE_DAYS, active_avg, hour_totals_by_user, peak_day_part_of, round_half_up

DIMENSIONS = 31
TOP_K = 5
MAX_REASONS = 3
WEEKEND_BASE = 2 / 7                # 모든 요일을 똑같이 걸을 때의 주말 비율
WEEKEND_LEAN = 0.20                 # 기준보다 20% 넘게 많거나 적으면 "주말/평일에 더 걷는 편"
WEEKEND_SHARE_GAP = 0.05            # 주말 비율 차이가 5%p 이내면 비슷하다
AVG_STEPS_GAP = 0.10                # 하루 평균 차이가 ±10% 이내면 비슷하다
FALLBACK_REASON = "걷는 시간대 흐름이 비슷해요"


def build_embedding(hour_totals: Mapping[int, int], weekday_totals: Mapping[int, int]) -> list[float] | None:
    """hour_totals: 시(0~23) → 걸음, weekday_totals: 요일(1=월~7=일) → 걸음. 걸음이 없으면 None."""
    hours = [max(0, int(hour_totals.get(h, 0) or 0)) for h in range(24)]
    days = [max(0, int(weekday_totals.get(d, 0) or 0)) for d in range(1, 8)]
    hs, ds = sum(hours), sum(days)
    if hs <= 0 or ds <= 0:
        return None
    vec = [h / hs for h in hours] + [d / ds for d in days]
    norm = math.sqrt(sum(x * x for x in vec))
    return [x / norm for x in vec]


def cosine_distance(a: Sequence[float], b: Sequence[float]) -> float:
    """pgvector <=> 와 같은 정의(1 - 코사인 유사도). 시험용."""
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    return 1.0 - dot / (na * nb)


def vector_literal(vec: Sequence[float]) -> str:
    """pgvector 입력 문자열 '[0.1,0.2,…]'."""
    if len(vec) != DIMENSIONS:
        raise ValueError(f"{DIMENSIONS}차원이어야 한다: {len(vec)}")
    return "[" + ",".join(f"{x:.8f}" for x in vec) + "]"


def weekend_share(weekend_steps: int | None, total_steps: int | None) -> Decimal | None:
    """28일 창의 주말 걸음 / 전체 걸음 (0~1, 소수 세 자리)."""
    if not total_steps:
        return None
    share = Decimal(int(weekend_steps or 0)) / Decimal(int(total_steps))
    return share.quantize(Decimal("0.001"), rounding=ROUND_HALF_UP)


def top_weekday(weekday_totals: Mapping[int, int]) -> int | None:
    best = None
    for d in range(1, 8):
        steps = int(weekday_totals.get(d, 0) or 0)
        if steps > 0 and (best is None or steps > weekday_totals.get(best, 0)):
            best = d
    return best


def round_to_hundred(value: int | float | None) -> int:
    """비슷한 산책러의 평균 걸음은 100 단위로 반올림해서만 보여 준다(개인정보 약속)."""
    return round_half_up(Decimal(str(value or 0)) / 100) * 100


def _weekend_lean(share: Decimal | float | None) -> str | None:
    if share is None:
        return None
    share = float(share)
    if share >= WEEKEND_BASE * (1 + WEEKEND_LEAN):
        return "주말"
    if share <= WEEKEND_BASE * (1 - WEEKEND_LEAN):
        return "평일"
    return None


def make_reasons(me: Mapping[str, Any], other: Mapping[str, Any], limit: int = MAX_REASONS) -> list[str]:
    """두 사람이 비슷한 이유를 짧은 문장 1~3개로. 상대의 이름·키·날것의 숫자는 넣지 않는다.

    me/other: avg_steps, peak_day_part, weekend_share, top_weekday.
    """
    reasons: list[str] = []
    part = me.get("peak_day_part")
    if part and part == other.get("peak_day_part"):
        reasons.append(f"둘 다 {part}에 가장 많이 걸어요")

    lean = _weekend_lean(me.get("weekend_share"))
    if lean and lean == _weekend_lean(other.get("weekend_share")):
        reasons.append(f"둘 다 {lean}에 더 걸어요")
    elif me.get("weekend_share") is not None and other.get("weekend_share") is not None:
        if abs(float(me["weekend_share"]) - float(other["weekend_share"])) <= WEEKEND_SHARE_GAP:
            reasons.append("주말 걸음 비율이 비슷해요")

    a, b = me.get("avg_steps") or 0, other.get("avg_steps") or 0
    if a > 0 and b > 0 and abs(a - b) <= AVG_STEPS_GAP * max(a, b):
        reasons.append("하루 평균이 비슷해요(±10%)")

    day = me.get("top_weekday")
    if day and day == other.get("top_weekday"):
        reasons.append(f"{WEEKDAY_NAMES[day - 1]}에 가장 많이 걷는 게 같아요")

    if not reasons:
        reasons.append(FALLBACK_REASON)
    return reasons[:limit]


def build_patterns(
    stats: Iterable[Mapping[str, Any]],
    hour_rows: Iterable[Mapping[str, Any]],
    weekday_rows: Iterable[Mapping[str, Any]],
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """또래(28일 중 7일 이상 걸은 사람)만 패턴을 만든다. 15분 걸음이 없는 사람은 건너뛴다.

    stats: aggregate와 같은 사용자별 28일 집계(active_days, total_steps, weekend_sum …).
    hour_rows: user_key, hour, steps / weekday_rows: user_key, weekday(1~7), steps.
    """
    hours = hour_totals_by_user(hour_rows)
    weekdays: dict[str, dict[int, int]] = defaultdict(dict)
    for r in weekday_rows:
        d = int(r["weekday"])
        weekdays[r["user_key"]][d] = weekdays[r["user_key"]].get(d, 0) + int(r["steps"] or 0)

    patterns: list[dict[str, Any]] = []
    peers = skipped = 0
    for s in sorted(stats, key=lambda r: r["user_key"]):
        active_days = int(s.get("active_days") or 0)
        if active_days < PEER_MIN_ACTIVE_DAYS:
            continue
        peers += 1
        key = s["user_key"]
        emb = build_embedding(hours.get(key, {}), weekdays.get(key, {}))
        if emb is None:
            skipped += 1
            continue
        patterns.append({
            "user_key": key,
            "embedding": emb,
            "avg_steps": active_avg(s.get("total_steps"), active_days),
            "peak_day_part": peak_day_part_of(hours.get(key, {})),
            "weekend_share": weekend_share(s.get("weekend_sum"), s.get("total_steps")),
            "top_weekday": top_weekday(weekdays.get(key, {})),
        })
    return patterns, {"peers": peers, "patterns": len(patterns), "skipped_no_interval": skipped}


def build_similar_rows(
    neighbors: Iterable[tuple[str, str, float]],
    profiles: Mapping[str, Mapping[str, Any]],
    top_k: int = TOP_K,
) -> list[dict[str, Any]]:
    """(user_key, similar_key, cosine distance) → similar_walker 행.

    거리가 가까운 순(같으면 키 순)으로 1~5위, score = 1 - 거리 (0~1로 자름).
    """
    grouped: dict[str, list[tuple[float, str]]] = defaultdict(list)
    for user_key, similar_key, distance in neighbors:
        if user_key == similar_key:
            continue
        grouped[user_key].append((float(distance), similar_key))
    rows: list[dict[str, Any]] = []
    for user_key in sorted(grouped):
        me = profiles[user_key]
        for rank, (distance, similar_key) in enumerate(sorted(grouped[user_key])[:top_k], start=1):
            other = profiles[similar_key]
            score = min(1.0, max(0.0, 1.0 - distance))
            rows.append({
                "user_key": user_key,
                "rank": rank,
                "similar_key": similar_key,
                "score": round(score, 6),
                "reasons": make_reasons(me, other),
                "similar_avg_steps": round_to_hundred(other.get("avg_steps")),
                "similar_peak_day_part": other.get("peak_day_part"),
            })
    return rows
