"""계정 가명 키(user_key) 만들기.

웹(Django)도 같은 키를 만들어야 하므로 이 파일은 표준 라이브러리만 쓴다. 그대로 복사해 써도 된다.

    user_key = HMAC-SHA256(key = pepper.encode("utf-8"),
                           msg = firebase_uid.encode("utf-8")).hexdigest()

- pepper: 서버 .env 의 INSIGHT_UID_PEPPER 문자열 그대로. hex처럼 보여도 hex 디코딩하지 않고
  문자열의 UTF-8 바이트를 키로 쓴다. 앞뒤 공백도 따로 지우지 않는다.
- firebase_uid: Firebase 로그인 토큰의 uid(sub) 문자열의 UTF-8 바이트.
- 결과: 소문자 hex 64자.
"""

from __future__ import annotations

import hashlib
import hmac
import re

USER_KEY_PATTERN = re.compile(r"^[0-9a-f]{64}$")


def make_user_key(pepper: str, firebase_uid: str) -> str:
    """Firebase UID를 가명 키로 바꾼다. 원문 UID는 어디에도 남기지 않는다."""
    if not pepper:
        raise ValueError("INSIGHT_UID_PEPPER가 비어 있습니다")
    if not firebase_uid:
        raise ValueError("firebase_uid가 비어 있습니다")
    return hmac.new(pepper.encode("utf-8"), firebase_uid.encode("utf-8"), hashlib.sha256).hexdigest()


def is_user_key(value: str) -> bool:
    return bool(USER_KEY_PATTERN.match(value or ""))


class UserKeyer:
    """한 주기 안에서 같은 UID의 키를 다시 계산하지 않도록 메모해 두는 도우미(주기마다 새로 만든다)."""

    def __init__(self, pepper: str) -> None:
        if not pepper:
            raise ValueError("INSIGHT_UID_PEPPER가 비어 있습니다")
        self._pepper = pepper
        self._cache: dict[str, str] = {}

    def __call__(self, firebase_uid: str) -> str:
        key = self._cache.get(firebase_uid)
        if key is None:
            key = make_user_key(self._pepper, firebase_uid)
            self._cache[firebase_uid] = key
        return key
