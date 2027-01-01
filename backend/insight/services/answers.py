"""질문에 기록으로 직접 답한다(F1308). AI 없이도 맞는 숫자를 주고, AI가 있으면 이 숫자를 근거로 넘긴다.

- 날짜 고르기는 Elasticsearch(search.days), 평균·비교 계산은 PostgreSQL의 본인 기록(stats.day_rows)으로 한다.
- 평균은 화면의 다른 숫자와 같은 정의다: 걸은 날(1걸음 이상)만, 기간을 말하지 않으면 통계 화면과 같은 최근 4주.
"""
from __future__ import annotations

from dataclasses import replace
from datetime import date, timedelta

from .query import DAY_PARTS, WEEKDAY_KO, Plan, day_names, follow, groups

EXAMPLES = [
    "가장 많이 걸은 날은?", "주말에 얼마나 걸었어?", "나랑 제일 비슷한 사람은?", "요즘 걸음이 늘었어?", "무슨 요일에 제일 많이 걸어?",
    "만 보 넘게 걸은 날 며칠이야?", "나는 또래보다 많이 걷는 편이야?", "주로 언제 걸어?",
]
_LEVEL_ADV = {"적게 걸은 날": "적게", "가벼운 날": "가볍게", "보통": "보통으로", "활발": "활발하게", "아주 활발": "아주 활발하게"}


def _avg(rows: list[dict]) -> int | None:
    steps = [r["steps"] for r in rows if r["steps"] > 0]
    return int(sum(steps) / len(steps) + 0.5) if steps else None  # 배치·DB와 같은 반올림(0.5는 올림)


def _pct(a: int, b: int) -> int:
    return round((a - b) / b * 100)


def _day(r: dict) -> str:
    y, m, d = map(int, r["date"].split("-"))
    return f"{m}월 {d}일 {WEEKDAY_KO[date(y, m, d).weekday()]}요일"


def _hour(h: int) -> str:
    if h == 0:
        return "밤 12시"
    if h == 12:
        return "낮 12시"
    return f"오전 {h}시" if h < 12 else f"오후 {h - 12}시"


def _bar(label: str, value: float | None, strong: bool = False) -> dict:
    return {"label": label, "value": value or 0, "strong": strong}


def _facts(label: str, value, unit: str, bars: list[dict] | None = None, bar_unit: str | None = None) -> dict:
    return {"label": label, "value": value, "unit": unit, "bars": bars or [], "bar_unit": bar_unit or unit}


def _more(diff: int) -> str:
    return "많아요" if diff > 0 else "적어요"


def _who(plan: Plan) -> str:
    """'주말', '평일', '월요일' — 요일 조건을 부르는 말."""
    return "·".join(day_names(plan))


def _extra(plan: Plan) -> bool:
    """요일과 기간 말고 더 걸린 조건이 있는가"""
    return bool(plan.day_part or plan.level or plan.min_steps or plan.max_steps)


def _label(plan: Plan, name: str) -> str:
    """'지난달 주말', '지난달 중 주로 저녁에 걸은 날'"""
    if not _extra(plan):
        return " ".join(x for x in (name, _who(plan)) if x)
    return f"{name}{' ' if _who(plan) else ' 중 '}{_kind_of_day(plan)}" if name else _kind_of_day(plan)


def _kind_of_day(plan: Plan) -> str:
    """'주말 중 저녁에 가장 많이 걸은 날'처럼 조건을 '…날'로 읽는다."""
    adj = []
    if plan.day_part:
        adj.append(f"주로 {plan.day_part}에")
    if plan.level in _LEVEL_ADV:
        adj.append(_LEVEL_ADV[plan.level])
    if plan.min_steps:
        adj.append(f"{plan.min_steps:,}걸음 이상")
    if plan.max_steps:
        adj.append(f"{plan.max_steps:,}걸음 이하로")
    if adj or plan.level:
        adj.append("쉰" if plan.level == "쉬는 날" else "걸은")
    who = _who(plan)
    if not adj:
        return "걸은 날" if not who else f"{who} 중 걸은 날" if who.endswith("날") else f"걸은 {who}"
    return (f"{who} 중 " if who else "") + " ".join(adj) + " 날"


