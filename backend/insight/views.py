"""JSON API (F1309). 파이프라인 표는 읽기만 한다.

로그인(Firebase ID 토큰)이 필요한 /api/me/… 는 본인 user_key로만 조회한다.
"""
from __future__ import annotations

from django.conf import settings
from django.db import DatabaseError, connection
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .errors import BadRequest, NotFound
from .services import ai, buddy, chat, diary_ai, pets, pipeline, search, stats

HISTORY_MAX = 30  # AI 채팅에서 이어 묻는 말을 알아들으려고 되짚는 앞 대화 수


@api_view(["GET"])
def health(request):
    """DB 연결과, 지금 도는 웹 이미지가 어느 커밋으로 만들어졌는지(자동 배포가 남기는 backend/.build-commit)."""
    try:
        with connection.cursor() as cur:
            cur.execute("SELECT 1")
        db = "ok"
    except DatabaseError:
        db = "down"
    return Response(
        {"status": "ok" if db == "ok" else "degraded", "db": db, "commit": _build_commit()},
        status=200 if db == "ok" else 503,
    )


def _build_commit() -> str | None:
    try:
        value = (settings.BASE_DIR / ".build-commit").read_text().strip()
    except OSError:
        return None
    return value[:12] if value.isalnum() else None


@api_view(["GET"])
def config(request):
    """프런트가 Firebase 로그인 창을 띄우는 데 필요한 공개 값(웹 API 키는 공개용 식별자다)."""
    return Response({
        "firebase": settings.FIREBASE_WEB_CONFIG,
        "providers": ["google.com", "apple.com"],
        "ai": {"model": settings.AI_MODEL, "user_daily_limit": settings.AI_USER_DAILY_LIMIT},
        # 산책 일기 AI 도우미를 쓸 수 있는지(GMS · Claude 키 중 하나라도 있는지). 없으면 화면이 AI 안내와 동의를 보이지 않는다.
        "diary_ai": diary_ai.available(),
        "privacy_url": "https://undernation.github.io/",
    })


def _require_walker(user) -> None:
    stats.require_fresh_sync()
    if not stats.walker_exists(user.user_key):
        raise NotFound("이 계정의 걸음 기록이 아직 없어요. 댕댕워커즈 앱에서 걸음을 올린 뒤 다시 와 주세요.")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def me(request):
    user = request.user
    sync = stats.sync_state()
    has_walker = False if sync["stale"] else stats.walker_exists(user.user_key)
    return Response({
        "provider": user.provider,
        "display_name": user.display_name,
        "has_data": has_walker,
        "sync": sync,
        "ai_available": ai.available(user.user_key),
        "ai_remaining": max(0, settings.AI_USER_DAILY_LIMIT - ai.user_calls_today(user.user_key)),
    })


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def overview(request):
    _require_walker(request.user)
    data = stats.overview(request.user.user_key)
    if not data.get("has_data"):
        raise NotFound("최근 걸음 기록이 아직 없어요.")
    data["latest_summary"] = ai.current_summary(request.user.user_key, data)
    return Response(data)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def buddies(request):
    stats.require_fresh_sync()
    user = request.user
    return Response(buddy.favorite_buddies(user.uid, user.user_key, user.id_token))


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def my_pets(request):
    """내 펫들(산책 일기): 앱 Firestore 본인 기록만 읽으므로 파이프라인 동기화와 상관없이 답한다."""
    user = request.user
    return Response(pets.my_pets(user.uid, user.user_key, user.id_token))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def summary(request):
    _require_walker(request.user)
    force = bool((request.data or {}).get("force"))
    ov = stats.overview(request.user.user_key)
    if not ov.get("has_data"):
        raise NotFound("요약할 걸음 기록이 아직 없어요.")
    return Response(ai.summarize(request.user.user_key, ov, force=force))


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def search_view(request):
    _require_walker(request.user)
    p = request.query_params
    try:
        page = int(p.get("page", "1"))
        size = int(p.get("size", "10"))
    except ValueError:
        raise BadRequest("page와 size는 숫자예요.") from None
    return Response(search.search(
        request.user.user_key, p.get("q", ""), level=p.get("level", ""), day_part=p.get("day_part", ""),
        weekend=p.get("weekend", ""), date_from=p.get("date_from", ""), date_to=p.get("date_to", ""),
        sort=p.get("sort", "relevance"), page=page, size=size,
    ))


def _said(item) -> tuple[str, str]:
    """앞에서 주고받은 말 하나: "질문" 또는 {"q": 질문, "a": 답}"""
    q, a = (item, "") if isinstance(item, str) else (item.get("q"), item.get("a") or "") if isinstance(item, dict) else (None, "")
    if not isinstance(q, str) or not isinstance(a, str) or len(q) > 200:
        raise BadRequest("history는 앞에서 주고받은 말의 목록이에요. 질문은 200자 이하예요.")
    return q, a[:1000]


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def ask(request):
    """AI 채팅(services/chat.py). 대화는 서버에 두지 않고, 화면이 앞에서 주고받은 말(history)을 함께 보낸다."""
    _require_walker(request.user)
    body = request.data if isinstance(request.data, dict) else {}
    question = str(body.get("question", "")).strip()
    if not question:
        raise BadRequest("질문을 써 주세요.")
    if len(question) > 200:
        raise BadRequest("질문은 200자 이하로 써 주세요.")
    history = body.get("history") or []
    if not isinstance(history, list):
        raise BadRequest("history는 앞에서 주고받은 말의 목록이에요.")
    return Response(chat.reply(request.user, question, [_said(h) for h in history[-HISTORY_MAX:]]))


# ── 산책 일기 AI 도우미(services/diary_ai.py) ────────────────────────────
# 장소가 들어가는 것은 파일을 고를 때의 선택 동의(consent: true)가 있을 때만 받는다. 묻기와 일기 글은 scope(app · place)로 나눈다
# (diary_ai.clean_scope). 요청 본문은 저장하지도, 로그에 남기지도 않는다.


def _diary_body(request) -> dict:
    data = request.data if isinstance(request.data, dict) else {}
    if data.get("consent") is not True:
        raise BadRequest("AI로 보내도 된다는 선택 동의(consent)가 필요해요.")
    return data


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def diary_place_names(request):
    cells = diary_ai.clean_cells(_diary_body(request).get("cells"))
    return Response(diary_ai.place_names(request.user.user_key, cells))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def diary_pet_pose(request):
    scenes = diary_ai.clean_scenes(_diary_body(request).get("scenes"))
    return Response(diary_ai.pet_pose(request.user.user_key, scenes))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def diary_ask(request):
    req = diary_ai.clean_ask(request.data if isinstance(request.data, dict) else {})
    return Response(diary_ai.ask(request.user.user_key, req))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def diary_write(request):
    req = diary_ai.clean_write(request.data if isinstance(request.data, dict) else {})
    return Response(diary_ai.write(request.user.user_key, req))


@api_view(["GET"])
def pipeline_status(request):
    data = dict(pipeline.status())
    try:
        data["ai"] = ai.budget_state()
        data["sync"] = stats.sync_state()
    except Exception:  # DB가 멈춰도 단계 현황은 보여 준다
        data["ai"], data["sync"] = None, None
    return Response(data)


@api_view(["GET", "POST", "PUT", "PATCH", "DELETE"])
def api_not_found(request, rest=""):
    raise NotFound("요청한 API 경로가 없어요.")
