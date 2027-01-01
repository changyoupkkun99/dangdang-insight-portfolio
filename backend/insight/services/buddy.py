"""최애 캐릭터: 앱의 '같이 걸은 걸음'(BuddyWalkLog.totals)과 같은 계산.

입력은 로그인한 사용자 본인의 Firestore 기록 두 가지다(규칙상 본인만 읽을 수 있다).
- users/{uid}/companionDays/{KST 날짜}: 그날 함께 걸을 친구를 고른 표시들
  (count, c{n}=친구 id, t{n}=고른 시각). 형식이 깨진 항목에서 그날 읽기를 멈춘다.
- users/{uid}/stepCanonicalDays/{날짜}: 15분 칸별 걸음 buckets {칸 시작 epoch ms: 걸음}

각 15분 칸의 걸음은 칸이 끝나기 전(start + 15분) 마지막으로 고른 친구에게 간다.
첫 표시 전의 칸은 아무에게도 가지 않고, 걸음이 0 이하인 칸은 건너뛴다.
계산은 메모리에서만 하고 결과는 짧게(10분) 캐시한다. 서버에 저장하지 않는다.
"""
from __future__ import annotations

import base64
import io
import logging
import re
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

import requests
from django.conf import settings
from django.core.cache import cache
from PIL import Image

logger = logging.getLogger("insight")

QUARTER_MS = 15 * 60 * 1000
ID_RE = re.compile(r"^[a-z][a-z0-9_]{1,39}$")
MAX_MARKS_PER_DAY = 96
THRESHOLDS = [0, 3_000, 15_000, 40_000, 75_000, 120_000, 180_000, 260_000, 360_000, 500_000]
STAR_STEPS = 80_000
MAX_LEVEL = 10
ART_URL = "https://dangdang-characters.web.app/art-v1.json"
ART_BASE = "https://dangdang-characters.web.app/assets/"
FIRESTORE = "https://firestore.googleapis.com/v1"
CELL = 64              # 몸통 그림(아틀라스)의 한 칸
CARD_STAGE = 2         # 앱이 대표 모습으로 쓰는 3단계(0부터 셈). 멈춘 그림은 그 첫 프레임, 걷기는 그 단계 전체
MAX_WALK_FRAMES = 32
MAX_ATLAS_BYTES = 2_000_000
SHA_RE = re.compile(r"[0-9a-f]{64}")


@dataclass(frozen=True)
class Mark:
    at_ms: int
    buddy: str


def level_of(steps: int) -> dict:
    """앱 BuddyLevel.of와 같은 단계. 10단계 뒤로는 80,000걸음마다 별 하나."""
    walked = max(0, int(steps))
    level = sum(1 for t in THRESHOLDS if walked >= t)
    if level < MAX_LEVEL:
        start, nxt = THRESHOLDS[level - 1], THRESHOLDS[level]
        return {"level": level, "stars": 0, "steps": walked, "from": start, "to": nxt}
    stars = (walked - THRESHOLDS[-1]) // STAR_STEPS
    start = THRESHOLDS[-1] + stars * STAR_STEPS
    return {"level": level, "stars": stars, "steps": walked, "from": start, "to": start + STAR_STEPS}


def parse_marks(day_fields: dict) -> list[Mark]:
    """companionDays 한 날짜 문서의 필드(이미 파이썬 값으로 푼 것)에서 표시를 읽는다."""
    count = day_fields.get("count")
    if not isinstance(count, int) or count < 0:
        return []
    marks: list[Mark] = []
    for n in range(min(count, MAX_MARKS_PER_DAY)):
        buddy = day_fields.get(f"c{n}")
        at = day_fields.get(f"t{n}")
        if not isinstance(buddy, str) or not ID_RE.match(buddy) or not isinstance(at, int):
            break  # 앱과 같이: 깨진 항목에서 그날 읽기를 멈춘다
        marks.append(Mark(at, buddy))
    return marks


def walk_totals(marks: list[Mark], quarters: dict[int, int]) -> dict[str, int]:
    """칸별 걸음을 친구별 합계로 나눈다."""
    if not marks:
        return {}
    ordered = sorted(marks, key=lambda m: m.at_ms)  # 앱처럼 시각만으로 안정 정렬
    totals: dict[str, int] = {}
    idx = -1
    for start in sorted(quarters):
        steps = quarters[start]
        if steps <= 0:
            continue
        end = start + QUARTER_MS
        while idx + 1 < len(ordered) and ordered[idx + 1].at_ms < end:
            idx += 1
        if idx < 0:
            continue  # 첫 표시 전
        buddy = ordered[idx].buddy
        totals[buddy] = totals.get(buddy, 0) + steps
    return totals


def favorite_from(totals: dict[str, int]) -> list[dict]:
    """많이 걸은 순서. 같으면 id 순서로 고정."""
    rows = sorted(totals.items(), key=lambda kv: (-kv[1], kv[0]))
    return [{"id": bid, **level_of(steps)} for bid, steps in rows if steps > 0]


# ── Firestore REST 읽기 ─────────────────────────────────────────────