def _window(plan: Plan, ov: dict) -> tuple[date, date, str]:
    if plan.date_from:
        return plan.date_from, plan.date_to, plan.period
    me = ov["me"]
    as_date = lambda v: v if isinstance(v, date) else date.fromisoformat(v)  # noqa: E731
    return as_date(me["window_start"]), as_date(me["window_end"]), "최근 4주"


def _between(rows: list[dict], start: date, end: date) -> list[dict]:
    a, b = start.isoformat(), end.isoformat()
    return [r for r in rows if a <= r["date"] <= b]


def answer(plan: Plan, matched: list[dict], rows: list[dict], ov: dict) -> dict | None:
    """{"text", "facts", "sources", "total"} 또는 못 알아들었으면 None.

    matched: 조건에 맞는 날(검색 결과), rows: 본인의 모든 날(최근이 앞), ov: 통계 화면 값.
    """
    if plan.unsupported:
        return {"text": f"{plan.unsupported}는 기록에 없어서 답할 수 없어요. 걸음 수, 날짜, 시간대는 물어볼 수 있어요.",
                "facts": None, "sources": [], "total": 0}
    if plan.rest and not plan.kind and not plan.filtered:
        return None
    if plan.kind is None and not plan.filtered:
        return None
    handler = {
        "peers": _peers, "weekend": _weekend, "weekday": _weekday, "when": _when, "trend": _trend,
        "streak": _streak, "report": _report, "versus": _versus, "month": _month, "average": _average, "total": _total, "best": _extreme, "worst": _extreme,
    }.get(plan.kind or "", _count)
    return handler(plan, matched, rows, ov)


def _peers(plan, matched, rows, ov):
    me, peers = ov["me"], ov.get("peers")
    if not peers or me.get("percentile") is None:
        why = "최근 4주에 7일 넘게 걸으면" if me.get("peer_eligible") is False else "또래가 10명 이상 모이면"
        return {"text": f"아직 또래와 비교할 수 없어요. {why} 보여 드려요.", "facts": None, "sources": [], "total": 0}
    diff, top = me["vs_peer_pct"], max(1, round(100 - me["percentile"]))
    head = "또래와 비슷하게 걸어요." if abs(diff) < 3 else f"또래보다 {abs(diff)}% {'더' if diff > 0 else '덜'} 걸어요."
    return {"text": f"{head} 최근 4주 하루 평균이 또래 {peers['peers']}명 중 상위 {top}%예요.",
            "facts": _facts("또래 중 내 위치", f"상위 {top}", "%", [_bar("나", me["avg_steps"], True), _bar("또래 평균", peers["avg_steps"])], "걸음"),
            "sources": [], "total": 0}


def _streak(plan, matched, rows, ov):
    n = ov["me"].get("streak_days") or 0
    if not n:
        return {"text": "지금은 이어지고 있는 날이 없어요. 오늘 걸으면 1일째가 돼요.", "facts": _facts("연속으로 걸은 날", 0, "일"), "sources": [], "total": 0}
    return {"text": f"{n}일 연속으로 걷고 있어요.", "facts": _facts("연속으로 걸은 날", n, "일"),
            "sources": [r for r in rows if r["steps"] > 0][:5], "total": 0}


