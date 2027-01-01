"""본인 걸음 기록 검색(F1306). Elasticsearch `insight-step-daily`, nori 분석.

검색어에서 알아들은 말(주말·저녁·지난주·가장 많이…)은 query.understand가 필드 조건과 정렬로 바꾸고,
남은 말만 nori로 분석한 `text`에 모두 맞아야 하는 조건으로 찾는다.

웹은 항상 user_key 필터를 붙여 자기 문서만 찾는다. 검색어는 nori로 분석한 `text`에 맞추고,
`highlight`로 맞은 부분을 <em>…</em>으로 돌려준다(프런트가 안전하게 그린다).
"""
from __future__ import annotations

import logging
import re
from datetime import date

import requests
from django.conf import settings

from ..errors import BadRequest, SearchUnavailable
from .query import Plan, understand
from .stats import kst_today

logger = logging.getLogger("insight")

SORTS = {
    "relevance": [{"_score": "desc"}, {"stat_date": "desc"}],
    "recent": [{"stat_date": "desc"}],
    "steps": [{"steps": "desc"}, {"stat_date": "desc"}],
    "steps_asc": [{"steps": "asc"}, {"stat_date": "desc"}],
}
MAX_DAYS = 1000
LEVELS = ["쉬는 날", "적게 걸은 날", "가벼운 날", "보통", "활발", "아주 활발"]
DAY_PARTS = ["새벽", "아침", "낮", "저녁", "밤"]


def _es(method: str, path: str, body: dict | None = None, timeout: float = 4.0) -> dict:
    try:
        resp = requests.request(method, f"{settings.ES_URL}/{path}", json=body, timeout=timeout)
    except requests.RequestException as exc:
        raise SearchUnavailable() from exc
    if resp.status_code == 404:
        return {}
    if resp.status_code >= 400:
        logger.warning("es %s %s -> %s", method, path, resp.status_code)
        raise SearchUnavailable()
    return resp.json()


def _date(v: str | None, name: str) -> str | None:
    if not v:
        return None
    try:
        return date.fromisoformat(v).isoformat()
    except ValueError:
        raise BadRequest(f"{name}는 YYYY-MM-DD 형식이어야 해요.") from None


def _plan_filters(plan: Plan) -> list[dict]:
    """알아들은 조건 → 색인 필드 조건."""
    out: list[dict] = []
    if plan.level:
        out.append({"term": {"activity_level": plan.level}})
    if plan.day_part:
        out.append({"term": {"peak_day_part": plan.day_part}})
    if plan.weekend is not None:
        out.append({"term": {"is_weekend": plan.weekend}})
    if plan.weekdays:
        out.append({"terms": {"weekday": plan.weekdays}})
    if plan.date_from:
        out.append({"range": {"stat_date": {"gte": plan.date_from.isoformat(), "lte": plan.date_to.isoformat()}}})
    steps = {k: v for k, v in (("gte", plan.min_steps), ("lte", plan.max_steps)) if v}
    if plan.kind in ("best", "worst"):
        steps.setdefault("gte", 1)
    if steps:
        out.append({"range": {"steps": steps}})
    return out


