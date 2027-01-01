"""AI 요약과 Claude API 부르기(F1308). 한도 안에서만 부른다. AI 채팅의 답은 chat_ai.py가 쓴다.

- 요약: 본인 28일 지표와 또래 분포(10명 이상일 때만)를 숫자로만 보내고, 2~3문장 요약을 JSON으로 받는다.
- 한도: 계정당 하루 요약 AI_USER_DAILY_LIMIT번 · AI 채팅 AI_CHAT_USER_DAILY_LIMIT번, 서버 전체 하루 AI_DAILY_CALL_LIMIT번, 월 예산 AI_MONTHLY_BUDGET_USD.
  넘거나 키가 없거나 응답이 실패하면 규칙으로 만든 요약을 돌려준다(화면은 끊기지 않는다).
- 보내는 것: 계정 키·UID·이름 없이 숫자만. 결과는 30일 보관 뒤 지운다(처리방침 4·7항).
"""
from __future__ import annotations

import hashlib
import json
import logging
from dataclasses import dataclass
from datetime import timedelta
from decimal import Decimal

import anthropic
from django.conf import settings
from django.db import transaction
from django.db.models import Sum
from django.utils import timezone

from ..errors import AiLimit
from ..models import AiSummary, AiUsage
from .stats import KST, kst_today

logger = logging.getLogger("insight")

SUMMARY_SYSTEM = """너는 만보기 앱 '댕댕워커즈'의 걸음 통계를 사용자에게 짧게 풀어 주는 도우미야.
받은 숫자만 근거로 한국어 2~3문장을 쓴다. 규칙:
- 존댓말 '~해요'체, 문장마다 50자 안팎. 첫 문장은 또래(앱 사용자 중 28일 동안 7일 이상 걸은 사람) 대비 위치,
  둘째는 요일·주말 차이나 자주 걷는 시간대, 셋째(있으면)는 지난 4주 대비 변화나 가볍게 해 볼 만한 제안.
- peak_day_part는 하루를 나눈 구간 중 합계가 가장 큰 구간, peak_hour는 가장 몰리는 한 시각이라 서로 다를 수 있다. 둘을 한 표현으로 묶지 않는다.
- 또래 값이 없으면 또래 비교는 하지 말고 본인 패턴만 말한다. 없는 숫자를 지어내지 않는다.
- 숫자는 반올림해 읽기 쉽게(예: 약 7,400걸음, 12% 더). 의학적 판단·진단·체중 이야기는 하지 않는다.
- headline은 20자 이내 한 줄 별명처럼(예: '저녁형 꾸준 산책러').
- basis에는 실제로 쓴 입력 키 이름만 넣는다."""

SUMMARY_SCHEMA = {
    "type": "object",
    "properties": {
        "headline": {"type": "string"},
        "lines": {"type": "array", "items": {"type": "string"}},
        "basis": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["headline", "lines", "basis"],
    "additionalProperties": False,
}


# ── 한도 ──────────────────────────────────────────────────────────────


def _month_start():
    now = timezone.now().astimezone(KST)
    return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)


DIARY_KIND_PREFIX = "diary_"  # 산책 일기 도우미의 호출은 어느 키로 불렀든 이 예산·한도에 넣지 않는다


def budget_state() -> dict:
    usage = AiUsage.objects.exclude(kind__startswith=DIARY_KIND_PREFIX)
    spent = usage.filter(created_at__gte=_month_start()).aggregate(s=Sum("cost_usd"))["s"] or Decimal(0)
    today_calls = usage.filter(day=kst_today()).count()
    return {
        "configured": bool(settings.ANTHROPIC_API_KEY),
        "model": settings.AI_MODEL,
        "month_spent_usd": float(round(spent, 4)),
        "month_budget_usd": settings.AI_MONTHLY_BUDGET_USD,
        "today_calls": today_calls,
        "today_call_limit": settings.AI_DAILY_CALL_LIMIT,
    }