def _weekend(plan, matched, rows, ov):
    start, end, name = _window(plan, ov)
    inside = _between(rows, start, end)
    wd, we = _avg([r for r in inside if not r["weekend"]]), _avg([r for r in inside if r["weekend"]])
    if not wd or not we:
        return {"text": f"{name}에는 평일과 주말을 비교할 기록이 모자라요.", "facts": None, "sources": [], "total": 0}
    diff = _pct(we, wd)
    text = (f"평일과 주말이 비슷해요. {name} 하루 평균은 평일 {wd:,}걸음, 주말 {we:,}걸음이에요." if abs(diff) < 5 else
            f"{'주말' if diff > 0 else '평일'}에 더 많이 걸어요. {name} 하루 평균은 평일 {wd:,}걸음, 주말 {we:,}걸음으로 주말이 {abs(diff)}% {_more(diff)}.")
    return {"text": text, "facts": _facts("주말은 평일보다", f"{diff:+d}", "%", [_bar("평일", wd, wd >= we), _bar("주말", we, we > wd)], "걸음"),
            "sources": [], "total": 0}


def _weekday(plan, matched, rows, ov):
    start, end, name = _window(plan, ov)
    inside = _between(rows, start, end)
    by = {i: _avg([r for r in inside if r["weekday_no"] == i]) for i in range(1, 8)}
    known = {i: v for i, v in by.items() if v}
    if not known:
        return {"text": f"{name}에는 걸은 기록이 없어요.", "facts": None, "sources": [], "total": 0}
    top, low = max(known, key=known.get), min(known, key=known.get)
    text = f"{WEEKDAY_KO[top - 1]}요일에 가장 많이 걸어요. {name} {WEEKDAY_KO[top - 1]}요일 평균은 {known[top]:,}걸음이에요."
    if low != top:
        text += f" 가장 적은 요일은 {WEEKDAY_KO[low - 1]}요일({known[low]:,}걸음)이에요."
    return {"text": text, "facts": _facts(f"{WEEKDAY_KO[top - 1]}요일 평균", known[top], "걸음", [_bar(WEEKDAY_KO[i - 1], by[i], i == top) for i in by]),
            "sources": [r for r in inside if r["weekday_no"] == top and r["steps"] > 0][:5], "total": 0}


def _when(plan, matched, rows, ov):
    start, end, name = _window(plan, ov)
    if not plan.filtered:
        hours = [h["avg_steps"] for h in ov.get("hourly") or []]
        total = sum(hours)
        if not total:
            return {"text": "시간대 기록이 아직 없어요.", "facts": None, "sources": [], "total": 0}
        parts = dict(zip(DAY_PARTS, (sum(hours[0:6]), sum(hours[6:11]), sum(hours[11:17]), sum(hours[17:21]), sum(hours[21:24]))))
        share = {k: round(100 * v / total) for k, v in parts.items()}
        top, hour = max(parts, key=parts.get), hours.index(max(hours))
        return {"text": f"{top}에 가장 많이 걸어요. 최근 4주 걸음의 {share[top]}%가 {top}이고, 한 시간씩 보면 {_hour(hour)}에 가장 몰려요.",
                "facts": _facts("가장 몰리는 때", _hour(hour), "", [_bar(k, v, k == top) for k, v in share.items()], "%"),
                "sources": [], "total": 0}
    days = [r for r in _between(rows, start, end) if r.get("peak_day_part") and plan.matches(r)]
    if not days:
        return {"text": f"{name}에는 맞는 기록이 없어요.", "facts": None, "sources": [], "total": 0}
    n = {k: sum(r["peak_day_part"] == k for r in days) for k in DAY_PARTS}
    top = max(n, key=n.get)
    who = f"{_who(plan)}에는 " if _who(plan) else ""
    return {"text": f"{who}주로 {top}에 걸어요. {name} {len(days)}일 중 {n[top]}일은 {top}에 가장 많이 걸었어요.",
            "facts": _facts("주로 걷는 때", top, "", [_bar(k, v, k == top) for k, v in n.items()], "일"),
            "sources": [r for r in days if r["peak_day_part"] == top][:5], "total": len(days)}