def search(user_key: str, q: str = "", *, level: str = "", day_part: str = "", weekend: str = "",
           date_from: str = "", date_to: str = "", sort: str = "relevance", page: int = 1, size: int = 10) -> dict:
    q = (q or "").strip()
    if len(q) > 100:
        raise BadRequest("검색어는 100자 이하로 써 주세요.")
    if sort not in ("relevance", "recent", "steps"):
        raise BadRequest("sort는 relevance, recent, steps 중 하나예요.")
    if level and level not in LEVELS:
        raise BadRequest("level 값이 올바르지 않아요.")
    if day_part and day_part not in DAY_PARTS:
        raise BadRequest("day_part 값이 올바르지 않아요.")
    if weekend not in ("", "true", "false"):
        raise BadRequest("weekend는 true 또는 false예요.")
    page = max(1, min(int(page), 50))
    size = max(1, min(int(size), 30))

    # 화면에서 고른 조건이 검색어에서 알아들은 조건보다 먼저다(같은 종류면 고른 것만 쓴다)
    plan = understand(q, kst_today())
    if plan.unsupported:
        return {"query": q, "total": 0, "page": page, "size": size, "items": [], "days": [], "understood": [],
                "sort": "recent", "note": f"{plan.unsupported}는 기록에 없어요. 요일, 시간대, 날짜, 걸음 수로 찾아 보세요."}
    if level:
        plan.level = ""
    if day_part:
        plan.day_part = ""
    if weekend:
        plan.weekend = None
    if date_from or date_to:
        plan.date_from = plan.date_to = None
    by = (plan.sort or ("relevance" if plan.rest else "recent")) if sort == "relevance" else sort

    filters: list[dict] = [{"term": {"user_key": user_key}}, *_plan_filters(plan)]
    if level:
        filters.append({"term": {"activity_level": level}})
    if day_part:
        filters.append({"term": {"peak_day_part": day_part}})
    if weekend:
        filters.append({"term": {"is_weekend": weekend == "true"}})
    rng = {}
    if (f := _date(date_from, "date_from")):
        rng["gte"] = f
    if (t := _date(date_to, "date_to")):
        rng["lte"] = t
    if rng:
        filters.append({"range": {"stat_date": rng}})

    must = [{"match": {"text": {"query": plan.rest, "operator": "and"}}}] if plan.rest else [{"match_all": {}}]
    body = {
        "from": (page - 1) * size,
        "size": size,
        "track_total_hits": True,
        "query": {"bool": {"must": must, "filter": filters}},
        "sort": SORTS[by],
        "_source": ["stat_date", "steps", "weekday_name", "is_weekend", "activity_level", "peak_day_part", "peak_hour", "text"],
        "highlight": {
            "pre_tags": ["<em>"], "post_tags": ["</em>"],
            "fields": {"text": {"number_of_fragments": 1, "fragment_size": 120, "no_match_size": 120}},
            # 필드 조건으로 바꾼 말도 문장에서 맞은 자리를 보여 준다
            **({"highlight_query": {"match": {"text": q}}} if q else {}),
        },
        # 달력에 칠할 맞은 날 전부
        "aggs": {"days": {
            "terms": {"field": "stat_date", "format": "yyyy-MM-dd", "size": MAX_DAYS, "order": {"_key": "desc"}},
            "aggs": {"steps": {"max": {"field": "steps"}}},
        }},
    }
    res = _es("POST", f"{settings.ES_INDEX}/_search", body)
    hits = (res.get("hits") or {}).get("hits") or []
    total = ((res.get("hits") or {}).get("total") or {}).get("value", 0)
    items = []
    for h in hits:
        src = h.get("_source") or {}
        hl = ((h.get("highlight") or {}).get("text") or [src.get("text", "")])[0]
        items.append({
            "date": src.get("stat_date"),
            "steps": src.get("steps"),
            "weekday": src.get("weekday_name"),
            "weekend": src.get("is_weekend"),
            "level": src.get("activity_level"),
            "peak_day_part": src.get("peak_day_part"),
            "peak_hour": src.get("peak_hour"),
            "text": src.get("text"),
            "highlight": _safe_highlight(hl),
            "score": round(h["_score"], 3) if h.get("_score") is not None else None,
        })
    buckets = ((res.get("aggregations") or {}).get("days") or {}).get("buckets") or []
    days = [{"date": b.get("key_as_string"), "steps": int((b.get("steps") or {}).get("value") or 0)} for b in buckets]
    note = f"'{plan.rest}'에 맞는 기록이 없어요. 요일, 시간대, 날짜, 걸음 수로 찾아 보세요." if plan.rest and not total else None
    return {"query": q, "total": total, "page": page, "size": size, "items": items, "days": days,
            "understood": plan.labels, "sort": "steps" if by == "steps_asc" else by, "note": note}


_TAG = re.compile(r"</?em>")


def _safe_highlight(fragment: str) -> list[dict]:
    """'<em>' 표시를 [{text, hit}] 조각으로 바꾼다. 프런트는 v-html 없이 그린다."""
    parts, hit, pos = [], False, 0
    for m in _TAG.finditer(fragment or ""):
        if m.start() > pos:
            parts.append({"text": fragment[pos:m.start()], "hit": hit})
        hit = m.group() == "<em>"
        pos = m.end()
    if pos < len(fragment or ""):
        parts.append({"text": fragment[pos:], "hit": hit})
    return parts


def find_days(user_key: str, plan: Plan, limit: int = MAX_DAYS) -> list[dict]:
    """질문의 근거: 알아들은 조건에 맞는 본인 날짜. 최고·최저를 물으면 걸음 순, 아니면 최근 순."""
    must = [{"match": {"text": {"query": plan.rest, "operator": "and"}}}] if plan.rest and not plan.kind else [{"match_all": {}}]
    res = _es("POST", f"{settings.ES_INDEX}/_search", {
        "size": limit,
        "query": {"bool": {"must": must, "filter": [{"term": {"user_key": user_key}}, *_plan_filters(plan)]}},
        "sort": SORTS[plan.sort or "recent"],
        "_source": ["stat_date", "steps", "weekday", "weekday_name", "is_weekend", "activity_level", "peak_day_part", "peak_hour"],
    })
    return [
        {"date": s.get("stat_date"), "weekday": (s.get("weekday_name") or "")[:1], "weekday_no": s.get("weekday"),
         "steps": s.get("steps") or 0, "level": s.get("activity_level"), "weekend": s.get("is_weekend"),
         "peak_day_part": s.get("peak_day_part"), "peak_hour": s.get("peak_hour")}
        for s in (h.get("_source") or {} for h in (res.get("hits") or {}).get("hits") or [])
    ]


def index_stats() -> dict:
    cnt = _es("GET", f"{settings.ES_INDEX}/_count", timeout=3)
    return {"docs": cnt.get("count", 0)}