def user_calls_today(user_key: str, kind: str = AiSummary.KIND_SUMMARY) -> int:
    start = timezone.now().astimezone(KST).replace(hour=0, minute=0, second=0, microsecond=0)
    return (
        AiSummary.objects.filter(user_key=user_key, kind=kind, created_at__gte=start, model__startswith="claude").count()
    )


def why_not_ai(user_key: str) -> str | None:
    if not settings.ANTHROPIC_API_KEY:
        return "AI 키가 아직 설정되지 않았어요."
    state = budget_state()
    if state["month_spent_usd"] >= settings.AI_MONTHLY_BUDGET_USD:
        return "이번 달 AI 예산을 다 썼어요."
    if state["today_calls"] >= settings.AI_DAILY_CALL_LIMIT:
        return "오늘 서버의 AI 호출 한도를 다 썼어요."
    return None


CACHE_WRITE, CACHE_READ = 1.25, 0.05  # 입력 값에 견준 캐시 쓰기 · 읽기 값(Sonnet 5.5 · 5.6)


def _cost(input_tokens: float, output_tokens: int) -> Decimal:
    usd = (input_tokens * settings.AI_PRICE_INPUT_PER_MTOK + output_tokens * settings.AI_PRICE_OUTPUT_PER_MTOK) / 1_000_000
    return Decimal(str(round(usd, 6)))


def purge_old() -> int:
    """보관 기한(30일)이 지난 AI 결과를 지운다."""
    cutoff = timezone.now() - timedelta(days=settings.AI_SUMMARY_KEEP_DAYS)
    deleted, _ = AiSummary.objects.filter(created_at__lt=cutoff).delete()
    return deleted


# ── Claude 호출 ──────────────────────────────────────────────────────

_client: anthropic.Anthropic | None = None


def _get_client() -> anthropic.Anthropic:
    global _client
    if _client is None:
        _client = anthropic.Anthropic(
            api_key=settings.ANTHROPIC_API_KEY,
            timeout=settings.AI_TIMEOUT_SECONDS,
            max_retries=1,
        )
    return _client


class AiCallFailed(Exception):
    pass


@dataclass
class Reply:
    data: dict  # 형식대로 받은 JSON. 도구를 부른 답이면 비어 있다
    calls: list  # 도구 부르기(tool_use 블록)
    content: list  # 받은 블록 그대로. 이어 물을 때 고치지 않고 돌려준다
    in_tok: int = 0
    out_tok: int = 0
    model: str = ""


