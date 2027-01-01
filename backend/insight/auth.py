"""앱과 같은 Firebase 계정(Google·Apple)으로 로그인한 사용자를 알아본다.

브라우저의 Firebase JS SDK가 준 ID 토큰을 `Authorization: Bearer <토큰>`으로 받아
Google 공개키로 서명·만료·발급처(프로젝트)를 검증한다. 토큰 속 UID는 요청을 처리하는 동안만
메모리에 두고, 파이프라인 표를 찾을 때는 수집기와 같은 방식으로 만든 가명 키(user_key)만 쓴다.
"""
from __future__ import annotations

import hashlib
import hmac
import logging
from dataclasses import dataclass

import cachecontrol
import google.auth.transport.requests
import requests
from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from google.oauth2 import id_token
from rest_framework import authentication

from .errors import Unauthorized

logger = logging.getLogger("insight")

# 공개키(Google x509 인증서) 응답을 Cache-Control 동안 재사용한다.
_session = cachecontrol.CacheControl(requests.Session())
_google_request = google.auth.transport.requests.Request(session=_session)


def user_key_for(uid: str, pepper: str | None = None) -> str:
    """HMAC-SHA256(key=pepper의 UTF-8 바이트, msg=UID의 UTF-8 바이트)의 소문자 hex 64자.

    수집기(pipeline/collector)와 같은 계산이어야 한다. 규약: docs/contract/pipeline-contract.md 1절.
    """
    secret = pepper if pepper is not None else settings.INSIGHT_UID_PEPPER
    if not secret:
        raise ImproperlyConfigured("INSIGHT_UID_PEPPER 환경변수가 필요합니다.")
    key = secret.encode("utf-8")
    return hmac.new(key, uid.encode("utf-8"), hashlib.sha256).hexdigest()


@dataclass(frozen=True)
class InsightUser:
    """로그인한 사용자. uid 는 Firestore를 읽을 때만 쓰고 저장하지 않는다."""

    uid: str
    user_key: str
    provider: str  # google.com | apple.com
    id_token: str  # 같은 요청 안에서 본인 Firestore 기록을 읽을 때만 쓴다
    display_name: str = ""

    @property
    def is_authenticated(self) -> bool:  # DRF 권한 검사용
        return True

    def __repr__(self) -> str:  # 로그에 UID·토큰이 찍히지 않게
        return f"InsightUser(key={self.user_key[:8]}…, provider={self.provider})"


def verify_firebase_token(token: str) -> dict:
    """서명·만료·aud/iss를 확인한 토큰 내용. 실패하면 Unauthorized."""
    try:
        claims = id_token.verify_firebase_token(
            token, _google_request, audience=settings.FIREBASE_PROJECT_ID, clock_skew_in_seconds=10
        )
    except Exception as exc:  # 만료·서명 오류·형식 오류·공개키 조회 실패
        logger.info("firebase token rejected: %s", type(exc).__name__)
        raise Unauthorized("로그인이 만료됐어요. 다시 로그인해 주세요.") from None
    if not claims or not claims.get("sub"):
        raise Unauthorized()
    return claims


class FirebaseAuthentication(authentication.BaseAuthentication):
    keyword = "Bearer"

    def authenticate(self, request):
        header = request.META.get("HTTP_AUTHORIZATION", "")
        if not header:
            return None
        parts = header.split()
        if len(parts) != 2 or parts[0] != self.keyword or len(parts[1]) > 4096:
            raise Unauthorized("로그인 정보 형식이 올바르지 않아요.")
        token = parts[1]
        claims = verify_firebase_token(token)
        provider = (claims.get("firebase") or {}).get("sign_in_provider", "")
        if provider not in ("google.com", "apple.com"):
            raise Unauthorized("Google 또는 Apple 계정으로 로그인해 주세요.")
        uid = claims["sub"]
        user = InsightUser(
            uid=uid,
            user_key=user_key_for(uid),
            provider=provider,
            id_token=token,
            display_name=(claims.get("name") or "")[:40],
        )
        return (user, None)

    def authenticate_header(self, request):
        return self.keyword