def _trend(plan, matched, rows, ov):
    start, end, name = _window(plan, ov)
    length = (end - start).days + 1
    cond = Plan(weekend=plan.weekend, weekdays=plan.weekdays, day_part=plan.day_part)
    pick = lambda a, b: _avg([r for r in _between(rows, a, b) if cond.matches(r)])  # noqa: E731
    now, before = pick(start, end), pick(start - timedelta(days=length), start - timedelta(days=1))
    if not now or not before:
        return {"text": "비교할 이전 기록이 아직 모자라요.", "facts": None, "sources": [], "total": 0}
    diff = _pct(now, before)
    who = f"{_who(plan)} " if _who(plan) else ""
    prev = "그 전 4주" if name == "최근 4주" else "그 전"
    head = "거의 그대로예요." if abs(diff) < 3 else "네, 늘었어요." if diff > 0 else "아니요, 줄었어요."
    tail = f"{prev}({before:,}걸음)와 비슷해요." if abs(diff) < 3 else f"{prev}({before:,}걸음)보다 {abs(diff)}% {_more(diff)}."
    return {"text": f"{head} {name} {who}하루 평균은 {now:,}걸음으로 {tail}",
            "facts": _facts(f"{prev}보다", f"{diff:+d}", "%", [_bar(prev, before), _bar(name, now, True)], "걸음"), "sources": [], "total": 0}


def _report(plan, matched, rows, ov):
    """'내 걸음 분석해줘', '요즘 잘 걷고 있어?': 최근 4주를 통틀어 말한다."""
    start, end, name = _window(plan, ov)
    now, before = _avg(_between(rows, start, end)), _avg(_between(rows, start - timedelta(days=28), start - timedelta(days=1)))
    if not now:
        return {"text": f"{name}에는 걸은 기록이 없어요.", "facts": None, "sources": [], "total": 0}
    strong = lambda got: next((b["label"] for b in (got["facts"] or {"bars": []})["bars"] if b["strong"]), None)  # noqa: E731
    text, bars = [f"{name} 하루 평균은 {now:,}걸음이에요."], [_bar(name, now, True)]
    if before:
        diff = _pct(now, before)
        text.append("그 전 4주와 비슷해요." if abs(diff) < 3 else f"그 전 4주보다 {abs(diff)}% {_more(diff)}.")
        bars.insert(0, _bar("그 전 4주", before))
    if ov.get("peers") and ov["me"].get("percentile") is not None:
        text.append(f"또래 {ov['peers']['peers']}명 중 상위 {max(1, round(100 - ov['me']['percentile']))}%예요.")
        bars.append(_bar("또래 평균", ov["peers"]["avg_steps"]))
    part, day = strong(_when(plan, matched, rows, ov)), strong(_weekday(plan, matched, rows, ov))
    if part and day:
        text.append(f"하루 중에는 {part}, 요일로는 {day}요일에 가장 많이 걸어요.")
    return {"text": " ".join(text), "facts": _facts(f"{name} 하루 평균", now, "걸음", bars if len(bars) > 1 else []), "sources": [], "total": 0}


def _versus(plan, matched, rows, ov):
    """두 기간의 하루 평균을 견준다. 요일·시간대 조건은 양쪽에 똑같이 건다."""
    cond = replace(plan, kind=None, date_from=None, date_to=None)
    a, b = plan.versus[2], plan.period
    days = [[r for r in _between(rows, x, y) if r["steps"] > 0 and cond.matches(r)] for x, y in (plan.versus[:2], (plan.date_from, plan.date_to))]
    before, now = map(_avg, days)
    if not before or not now:
        return {"text": f"{b if before else a}에는 맞는 기록이 없어서 비교할 수 없어요.", "facts": None, "sources": [], "total": 0}
    diff = _pct(now, before)
    what = f"{_label(plan, '')} 하루 평균은".strip()
    text = (f"{a}{_gwa(a)} {b}{_iga(b)} 비슷해요. {what} {a} {before:,}걸음, {b} {now:,}걸음이에요." if abs(diff) < 3 else
            f"{b if diff > 0 else a}에 더 많이 걸었어요. {what} {a} {before:,}걸음, {b} {now:,}걸음으로 {b}{_iga(b)} {abs(diff)}% {_more(diff)}.")
    return {"text": text, "facts": _facts(f"{b}{_eun(b)} {a}보다", f"{diff:+d}", "%", [_bar(a, before, before >= now), _bar(b, now, now > before)], "걸음"),
            "sources": sorted(days[1], key=lambda r: -r["steps"])[:5], "total": len(days[1])}