def _value(v: dict):
    """Firestore REST Value → 파이썬 값(필요한 형만)."""
    if "integerValue" in v:
        return int(v["integerValue"])
    if "doubleValue" in v:
        return float(v["doubleValue"])
    if "stringValue" in v:
        return v["stringValue"]
    if "timestampValue" in v:
        ts = v["timestampValue"].replace("Z", "+00:00")
        return int(datetime.fromisoformat(ts).timestamp() * 1000)
    if "mapValue" in v:
        return {k: _value(x) for k, x in (v["mapValue"].get("fields") or {}).items()}
    if "booleanValue" in v:
        return v["booleanValue"]
    return None


def _list_collection(uid: str, collection: str, token: str, session: requests.Session) -> list[dict]:
    """본인 하위 컬렉션 문서를 모두 읽는다(페이지 넘김). 문서마다 필드 dict."""
    url = f"{FIRESTORE}/projects/{settings.FIREBASE_PROJECT_ID}/databases/(default)/documents/users/{uid}/{collection}"
    docs: list[dict] = []
    page_token = None
    for _ in range(20):  # 최대 20쪽 × 300 = 6000일. 넘치면 거기서 멈춘다.
        params = {"pageSize": 300}
        if page_token:
            params["pageToken"] = page_token
        resp = session.get(url, params=params, headers={"Authorization": f"Bearer {token}"}, timeout=8)
        if resp.status_code in (401, 403):
            raise PermissionError(resp.status_code)
        resp.raise_for_status()
        body = resp.json()
        for doc in body.get("documents") or []:
            fields = {k: _value(v) for k, v in (doc.get("fields") or {}).items()}
            fields["__id"] = doc.get("name", "").rsplit("/", 1)[-1]
            docs.append(fields)
        page_token = body.get("nextPageToken")
        if not page_token:
            break
    return docs


