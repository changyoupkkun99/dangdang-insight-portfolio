"""28일 지표·또래 분포·주간 추이 계산 (F1304·F1307·F1312).

Spark가 사용자별로 묶은 작은 집계(사용자 수 × 몇 줄)를 받아 표에 넣을 행을 만든다.
Spark·DB 없이 도는 순수 함수라 맥에서 pytest로 시험한다.
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from typing import Any, Iterable, Mapping, Sequence

from .dates import DAY_PART_ORDER, day_part, metric_window

PEER_MIN_ACTIVE_DAYS = 7      # 또래 = 28일 중 7일 이상 걸은 사람
PEER_MIN_COUNT = 10           # 또래가 10명 미만이면 분포·백분위를 만들지 않는다
QUANTILES = (("p10", 0.10), ("p25", 0.25), ("p50", 0.50), ("p75", 0.75), ("p90", 0.90))

USER_METRIC_COLUMNS = (
    "snapshot_date", "user_key", "window_start", "window_end", "active_days", "total_steps",
    "avg_steps", "weekday_avg", "weekend_avg", "peak_hour", "peak_day_part", "best_date",
    "best_steps", "prev_avg_steps", "peer_eligible", "percentile",
)
PEER_COLUMNS = (
    "snapshot_date", "peers", "avg_steps", "p10", "p25", "p50", "p75", "p90",
    "weekday_avg", "weekend_avg", "peak_hour",
)
WEEKLY_TREND_COLUMNS = ("user_key", "week_start", "total_steps", "active_days", "avg_steps")
WEEKLY_OVERALL_COLUMNS = ("week_start", "walkers", "avg_steps")


def round_half_up(value: float | int | Decimal) -> int:
    return int(Decimal(str(value)).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def active_avg(total: int | None, days: int | None) -> int | None:
    """걸은 날 평균(반올림). 걸은 날이 없으면 None."""
    if not days:
        return None
    return round_half_up(Decimal(int(total or 0)) / Decimal(int(days)))


def percentile_below(value: int, peer_values: Sequence[int]) -> Decimal | None:
    """또래 중 나보다 avg_steps가 적은 사람의 비율(0.0~100.0, 소수 한 자리).

    분모는 나를 뺀 또래 수다. 가장 적게 걷는 사람은 0.0, 가장 많이 걷는 사람은 100.0이다.
    """
    others = len(peer_values) - 1
    if others <= 0:
        return None
    lower = sum(1 for v in peer_values if v < value)
    pct = Decimal(lower) * 100 / Decimal(others)
    return pct.quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)


def quantile(sorted_values: Sequence[float], q: float) -> float:
    """선형 보간 분위수(numpy 기본 방식과 같다)."""
    if not sorted_values:
        raise ValueError("빈 목록")
    pos = (len(sorted_values) - 1) * q
    lo = int(pos)
    hi = min(lo + 1, len(sorted_values) - 1)
    frac = pos - lo
    return sorted_values[lo] + (sorted_values[hi] - sorted_values[lo]) * frac


def mean_int(values: Iterable[int | None]) -> int | None:
    vals = [v for v in values if v is not None]
    if not vals:
        return None
    return round_half_up(Decimal(sum(vals)) / Decimal(len(vals)))


def peak_hour_of(hour_totals: Mapping[int, int]) -> int | None:
    """걸음이 가장 많은 시(동률이면 이른 시). 걸음이 없으면 None."""
    best = None
    for h in range(24):
        steps = int(hour_totals.get(h, 0) or 0)
        if steps > 0 and (best is None or steps > hour_totals.get(best, 0)):
            best = h
    return best


def peak_day_part_of(hour_totals: Mapping[int, int]) -> str | None:
    """시간대(새벽·아침·낮·저녁·밤)별 걸음 합이 가장 큰 시간대(동률이면 이른 시간대)."""
    sums = dict.fromkeys(DAY_PART_ORDER, 0)
    for h, steps in hour_totals.items():
        sums[day_part(int(h))] += int(steps or 0)
    best = None
    for part in DAY_PART_ORDER:
        if sums[part] > 0 and (best is None or sums[part] > sums[best]):
            best = part
    return best


def hour_totals_by_user(rows: Iterable[Mapping[str, Any]]) -> dict[str, dict[int, int]]:
    out: dict[str, dict[int, int]] = defaultdict(dict)
    for r in rows:
        h = int(r["hour"])
        out[r["user_key"]][h] = out[r["user_key"]].get(h, 0) + int(r["steps"] or 0)
    return out


@dataclass
class MetricsResult:
    metrics: list[dict[str, Any]]
    peer: dict[str, Any] | None
    summary: dict[str, Any] = field(default_factory=dict)


def build_user_metrics(
    target: date,
    stats: Iterable[Mapping[str, Any]],
    hour_rows: Iterable[Mapping[str, Any]],
) -> MetricsResult:
    """사용자별 28일 지표와 또래 분포를 만든다.

    stats 한 줄(사용자별, Spark 집계): user_key, active_days, total_steps, weekday_days, weekday_sum,
    weekend_days, weekend_sum, best_date, best_steps, prev_active_days, prev_sum.
    hour_rows 한 줄: user_key, hour, steps (28일 창의 15분 걸음을 시 단위로 더한 값).
    28일 동안 한 번도 걷지 않은(걸음 > 0인 날이 없는) 사용자는 행을 만들지 않는다.
    """
    window_start, window_end = metric_window(target)
    hours = hour_totals_by_user(hour_rows)

    metrics: list[dict[str, Any]] = []
    for s in sorted(stats, key=lambda r: r["user_key"]):
        active_days = int(s.get("active_days") or 0)
        if active_days <= 0:
            continue
        user_hours = hours.get(s["user_key"], {})
        best_steps = s.get("best_steps")
        metrics.append({
            "snapshot_date": target,
            "user_key": s["user_key"],
            "window_start": window_start,
            "window_end": window_end,
            "active_days": active_days,
            "total_steps": int(s.get("total_steps") or 0),
            "avg_steps": active_avg(s.get("total_steps"), active_days),
            "weekday_avg": active_avg(s.get("weekday_sum"), s.get("weekday_days")),
            "weekend_avg": active_avg(s.get("weekend_sum"), s.get("weekend_days")),
            "peak_hour": peak_hour_of(user_hours),
            "peak_day_part": peak_day_part_of(user_hours),
            "best_date": s.get("best_date") if best_steps else None,
            "best_steps": int(best_steps) if best_steps else None,
            "prev_avg_steps": active_avg(s.get("prev_sum"), s.get("prev_active_days")),
            "peer_eligible": active_days >= PEER_MIN_ACTIVE_DAYS,
            "percentile": None,
        })

    peers = [m for m in metrics if m["peer_eligible"]]
    peer_values = [m["avg_steps"] for m in peers]
    peer_row = None
    if len(peers) >= PEER_MIN_COUNT:
        for m in peers:
            m["percentile"] = percentile_below(m["avg_steps"], peer_values)
        ordered = sorted(peer_values)
        peer_hours: dict[int, int] = defaultdict(int)
        for m in peers:
            for h, steps in hours.get(m["user_key"], {}).items():
                peer_hours[h] += steps
        peer_row = {
            "snapshot_date": target,
            "peers": len(peers),
            "avg_steps": mean_int(peer_values),
            **{name: round_half_up(quantile(ordered, q)) for name, q in QUANTILES},
            "weekday_avg": mean_int(m["weekday_avg"] for m in peers),
            "weekend_avg": mean_int(m["weekend_avg"] for m in peers),
            "peak_hour": peak_hour_of(peer_hours),
        }

    pcts = [float(m["percentile"]) for m in peers if m["percentile"] is not None]
    summary = {
        "window": [window_start.isoformat(), window_end.isoformat()],
        "users": len(metrics),
        "peers": len(peers),
        "peer_distribution": peer_row is not None,
        "percentile_min": min(pcts) if pcts else None,
        "percentile_max": max(pcts) if pcts else None,
        "with_peak_hour": sum(1 for m in metrics if m["peak_hour"] is not None),
    }
    return MetricsResult(metrics=metrics, peer=peer_row, summary=summary)


def build_weekly(rows: Iterable[Mapping[str, Any]]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """주 단위 추이(월요일 시작).

    rows 한 줄(Spark 집계): user_key, week_start, total_steps, active_days.
    - weekly_trend: 사용자·주마다 한 줄. avg_steps = 그 주 걸은 날 평균(걸은 날이 없으면 0).
    - weekly_overall: 주마다 한 줄. walkers = 그 주에 하루라도 걸은 사람 수,
      avg_steps = 그 사람들 각자의 걸은 날 평균을 다시 평균(사람마다 같은 무게).
    """
    trend: list[dict[str, Any]] = []
    per_week: dict[date, list[int]] = defaultdict(list)
    for r in sorted(rows, key=lambda x: (x["user_key"], x["week_start"])):
        active = int(r.get("active_days") or 0)
        total = int(r.get("total_steps") or 0)
        avg = active_avg(total, active) or 0
        trend.append({
            "user_key": r["user_key"],
            "week_start": r["week_start"],
            "total_steps": total,
            "active_days": active,
            "avg_steps": avg,
        })
        if active > 0:
            per_week[r["week_start"]].append(avg)
    overall = [
        {"week_start": wk, "walkers": len(avgs), "avg_steps": mean_int(avgs)}
        for wk, avgs in sorted(per_week.items())
    ]
    return trend, overall
