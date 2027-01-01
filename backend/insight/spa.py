"""프런트 빌드 결과(frontend/dist)의 index.html 을 돌려주는 SPA catch-all.

정적 파일(/assets/… 등)은 WhiteNoise(WHITENOISE_ROOT)가 먼저 처리한다.
dist 가 없으면 안내 문구만 돌려주고 API 는 그대로 동작한다.
"""
from django.conf import settings
from django.http import HttpResponse, HttpResponseNotFound


def index(request, *args, **kwargs):
    index_file = settings.FRONTEND_DIST / "index.html"
    if not index_file.is_file():
        return HttpResponseNotFound(
            "프런트엔드 빌드(frontend/dist)가 없습니다. API는 /api/ 에서 동작합니다.",
            content_type="text/plain; charset=utf-8",
        )
    response = HttpResponse(index_file.read_bytes(), content_type="text/html; charset=utf-8")
    response["Cache-Control"] = "no-cache"
    return response