def frame_data_uri(png: bytes, columns: int, index: int) -> str | None:
    """아틀라스 PNG에서 index번째 64칸을 잘라, 그림을 칸 가운데로 옮긴 64×64 PNG data URI를 만든다.
    크기를 바꾸지 않으므로 화면에서 128px(정확히 2배)로 그리면 도트가 고르게 보인다."""
    if not png or len(png) > MAX_ATLAS_BYTES or columns <= 0 or index < 0:
        return None
    with Image.open(io.BytesIO(png)) as im:
        if im.width > 4096 or im.height > 4096:
            return None
        col, row = index % columns, index // columns
        box = (col * CELL, row * CELL, col * CELL + CELL, row * CELL + CELL)
        if box[2] > im.width or box[3] > im.height:
            return None
        cell = im.convert("RGBA").crop(box)
    bbox = cell.getbbox()
    if not bbox:
        return None
    dx = (CELL - (bbox[0] + bbox[2])) // 2
    dy = (CELL - (bbox[1] + bbox[3])) // 2
    out = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
    out.paste(cell, (dx, dy))
    buf = io.BytesIO()
    out.save(buf, "PNG", optimize=True)
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def walk_strip_uri(png: bytes, columns: int, indices: list[int]) -> str | None:
    """걷기 프레임을 가로로 이어 붙인 띠 PNG(64×n칸 × 64) data URI.
    모든 프레임을 같은 만큼만 옮겨 가운데로 맞춘다(프레임마다 따로 맞추면 걸을 때 몸이 떨린다)."""
    if not png or len(png) > MAX_ATLAS_BYTES or columns <= 0 or not 2 <= len(indices) <= MAX_WALK_FRAMES:
        return None
    cells = []
    with Image.open(io.BytesIO(png)) as im:
        if im.width > 4096 or im.height > 4096:
            return None
        sheet = im.convert("RGBA")
    for index in indices:
        x, y = (index % columns) * CELL, (index // columns) * CELL
        if index < 0 or x + CELL > sheet.width or y + CELL > sheet.height:
            return None
        cells.append(sheet.crop((x, y, x + CELL, y + CELL)))
    boxes = [c.getbbox() for c in cells]
    if not all(boxes):
        return None
    left, top = min(b[0] for b in boxes), min(b[1] for b in boxes)
    right, bottom = max(b[2] for b in boxes), max(b[3] for b in boxes)
    dx, dy = (CELL - (left + right)) // 2, (CELL - (top + bottom)) // 2
    out = Image.new("RGBA", (CELL * len(cells), CELL), (0, 0, 0, 0))
    for n, cell in enumerate(cells):
        out.paste(cell.crop((left, top, right, bottom)), (n * CELL + left + dx, top + dy))
    buf = io.BytesIO()
    out.save(buf, "PNG", optimize=True)
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def walk_frames(art: dict, bid: str) -> tuple[list[int], int] | None:
    """3단계 걷기 프레임 번호들과 한 바퀴 시간(ms). 앱처럼 친구별 값이 있으면 그것을, 없으면 공통 값을 쓴다."""
    runtime = art.get("runtime") or {}
    ch = (runtime.get("characters") or {}).get(bid) or {}
    indices = [n for n, f in enumerate(ch.get("frames") or []) if isinstance(f, dict) and f.get("stage") == CARD_STAGE]
    per_buddy = ch.get("stageDurationsMs") or []
    shared = runtime.get("stages") or []
    if len(per_buddy) > CARD_STAGE:
        durations = per_buddy[CARD_STAGE]
    elif len(shared) > CARD_STAGE:
        durations = (shared[CARD_STAGE] or {}).get("durationsMs")
    else:
        durations = None
    if not isinstance(durations, list) or len(durations) != len(indices) or len(indices) < 2:
        return None
    if not all(isinstance(ms, int) and 20 <= ms <= 5000 for ms in durations):
        return None
    return indices, sum(durations)


def card_frame(art: dict, bid: str) -> tuple[str, int, int] | None:
    """서버 그림 목록에서 친구의 몸통 아틀라스 주소, 열 수, 3단계 첫 프레임 번호."""
    ch = ((art.get("runtime") or {}).get("characters") or {}).get(bid) or {}
    atlas, columns, frames = ch.get("atlas"), ch.get("columns"), ch.get("frames") or []
    sha = ((art.get("files") or {}).get(atlas) or {}).get("sha256") if isinstance(atlas, str) else None
    if not (isinstance(sha, str) and SHA_RE.fullmatch(sha) and isinstance(columns, int) and frames):
        return None
    stages = [f.get("stage") if isinstance(f, dict) else None for f in frames]
    index = stages.index(CARD_STAGE) if CARD_STAGE in stages else 0
    return f"{ART_BASE}{sha}.png", columns, index


def _art_index(session: requests.Session) -> dict:
    """서버 그림 목록에서 이름(한국어), 카드 그림(3단계 첫 프레임), 걷기 띠 그림. 1시간 캐시.
    (assets/adaptive/portraits/*는 얼굴 자리를 표시한 흰 틀이라 그대로 보여 주면 흰 실루엣이 된다.)"""
    cached = cache.get("insight:art-index")
    if cached is not None:
        return cached
    index: dict = {}
    try:
        resp = session.get(ART_URL, timeout=6)
        resp.raise_for_status()
        art = resp.json()
        for bid, intro in (art.get("introductions") or {}).items():
            ko = (intro or {}).get("ko") or {}
            picture = walk = None
            frame = card_frame(art, bid)
            if frame:
                try:
                    img = session.get(frame[0], timeout=6)
                    img.raise_for_status()
                    picture = frame_data_uri(img.content, frame[1], frame[2])
                    steps = walk_frames(art, bid)
                    strip = walk_strip_uri(img.content, frame[1], steps[0]) if steps else None
                    if strip:
                        walk = {"src": strip, "frames": len(steps[0]), "ms": steps[1]}
                except Exception as exc:
                    logger.warning("buddy picture unavailable: %s", type(exc).__name__)
            index[bid] = {"name": ko.get("name") or bid, "portrait": picture, "walk": walk}
    except Exception as exc:
        logger.warning("art index unavailable: %s", type(exc).__name__)
    cache.set("insight:art-index", index, 3600 if index else 120)
    return index


def favorite_buddies(uid: str, user_key: str, token: str) -> dict:
    """{"status": "ok"|"empty"|"unavailable", "buddies": [...], "since": "YYYY-MM-DD"|None}"""
    cache_key = f"insight:buddy:{user_key}"
    cached = cache.get(cache_key)
    if cached is not None:
        return cached
    session = requests.Session()
    started = time.monotonic()
    try:
        days = _list_collection(uid, "companionDays", token, session)
        marks: list[Mark] = []
        for day in days:
            marks.extend(parse_marks(day))
        quarters: dict[int, int] = {}
        if marks:
            first_ms = min(m.at_ms for m in marks)
            for doc in _list_collection(uid, "stepCanonicalDays", token, session):
                buckets = doc.get("buckets")
                if not isinstance(buckets, dict):
                    continue
                for k, v in buckets.items():
                    try:
                        start, steps = int(k), int(v)
                    except (TypeError, ValueError):
                        continue
                    if start >= first_ms - QUARTER_MS and steps > 0:
                        quarters[start] = max(quarters.get(start, 0), steps)
        totals = walk_totals(marks, quarters)
    except PermissionError:
        result = {"status": "unavailable", "buddies": [], "since": None}
        cache.set(cache_key, result, 60)
        return result
    except Exception as exc:
        logger.warning("favorite buddy failed: %s", type(exc).__name__)
        return {"status": "unavailable", "buddies": [], "since": None}
    art = _art_index(session)
    buddies = []
    for row in favorite_from(totals)[:5]:
        meta = art.get(row["id"], {})
        buddies.append({**row, "name": meta.get("name", row["id"]), "portrait": meta.get("portrait"),
                        "walk": meta.get("walk")})
    since = None
    if marks:
        first = min(m.at_ms for m in marks)
        since = datetime.fromtimestamp(first / 1000, tz=ZoneInfo("Asia/Seoul")).date().isoformat()
    result = {"status": "ok" if buddies else "empty", "buddies": buddies, "since": since}
    cache.set(cache_key, result, 600)
    logger.info("favorite buddy computed in %.1fs (%d days)", time.monotonic() - started, len(days))
    return result
