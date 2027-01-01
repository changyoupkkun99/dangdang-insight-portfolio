"""공통 오류 응답: {"error": {"code": ..., "message": ...}}

명세의 code(400·404·503)는 bad_request, not_found, search_unavailable,
storage_unavailable, ai_unavailable 이고, 로그인이 필요하면 401 unauthorized,
AI 사용 한도는 429 ai_limit, 계정 대조가 멈췄을 때는 503 sync_stale 이다. 명세 밖 상태(405·500)도 같은 모양으로 감싸
DRF 기본 모양({"detail": ...})이나 스택이 새어 나가지 않게 한다.
"""
import logging

from django.http import JsonResponse
from rest_framework import exceptions, status
from rest_framework.response import Response

logger = logging.getLogger("insight")


class ApiError(Exception):
    status_code = status.HTTP_400_BAD_REQUEST
    code = "bad_request"
    default_message = "잘못된 요청입니다."

    def __init__(self, message: str | None = None):
        self.message = message or self.default_message
        super().__init__(self.message)


class BadRequest(ApiError):
    pass


class Unauthorized(ApiError):
    status_code = status.HTTP_401_UNAUTHORIZED
    code = "unauthorized"
    default_message = "로그인이 필요해요."


class NotFound(ApiError):
    status_code = status.HTTP_404_NOT_FOUND
    code = "not_found"
    default_message = "데이터를 찾을 수 없습니다."


class SearchUnavailable(ApiError):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    code = "search_unavailable"
    default_message = "검색 서버가 응답하지 않습니다."


class StorageUnavailable(ApiError):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    code = "storage_unavailable"
    default_message = "집계 저장소(HDFS)를 읽지 못했습니다."


class AiUnavailable(ApiError):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    code = "ai_unavailable"
    default_message = "AI 응답을 받지 못했습니다."


class PipelineUnavailable(ApiError):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    code = "pipeline_unavailable"
    default_message = "파이프라인 저장소를 읽지 못했습니다."


class SyncStale(ApiError):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    code = "sync_stale"
    default_message = "계정 동기화가 멈춰 있어 잠시 개인 통계를 보여 드릴 수 없어요."


class AiLimit(ApiError):
    status_code = status.HTTP_429_TOO_MANY_REQUESTS
    code = "ai_limit"
    default_message = "오늘 AI 요약을 모두 썼어요. 내일 다시 해 주세요."


def error_body(code: str, message: str) -> dict:
    return {"error": {"code": code, "message": message}}


def api_exception_handler(exc, context):
    """DRF 예외 처리기. 모든 예외를 공통 오류 모양으로 바꾼다."""
    if isinstance(exc, ApiError):
        headers = {"WWW-Authenticate": "Bearer"} if exc.status_code == 401 else None
        return Response(error_body(exc.code, exc.message), status=exc.status_code, headers=headers)
    if isinstance(exc, (exceptions.NotAuthenticated, exceptions.AuthenticationFailed)):
        return Response(error_body("unauthorized", "로그인이 필요해요."), status=401,
                        headers={"WWW-Authenticate": "Bearer"})
    if isinstance(exc, (exceptions.NotFound,)):
        return Response(error_body("not_found", "데이터를 찾을 수 없습니다."), status=404)
    if isinstance(exc, exceptions.MethodNotAllowed):
        return Response(
            error_body("method_not_allowed", "허용되지 않는 메서드입니다."),
            status=405,
            headers={"Allow": ", ".join(context["view"].allowed_methods)}
            if context.get("view") is not None
            else None,
        )
    if isinstance(exc, exceptions.Throttled):
        return Response(
            error_body("too_many_requests", "요청이 너무 많습니다. 잠시 뒤 다시 시도하세요."),
            status=429,
        )
    if isinstance(exc, exceptions.ParseError):
        return Response(error_body("bad_request", "요청 본문이 올바른 JSON이 아닙니다."), status=400)
    if isinstance(exc, exceptions.UnsupportedMediaType):
        return Response(
            error_body("bad_request", "요청 본문은 application/json 이어야 합니다."), status=400
        )
    if isinstance(exc, exceptions.APIException):
        code = "bad_request" if exc.status_code < 500 else "internal_error"
        message = "잘못된 요청입니다." if exc.status_code < 500 else "서버 내부 오류가 발생했습니다."
        return Response(error_body(code, message), status=exc.status_code)
    # 예상하지 못한 예외: 로그에만 남기고 스택은 응답에 넣지 않는다.
    logger.exception("unhandled error in %s", context.get("view"))
    return Response(error_body("internal_error", "서버 내부 오류가 발생했습니다."), status=500)


def json_handler404(request, exception=None):
    return JsonResponse(
        error_body("not_found", "요청한 경로를 찾을 수 없습니다."),
        status=404,
        json_dumps_params={"ensure_ascii": False},
    )


def json_handler500(request):
    return JsonResponse(
        error_body("internal_error", "서버 내부 오류가 발생했습니다."),
        status=500,
        json_dumps_params={"ensure_ascii": False},
    )