def _month(plan, matched, rows, ov):
    """최근 여섯 달의 하루 평균"""
    cond = replace(plan, kind=None)
    by: dict[str, list[dict]] = {}
    for r in rows:
        if r["steps"] > 0 and cond.matches(r):
            by.setdefault(r["date"][:7], []).append(r)
    known = {k: _avg(by[k]) for k in sorted(by)[-6:]}
    if not known:
        return {"text": f"{plan.period or '지금까지'} 맞는 기록이 없어요.", "facts": None, "sources": [], "total": 0}
    top, low = max(known, key=known.get), min(known, key=known.get)
    name = lambda k: f"{int(k[5:])}월"  # noqa: E731
    what = _label(plan, "")
    text = f"{f'{what} 기준으로 ' if what else ''}{name(top)}에 가장 많이 걸었어요. {name(top)} 하루 평균은 {known[top]:,}걸음이에요."
    if low != top:
        text += f" 가장 적은 달은 {name(low)}({known[low]:,}걸음)이에요."
    return {"text": text, "facts": _facts(f"{name(top)} 하루 평균", known[top], "걸음", [_bar(name(k), v, k == top) for k, v in known.items()]),
            "sources": sorted(by[top], key=lambda r: -r["steps"])[:5], "total": len(by[top])}


def _final(word: str) -> bool:
    """끝 글자에 받침이 있는가(숫자·기호로 끝나면 없다고 본다)"""
    return "가" <= word[-1] <= "힣" and (ord(word[-1]) - ord("가")) % 28 > 0


def _iga(word: str) -> str:
    return "이" if _final(word) else "가"


def _gwa(word: str) -> str:
    return "과" if _final(word) else "와"


def _eun(word: str) -> str:
    return "은" if _final(word) else "는"


def _average(plan, matched, rows, ov):
    start, end, name = _window(plan, ov)
    inside = _between(rows, start, end)
    if start == end:  # 하루를 콕 집었을 때
        hit = next((r for r in inside), None)
        if not hit:
            return {"text": f"{name} 기록이 없어요.", "facts": None, "sources": [], "total": 0}
        text = (f"{plan.day_part} 걸음만 따로는 알 수 없어요. {_day(hit)} 하루 전체로는 {hit['steps']:,}걸음 걸었어요." if plan.day_part
                else f"{_day(hit)}에는 {hit['steps']:,}걸음 걸었어요.")
        if hit.get("peak_hour") is not None:
            text += f" {_hour(hit['peak_hour'])}에 가장 많이 걸었어요."
        return {"text": text, "facts": _facts(_day(hit), hit["steps"], "걸음"), "sources": [hit], "total": 1}
    days = [r for r in inside if r["steps"] > 0 and plan.matches(r)]
    mean = _avg(days)
    if not mean:
        return {"text": f"{name}에는 맞는 기록이 없어요.", "facts": None, "sources": [], "total": 0}
    who, label = _who(plan), _label(plan, name)
    text, bars = f"{label} 하루 평균은 {mean:,}걸음이에요({len(days)}일).", []
    if plan.weekend is not None and not _extra(plan):
        other = _avg([r for r in inside if bool(r["weekend"]) != plan.weekend])
        if other:
            diff, o = _pct(mean, other), "평일" if plan.weekend else "주말"
            text += f" {o}({other:,}걸음)과 비슷해요." if abs(diff) < 5 else f" {o}({other:,}걸음)보다 {abs(diff)}% {_more(diff)}."
            bars = [_bar(who, mean, True), _bar(o, other)]
    elif plan.weekdays or _extra(plan):
        bars = [_bar("맞는 날" if _extra(plan) else who, mean, True), _bar("전체", _avg(inside))]
    return {"text": text, "facts": _facts(f"{label} 하루 평균", mean, "걸음", bars), "sources": days[:5], "total": len(days)}


