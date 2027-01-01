"""내 펫들: 앱 도감과 같은 펫 목록(가진 펫·아직 없는 펫), 데리고 다니는 펫, 날짜마다 같이 걸은 펫과 걸음(하루 합계·시간대), 앱 닉네임.

입력은 로그인한 사용자 본인의 Firestore 기록이다(규칙상 본인만, 사용자 토큰으로 읽는다).
- users/{uid}/profile/game_state: ownedCharacterIds, 예전 ownedPuppyIndexes(0~3), companionId, companionIndex …
  가진 펫과 데리고 다니는 펫은 앱 GameProfile.fromJson과 같은 규칙으로 정한다(모찌는 늘 가진 것으로 본다).
- companionDays, stepCanonicalDays: 최애 계산(buddy.py)과 같은 기록. 15분 칸마다 걸음을 그때 고른 펫에게 주고,
  날짜(KST)마다 걸음을 가장 많이 같이 한 펫을 그날의 펫으로 본다.
  날짜별 걸음 합계와 시간대(0~23시) 걸음은 펫을 고른 표시와 상관없이 모든 칸을 더한다.
- friendProfiles/{uid}(users/ 아래가 아닌 최상위 컬렉션): 앱에서 정한 nickname. 본인 문서만 읽고, 없거나 못 읽으면 null로 둔다.
펫 목록과 순서는 앱 서버 그림 목록을 따른다: catalog.json(기본 넷) + art-v1.json의 adaptiveCompanions
(앱 ResolvedCharacterCatalog.entries와 같이 켜진 펫 + 가진 펫, displayOrder 순서).
계산은 메모리에서만 하고 결과는 짧게(10분) 캐시한다. 서버에 저장하지 않는다.
"""
from __future__ import annotations

import logging
import re
from datetime import datetime
from zoneinfo import ZoneInfo

import requests
from django.conf import settings
from django.core.cache import cache

from . import buddy

logger = logging.getLogger("insight")

KST = ZoneInfo("Asia/Seoul")
CATALOG_URL = "https://dangdang-characters.web.app/catalog.json"
LEGACY_IDS = ("mochi", "dino", "lumi", "yopi")  # 앱 CharacterIdentity.ids: 예전 번호 0~3
# catalog.json을 못 받을 때 쓰는 기본 넷의 도감 순서(앱에 들어 있는 목록과 같음)
BUILTIN_ORDER = {"mochi": 0, "dino": 1, "yopi": 2, "lumi": 3}
INT_MAX = 2**31 - 1
NICKNAME_MAX = 20  # 앱 닉네임은 12자까지다. 뜻밖에 긴 값이 와도 화면 한 줄을 넘지 않게 자른다
HEX_RE = re.compile(r"[0-9a-fA-F]+")
DEC_RE = re.compile(r"[+-]?[0-9]+")


# ── 가진 펫·데리고 다니는 펫(GameProfile.fromJson) ─────────────────────