def send(kind: str, model: str, effort: str, system: str, messages: list, schema: dict, max_tokens: int,
         timeout: float | None = None, tools: list | None = None, last: bool = False) -> Reply:
    """Claude에 한 번 묻는다. tools를 주면 도구를 부를 수 있고, last면 더 부르지 않고 답하게 한다."""
    more = {"tools": tools, "tool_choice": {"type": "none" if last else "auto"}} if tools else {}
    client = _get_client()
    try:
        response = (client.with_options(timeout=timeout, max_retries=0) if timeout else client).beta.messages.create(
            model=model,
            max_tokens=max_tokens,
            system=system,
            messages=messages,
            output_config={"effort": effort, "format": {"type": "json_schema", "schema": schema}},
            # 안전 분류기가 거절하면 서버가 같은 요청을 대체 모델로 다시 돌린다.
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            **more,
        )
    except anthropic.RateLimitError as exc:
        raise AiCallFailed("rate_limited") from exc
    except anthropic.APIStatusError as exc:
        raise AiCallFailed(f"status_{exc.status_code}") from exc
    except anthropic.APIConnectionError as exc:  # 시간 초과 포함
        raise AiCallFailed("connection") from exc

    usage = response.usage
    fresh, wrote, read = (int(getattr(usage, k, 0) or 0) for k in ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"))
    out_tok = int(getattr(usage, "output_tokens", 0) or 0)
    ok = response.stop_reason in ("end_turn", "tool_use")
    AiUsage.objects.create(
        day=kst_today(), kind=kind, model=str(response.model)[:64], input_tokens=fresh + wrote + read, output_tokens=out_tok,
        cost_usd=_cost(fresh + wrote * CACHE_WRITE + read * CACHE_READ, out_tok), ok=ok,
    )
    if not ok:
        raise AiCallFailed(f"stop_{response.stop_reason}")
    reply = Reply({}, [b for b in response.content if getattr(b, "type", "") == "tool_use"], response.content, fresh + wrote + read, out_tok, str(response.model))
    if reply.calls:
        return reply
    text = next((b.text for b in response.content if getattr(b, "type", "") == "text"), None)
    if not text:
        raise AiCallFailed("empty")
    try:
        reply.data = json.loads(text)
    except json.JSONDecodeError as exc:
        raise AiCallFailed("bad_json") from exc
    return reply


def _call(kind: str, system: str, payload: dict, schema: dict, max_tokens: int) -> tuple[dict, int, int, str]:
    """요약처럼 한 번에 끝나는 물음 → (JSON 결과, 입력 토큰, 출력 토큰, 응답 모델). 짧은 글이라 노력 수준을 낮춘다(생각 토큰·지연을 줄임)."""
    got = send(kind, settings.AI_MODEL, "low", system, [{"role": "user", "content": json.dumps(payload, ensure_ascii=False)}], schema, max_tokens)
    return got.data, got.in_tok, got.out_tok, got.model


# ── 요약 ─────────────────────────────────────────────────────────────


def summary_input(ov: dict) -> dict:
    """AI에 보내는 숫자(계정 식별 정보 없음)."""
    me = ov["me"]
    peers = ov.get("peers")
    keys = [
        "window_start", "window_end", "active_days", "avg_steps", "weekday_avg", "weekend_avg",
        "weekend_vs_weekday_pct", "peak_hour", "peak_day_part", "best_date", "best_steps", "prev_avg_steps",
        "change_pct", "percentile", "vs_peer_pct", "streak_days",
    ]
    data = {k: me.get(k) for k in keys}
    if peers:
        data["peers"] = {k: peers.get(k) for k in ("peers", "avg_steps", "p25", "p50", "p75", "weekday_avg", "weekend_avg", "peak_hour")}
    hourly = ov.get("hourly") or []
    if hourly:
        top = sorted(hourly, key=lambda h: -h["avg_steps"])[:3]
        data["top_hours"] = [h["hour"] for h in top if h["avg_steps"] > 0]
    return data


def rule_summary(data: dict) -> dict:
    """AI 없이 같은 숫자로 만든 요약(한도 초과·키 없음·실패 때)."""
    lines = []
    avg = data.get("avg_steps")
    pct, vs = data.get("percentile"), data.get("vs_peer_pct")
    if avg:
        if pct is not None and vs is not None:
            side = "많이" if vs >= 0 else "적게"
            lines.append(f"최근 4주 하루 평균 약 {avg:,}걸음으로, 또래보다 {abs(vs)}% {side} 걸었어요(상위 {max(1, round(100 - pct))}%).")
        else:
            lines.append(f"최근 4주 동안 {data.get('active_days', 0)}일 걸었고, 하루 평균 약 {avg:,}걸음이에요.")
    wvw = data.get("weekend_vs_weekday_pct")
    part = data.get("peak_day_part")
    if wvw is not None and abs(wvw) >= 5:
        lines.append(f"주말에는 평일보다 {abs(wvw)}% {'더' if wvw > 0 else '덜'} 걷는 편이고, 주로 {part or '낮'}에 걸어요.")
    elif part:
        lines.append(f"평일과 주말 걸음이 비슷하고, 주로 {part}에 걸어요." if wvw is not None else f"주로 {part}에 걸어요.")
    change = data.get("change_pct")
    if change is not None and abs(change) >= 5:
        lines.append(f"지난 4주보다 {abs(change)}% {'늘었어요' if change > 0 else '줄었어요'}.")
    headline = f"{part}형 산책러" if part else "꾸준한 산책러"
    return {"headline": headline, "lines": lines[:3] or ["아직 요약할 기록이 부족해요."], "basis": []}


def _clean_summary(data: dict) -> dict:
    lines = [str(x).strip()[:120] for x in (data.get("lines") or []) if str(x).strip()][:3]
    return {
        "headline": str(data.get("headline") or "").strip()[:30],
        "lines": lines,
        "basis": [str(x)[:40] for x in (data.get("basis") or [])][:12],
    }


def input_digest(data: dict) -> str:
    return hashlib.sha256(json.dumps(data, sort_keys=True, default=str).encode()).hexdigest()


def available(user_key: str) -> bool:
    """지금 AI로 새 요약을 만들 수 있는가(키·예산·한도). 못 쓰면 화면이 버튼과 남은 횟수를 숨긴다."""
    return why_not_ai(user_key) is None


def current_summary(user_key: str, ov: dict) -> dict:
    """들어오자마자 보여 줄 요약. 지금 숫자로 만든 AI 요약이 있으면 그것, 없으면 같은 숫자의 규칙 요약."""
    data = summary_input(ov)
    row = (
        AiSummary.objects.filter(user_key=user_key, kind=AiSummary.KIND_SUMMARY, input_hash=input_digest(data))
        .order_by("-created_at").first()
    )
    if row:
        return {"source": "cache", "summary": row.result, "created_at": row.created_at.isoformat(), "model": row.model}
    return {"source": "rule", "summary": rule_summary(data), "created_at": None, "model": None}


def summarize(user_key: str, ov: dict, force: bool = False) -> dict:
    """{"source": "ai"|"rule"|"cache", "summary": {...}, "note": str|None, "remaining": int}"""
    data = summary_input(ov)
    digest = input_digest(data)
    purge_old()
    used = user_calls_today(user_key)
    remaining = max(0, settings.AI_USER_DAILY_LIMIT - used)
    cached = (
        AiSummary.objects.filter(user_key=user_key, kind=AiSummary.KIND_SUMMARY, input_hash=digest)
        .order_by("-created_at").first()
    )
    if cached and not force:
        return {"source": "cache", "summary": cached.result, "note": None, "remaining": remaining,
                "created_at": cached.created_at.isoformat(), "model": cached.model}
    reason = why_not_ai(user_key)
    if reason is None and remaining <= 0:
        if cached:
            return {"source": "cache", "summary": cached.result, "note": AiLimit.default_message,
                    "remaining": 0, "created_at": cached.created_at.isoformat(), "model": cached.model}
        return {"source": "rule", "summary": rule_summary(data), "note": AiLimit.default_message, "remaining": 0}
    if reason is not None:
        return {"source": "rule", "summary": rule_summary(data), "note": reason, "remaining": remaining}
    try:
        raw, in_tok, out_tok, model = _call("summary", SUMMARY_SYSTEM, data, SUMMARY_SCHEMA, max_tokens=2000)
        result = _clean_summary(raw)
        if not result["lines"]:
            raise AiCallFailed("no_lines")
    except AiCallFailed as exc:
        logger.warning("ai summary failed: %s", exc)
        return {"source": "rule", "summary": rule_summary(data), "note": "AI 응답을 받지 못해 기본 요약을 보여 드려요.",
                "remaining": remaining}
    with transaction.atomic():
        row = AiSummary.objects.create(
            user_key=user_key, kind=AiSummary.KIND_SUMMARY, basis_date=kst_today(), input_hash=digest,
            result=result, model=model[:64], input_tokens=in_tok, output_tokens=out_tok,
        )
    return {"source": "ai", "summary": result, "note": None, "remaining": max(0, remaining - 1),
            "created_at": row.created_at.isoformat(), "model": row.model}


# ── AI 채팅(chat_ai.py)이 쓰는 한도 ──────────────────────────────────


def chat_left(user_key: str) -> bool:
    return user_calls_today(user_key, AiSummary.KIND_ASK) < settings.AI_CHAT_USER_DAILY_LIMIT