def _total(plan, matched, rows, ov):
    start, end, name = _window(plan, ov)
    days = [r for r in _between(rows, start, end) if r["steps"] > 0 and plan.matches(r)]
    if not days:
        return {"text": f"{name}에는 맞는 기록이 없어요.", "facts": None, "sources": [], "total": 0}
    label = _label(plan, name)
    total = sum(r["steps"] for r in days)
    return {"text": f"{label} 모두 {total:,}걸음 걸었어요. {len(days)}일 걸었고 하루 평균 {_avg(days):,}걸음이에요.",
            "facts": _facts(f"{label} 합계", total, "걸음"), "sources": sorted(days, key=lambda r: -r["steps"])[:5], "total": len(days)}


def _extreme(plan, matched, rows, ov):
    best = plan.kind == "best"
    days = sorted((r for r in matched if r["steps"] > 0), key=lambda r: (-r["steps"] if best else r["steps"], r["date"]))
    name = plan.period or "지금까지"
    if not days:
        return {"text": f"{name} 맞는 기록이 없어요.", "facts": None, "sources": [], "total": 0}
    who = _who(plan)
    scope = " ".join(x for x in (name, f"{who} 중" if who else "", f"{plan.day_part}에 주로 걸은 날 중" if plan.day_part else "") if x)
    top, mean = days[0], _avg(rows)
    text = f"{scope} 가장 {'많이' if best else '적게'} 걸은 날은 {_day(top)}, {top['steps']:,}걸음이에요."
    if best and mean and top["steps"] >= mean * 1.5:
        text += f" 평소 하루 평균의 {top['steps'] / mean:.1f}배예요."
    return {"text": text, "facts": _facts(_day(top), top["steps"], "걸음", [_bar(_short(r), r["steps"], i == 0) for i, r in enumerate(days[:5])]),
            "sources": days[:5], "total": len(days)}


def _short(r: dict) -> str:
    _, m, d = r["date"].split("-")
    return f"{int(m)}/{int(d)}"


def _count(plan, matched, rows, ov):
    if plan.date_from and plan.date_from == plan.date_to and plan.kind is None:
        return _average(plan, matched, rows, ov)
    days = [r for r in matched if r["steps"] > 0 or plan.level == "쉬는 날" or plan.max_steps]
    name = plan.period or "지금까지"
    what = _kind_of_day(plan)
    if not days:
        return {"text": f"{name} {what}은 없어요.", "facts": _facts(what, 0, "일"), "sources": [], "total": 0}
    days = sorted(days, key=lambda r: r["date"], reverse=True)
    josa = "은" if what.endswith(("날", "말", "일")) else "는"
    text = f"{name} {what}{josa} 모두 {len(days)}일이에요. 가장 최근은 {_day(days[0])}이에요."
    months: dict[str, int] = {}
    for r in rows:
        months.setdefault(r["date"][:7], 0)
    for r in days:
        months[r["date"][:7]] = months.get(r["date"][:7], 0) + 1
    recent = sorted(months)[-5:]
    bars = [_bar(f"{int(k[5:])}월", months[k], k == max(recent, key=lambda x: months[x])) for k in recent] if len(recent) > 1 and not plan.period else []
    return {"text": text, "facts": _facts(f"{name} {what}", len(days), "일", bars), "sources": days[:5], "total": len(days)}