def _is_num(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def _integer(v) -> int | None:
    """앱 integer(): 글자가 아닌 정수만(1.0 같은 소수는 받지 않는다)."""
    return v if isinstance(v, int) and not isinstance(v, bool) else None


def _timestamp(v) -> int:
    n = _integer(v)
    return n if n is not None and n >= 0 else 0


def _legacy_index(v) -> int | None:
    """예전 번호(0~3). 앱 legacyIndexText처럼 숫자 글자·16진수(0x…)·부호도 읽는다."""
    if isinstance(v, bool) or not isinstance(v, (str, int)):
        return None
    text = str(v).strip()
    unsigned = text[1:] if text.startswith("-") else text
    unsigned = unsigned[1:] if unsigned.startswith("+") else unsigned
    if unsigned[:2].lower() == "0x":
        if not HEX_RE.fullmatch(unsigned[2:]):
            return None
        number = int(unsigned[2:], 16) * (-1 if text.startswith("-") else 1)
    elif DEC_RE.fullmatch(text):
        number = int(text)
    else:
        return None
    return number if 0 <= number <= 3 else None


def _numeric_equal(a, b) -> bool:
    if a is None and b is None:
        return True
    if a == b and type(a) is type(b):
        return True
    return _is_num(a) and _is_num(b) and float(a) == float(b)


def owned_and_companion(profile: dict | None) -> tuple[set[str], str]:
    """game_state 필드 → (가진 펫 id들, 데리고 다니는 펫 id)."""
    values = profile or {}
    legacy = {0}
    puppies = values.get("ownedPuppyIndexes")
    if isinstance(puppies, list):
        for v in puppies:
            i = _legacy_index(v)
            if i is not None:
                legacy.add(i)
    ids = {LEGACY_IDS[i] for i in legacy}
    owned_ids = values.get("ownedCharacterIds")
    if isinstance(owned_ids, list):
        ids.update(v for v in owned_ids if isinstance(v, str) and buddy.ID_RE.match(v))

    companion = _timestamp(values.get("companionIndex"))
    legacy_id = LEGACY_IDS[companion] if companion <= INT_MAX and companion < len(LEGACY_IDS) else "mochi"
    legacy_at = _timestamp(values.get("companionChangedAt"))
    cid = values.get("companionId")
    canonical = cid if isinstance(cid, str) and buddy.ID_RE.match(cid) and cid in ids else None
    canonical_at = _timestamp(values.get("companionIdChangedAt"))
    if canonical is not None:
        mirror = values.get("companionLegacyMirrorIndex")
        if mirror is None:
            mirror = LEGACY_IDS.index(canonical) if canonical in LEGACY_IDS else 0
        mirror_at = _timestamp(values.get("companionLegacyMirrorChangedAt"))
        # 예전 앱이 나중에 바꾼 번호가 있으면 그쪽을 따른다(앱과 같은 조건)
        if (legacy_at > canonical_at and legacy_at > mirror_at and not _numeric_equal(companion, mirror)
                and 0 <= companion <= 3 and legacy_id in ids
                and (canonical in LEGACY_IDS or companion != 0)):
            canonical = legacy_id
    if canonical is None:
        canonical = legacy_id if legacy_id in ids else "mochi"
    return ids, canonical


# ── 날짜마다 같이 걸은 펫 ───────────────────────────────────────────


def daily_pets(marks: list[buddy.Mark], quarters: dict[int, int]) -> dict[str, str]:
    """buddy.walk_totals와 같은 규칙으로 칸별 걸음을 펫에게 주고, 날짜(KST)마다 가장 많이 같이 걸은 펫.
    같으면 id 순서로 고정."""
    if not marks:
        return {}
    ordered = sorted(marks, key=lambda m: m.at_ms)
    per_day: dict[str, dict[str, int]] = {}
    idx = -1
    for start in sorted(quarters):
        steps = quarters[start]
        if steps <= 0:
            continue
        end = start + buddy.QUARTER_MS
        while idx + 1 < len(ordered) and ordered[idx + 1].at_ms < end:
            idx += 1
        if idx < 0:
            continue  # 첫 표시 전
        day = datetime.fromtimestamp(start / 1000, tz=KST).date().isoformat()
        totals = per_day.setdefault(day, {})
        pet = ordered[idx].buddy
        totals[pet] = totals.get(pet, 0) + steps
    return {day: min(t.items(), key=lambda kv: (-kv[1], kv[0]))[0] for day, t in sorted(per_day.items())}


def daily_hours(quarters: dict[int, int]) -> dict[str, list[int]]:
    """칸별 걸음 → 날짜(칸 시작 시각의 KST)별 0~23시 걸음 24칸. 걸음 칸이 없는 날은 넣지 않는다(0이 아니라 모르는 날)."""
    days: dict[str, list[int]] = {}
    for start, steps in quarters.items():
        if steps <= 0:
            continue
        try:
            at = datetime.fromtimestamp(start / 1000, tz=KST)
        except (ValueError, OverflowError, OSError):
            continue  # 날짜로 읽을 수 없는 칸
        days.setdefault(at.date().isoformat(), [0] * 24)[at.hour] += steps
    return dict(sorted(days.items()))


def daily_steps(quarters: dict[int, int]) -> dict[str, int]:
    """날짜별 걸음 합계. 시간대 걸음을 더한 값이라 둘은 늘 같다."""
    return {day: sum(hours) for day, hours in daily_hours(quarters).items()}


# ── 도감 목록 ───────────────────────────────────────────────────────


def _entries(raw: object) -> list[dict]:
    out = []
    for c in raw if isinstance(raw, list) else []:
        if not isinstance(c, dict):
            continue
        cid, order, enabled = c.get("id"), c.get("displayOrder"), c.get("enabled")
        if isinstance(cid, str) and buddy.ID_RE.match(cid) and _integer(order) is not None and isinstance(enabled, bool):
            out.append({"id": cid, "order": order, "enabled": enabled})
    return out


def roster_from(catalog: dict | None, art: dict) -> list[dict]:
    """기본 목록(catalog.json) + 그림 서버의 추가 펫(adaptiveCompanions). 추가 펫이 같은 id를 덮는다."""
    adaptive = _entries(((art or {}).get("adaptiveCompanions") or {}).get("characters"))
    base = _entries((catalog or {}).get("characters"))
    if not base:
        base = [{"id": cid, "order": order, "enabled": True} for cid, order in BUILTIN_ORDER.items()]
    manual = {c["id"] for c in adaptive}
    return [c for c in base if c["id"] not in manual] + adaptive


def _roster(session: requests.Session) -> list[dict] | None:
    """도감 목록. 1시간 캐시. 그림 서버 목록(art-v1.json)을 못 받으면 None."""
    cached = cache.get("insight:pet-roster")
    if cached is not None:
        return cached
    try:
        resp = session.get(buddy.ART_URL, timeout=6)
        resp.raise_for_status()
        art = resp.json()
    except Exception as exc:
        logger.warning("pet roster unavailable: %s", type(exc).__name__)
        return None
    catalog = None
    try:
        resp = session.get(CATALOG_URL, timeout=6)
        resp.raise_for_status()
        catalog = resp.json()
    except Exception as exc:
        logger.warning("character catalog unavailable, using built-in order: %s", type(exc).__name__)
    roster = roster_from(catalog, art)
    cache.set("insight:pet-roster", roster, 3600 if catalog else 300)
    return roster


def pet_list(roster: list[dict], owned: set[str], names: dict) -> list[dict]:
    """앱 entries(owned): 켜진 펫 + 가진 펫, displayOrder·id 순서. 아직 없는 펫은 이름을 주지 않는다(도감의 ???)."""
    rows = sorted((c for c in roster if c["enabled"] or c["id"] in owned), key=lambda c: (c["order"], c["id"]))
    out = []
    for c in rows:
        meta = names.get(c["id"], {})
        mine = c["id"] in owned
        out.append({
            "id": c["id"],
            "name": (meta.get("name") or c["id"]) if mine else None,
            "owned": mine,
            "portrait": meta.get("portrait"),
        })
    return out


# ── Firestore 읽기 ──────────────────────────────────────────────────


def _value(v: dict):
    """buddy._value에 배열을 더한 것(ownedCharacterIds 같은 목록)."""
    if "arrayValue" in v:
        return [_value(x) for x in (v["arrayValue"].get("values") or [])]
    return buddy._value(v)


def _get_document(uid: str, path: str, token: str, session: requests.Session) -> dict | None:
    """users/{uid} 아래의 본인 문서 하나. 없으면 None(앱을 아직 안 쓴 계정)."""
    return _read_document(f"users/{uid}/{path}", token, session)


def _read_document(path: str, token: str, session: requests.Session) -> dict | None:
    url = f"{buddy.FIRESTORE}/projects/{settings.FIREBASE_PROJECT_ID}/databases/(default)/documents/{path}"
    resp = session.get(url, headers={"Authorization": f"Bearer {token}"}, timeout=8)
    if resp.status_code == 404:
        return None
    if resp.status_code in (401, 403):
        raise PermissionError(resp.status_code)
    resp.raise_for_status()
    return {k: _value(v) for k, v in (resp.json().get("fields") or {}).items()}


def _nickname(uid: str, token: str, session: requests.Session) -> str | None:
    """앱에서 정한 내 닉네임(friendProfiles/{본인 uid}). 없거나 읽지 못하면 None이고 나머지 응답은 그대로 간다.
    닉네임도, 읽다 난 오류의 글도 로그에 남기지 않는다. 못 쓴 까닭만 남긴다(문서 없음 · 권한 거부 · 필드 없음 · 오류 종류 이름)."""
    try:
        doc = _read_document(f"friendProfiles/{uid}", token, session)
    except PermissionError:
        logger.warning("my nickname unavailable: permission denied")
        return None
    except Exception as exc:
        logger.warning("my nickname unavailable: %s", type(exc).__name__)
        return None
    if doc is None:
        logger.info("my nickname unavailable: no document")
        return None
    value = doc.get("nickname")
    name = " ".join(value.split()) if isinstance(value, str) else ""
    if not name:
        logger.info("my nickname unavailable: no nickname field")
    return name[:NICKNAME_MAX] or None


def _walk_marks(uid: str, token: str, session: requests.Session) -> tuple[list[buddy.Mark], dict[int, int]]:
    """최애 계산과 같은 두 기록: 펫을 고른 표시, 15분 칸별 걸음(같은 칸이 두 번 나오면 큰 값 하나).
    걸음은 표시가 없거나 첫 표시보다 앞이어도 모두 읽는다. 그날의 펫을 정할 때는 daily_pets가 첫 표시 전 칸을 건너뛴다."""
    marks: list[buddy.Mark] = []
    for day in buddy._list_collection(uid, "companionDays", token, session):
        marks.extend(buddy.parse_marks(day))
    quarters: dict[int, int] = {}
    for doc in buddy._list_collection(uid, "stepCanonicalDays", token, session):
        buckets = doc.get("buckets")
        if not isinstance(buckets, dict):
            continue
        for k, v in buckets.items():
            try:
                start, steps = int(k), int(v)
            except (TypeError, ValueError):
                continue
            if steps > 0:
                quarters[start] = max(quarters.get(start, 0), steps)
    return marks, quarters


UNAVAILABLE = {"status": "unavailable", "companion_id": None, "pets": [], "days": {}, "steps": {}, "hours": {},
               "nickname": None}


def my_pets(uid: str, user_key: str, token: str) -> dict:
    """{"status": "ok"|"unavailable", "companion_id", "pets": [{id, name, owned, portrait}], "days": {날짜: id},
    "steps": {날짜: 걸음 합계}, "hours": {날짜: [0시~23시 걸음 24칸]}, "nickname": 앱 닉네임 | None}"""
    cache_key = f"insight:pets:v2:{user_key}"  # 응답 모양이 바뀌면 번호를 올린다(예전 모양이 캐시에서 나오지 않게)
    cached = cache.get(cache_key)
    if cached is not None:
        return cached
    session = requests.Session()
    try:
        profile = _get_document(uid, "profile/game_state", token, session)
        marks, quarters = _walk_marks(uid, token, session)
    except PermissionError:
        cache.set(cache_key, UNAVAILABLE, 60)
        return UNAVAILABLE
    except Exception as exc:
        logger.warning("my pets failed: %s", type(exc).__name__)
        return UNAVAILABLE
    roster = _roster(session)
    names = buddy._art_index(session)
    if not roster or not names:
        return UNAVAILABLE
    owned, companion = owned_and_companion(profile)
    pets = pet_list(roster, owned, names)
    shown = {p["id"] for p in pets if p["owned"]}
    if companion not in shown:
        companion = "mochi"  # 앱 currentCompanion: 목록에 없으면 모찌
    result = {"status": "ok", "companion_id": companion, "pets": pets, "days": daily_pets(marks, quarters),
              "steps": daily_steps(quarters), "hours": daily_hours(quarters), "nickname": _nickname(uid, token, session)}
    cache.set(cache_key, result, 600)
    return result