def buddy_reply(got: dict) -> dict:
    """'누구랑 제일 많이 걸었어?' got: buddy.favorite_buddies의 결과(앱의 함께 걸은 기록)."""
    names = [b["name"] for b in got.get("buddies") or []]
    if not names:
        why = "지금은 함께 걸은 친구를 불러오지 못했어요. 잠시 뒤 다시 물어봐 주세요." if got.get("status") == "unavailable" else "아직 함께 걸은 친구의 기록이 없어요."
        return {"text": why, "facts": None, "sources": [], "total": 0}
    text = f"가장 많이 함께 걸은 친구는 {names[0]}{'이에요' if _final(names[0]) else '예요'}."
    if len(names) > 1:
        text += f" 다음은 {', '.join(names[1:3])} 순서예요."
    bars = [_bar(b["name"], b["steps"], i == 0) for i, b in enumerate(got["buddies"][:5])]
    return {"text": text, "facts": _facts("함께 걸은 걸음", got["buddies"][0]["steps"], "걸음", bars), "sources": [], "total": 0}


def partner_reply(got: dict, name: str) -> dict:
    """'모찌랑 얼마나 걸었어?' got: buddy.favorite_buddies의 결과"""
    list_ = got.get("buddies") or []
    at = next((i for i, b in enumerate(list_) if b["name"] == name), None)
    if not list_:
        return buddy_reply(got)
    if at is None:
        return {"text": "함께 걸은 친구 중에 그 이름이 없어요. 앱에서 함께 걸은 친구만 답할 수 있어요.", "facts": None, "sources": [], "total": 0}
    steps = list_[at]["steps"]
    place = "가장 많이 함께 걸은 친구예요." if at == 0 else f"함께 걸은 친구 {len(list_)}마리 중 {at + 1}번째로 많아요."
    bars = [_bar(b["name"], b["steps"], b["name"] == name) for b in list_[:5]]
    return {"text": f"{name}{_gwa(name)} 함께 {steps:,}걸음 걸었어요. {place}",
            "facts": _facts(f"{name}{_gwa(name)} 함께 걸은 걸음", steps, "걸음", bars if len(bars) > 1 else []), "sources": [], "total": 0}


# ── 이어서 물을 것 ────────────────────────────────────────────────────

_NEXTS = {
    None: ("그중 가장 많이 걸은 날은?", "그중 주말만", "그중 저녁만", "평균은?", "지난달은?"),
    "best": ("그중 주말만", "지난달은?", "이번 달은?", "그중 저녁만", "그중 가장 적게 걸은 날은?"),
    "average": ("그중 가장 많이 걸은 날은?", "지난달은?", "그중 주말만", "그중 저녁만", "이번 달은?"),
    "versus": ("그중 주말만", "그중 평일만", "그중 저녁만"),
    "weekday": ("지난달은?", "이번 달은?", "몇 월에 제일 많이 걸었어?", "주로 언제 걸어?"),
}
_NEXTS["count"], _NEXTS["worst"], _NEXTS["total"] = _NEXTS[None], _NEXTS["best"], _NEXTS["average"]
_NEXTS["trend"] = _NEXTS["versus"]
_NEXTS["weekend"] = _NEXTS["when"] = _NEXTS["month"] = _NEXTS["weekday"]


def nexts(plan: Plan | None, total: int, rows: list[dict], today: date, asked: str = "") -> list[str]:
    """조건을 좁히거나 바꿔 이어 물을 말. 눌렀을 때 맞는 날이 하나도 없는 것과 지금과 같은 것은 빼고, 맞는 날이 없었으면 조건을 빼는 말을 준다."""
    out = []
    if plan and not plan.unsupported and (plan.kind or plan.filtered) and plan.kind not in ("peers", "streak", "buddy", "report"):
        if not total and plan.kind in (None, "count", "best", "worst", "average", "total"):
            out += [g["drop"] for g in groups(plan)]
        else:
            days_of = lambda p: ",".join(r["date"] for r in rows if r["steps"] > 0 and p.matches(r))  # noqa: E731
            seen = {(days_of(plan), plan.kind)}
            for text in _NEXTS.get(plan.kind, ()):
                then = follow(plan, text, today)[0]
                key = (days_of(then), then.kind)
                if key[0] and key not in seen and then.labels != plan.labels:
                    seen.add(key)
                    out.append(text)
    for text in EXAMPLES:
        if text.rstrip("?") != asked and len(out) < 4:
            out.append(text)
    return out[:4]
