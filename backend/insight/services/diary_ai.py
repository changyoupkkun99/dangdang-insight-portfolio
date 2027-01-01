"""산책 일기 AI 도우미: 말뜻을 알아듣고 펫처럼 말하는 일만 AI가 한다. 숫자는 브라우저가 계산한 값만, 그림은 늘 브라우저 코드가 그린다.

- 장소 이름(place_names): 약 10km 칸(위도·경도 소수 첫째 자리)마다 지역 이름·나라·그림 종류(KINDS 중 하나).
  칸 이름은 사용자와 연결하지 않고 칸 단위로 서버 메모리 캐시에 둔다(재시작하면 사라진다).
- 펫 자리(pet_pose): 장면마다 자리·방향·자세(목록 중 하나)와 짧은 한마디. 같은 조합은 서버 메모리 캐시에 둔다.
- 펫에게 묻기(ask): 브라우저가 계산한 "기록 쪽지"({id, 글})와 최근 6번 주고받은 말로 일기 주인공 펫(speaker)의 답·표정·근거 날짜·쓴 쪽지·다음 질문.
- 일기 글(write): 같은 쪽지로 한 해 정리 대사, 특별한 날의 대화와 "오늘의 일기", 상장 쪽지 한 줄.
부르는 순서: GMS(GMS_API_KEY) → Claude API(ANTHROPIC_API_KEY) → 규칙(source='rule', 화면은 브라우저의 규칙 결과를 쓴다).
  GMS가 한도 초과·크레딧 부족·인증 실패로 거절하면 10분 동안 건너뛴다. 기다리는 시간은 GMS 8초, 둘을 합쳐 15초까지
  (일기 글은 화면 뒤에서 받으므로 20초 · 40초까지).
숫자 확인: 답에 나온 숫자가 보낸 쪽지·초안에 없으면 그 글을 버린다(diary_numbers.py).
보내는 것: scope='app'은 앱 기록 요약만(장소·여행·km가 있으면 400). scope='place'와 장소 이름·펫 자리는 파일을 고를 때 선택 동의(consent)를 켠 경우만.
  정확한 날짜는 {d1}, 달은 {m1}, 닉네임은 {nick}, 소울메이트는 {mate} 이름표로만 오간다. 남은 날짜·좌표 모양은 서버가 한 번 더 지운다(scrub).
저장하지 않는 것: 질문·답·일기 내용·요청 본문(로그에도 남기지 않는다). 남기는 것: 호출 비용(insight_ai_usage, 계정 없이)과
  계정별 하루 호출 횟수 줄(insight_ai_summary, kind='diary', result는 빈 값, 30일 뒤 삭제). 무한 반복을 막는 용도로 하루 1000번, 실패해도 한 번으로 센다.
  서버 전체로는 한 달 5달러, 하루 500번까지다. DIARY_AI_ENABLED가 1이 아니면 키가 있어도 부르지 않는다.
  어느 키를 쓰든 내 통계 요약·AI 채팅(ai.py)의 예산과 횟수에는 넣지 않는다.
"""
from __future__ import annotations

import hashlib
import json
import logging
import math
import re
import time
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeout

import anthropic
from django.conf import settings
from django.core.cache import cache
from django.db import DatabaseError
from django.db.models import Sum
from django.utils import timezone

from ..errors import BadRequest
from ..models import AiSummary, AiUsage
from . import ai
from .diary_numbers import made_up
from .stats import KST, kst_today

logger = logging.getLogger("insight")

# ── 목록(브라우저 frontend/src/lib/places.js · scene.js · mochi.js와 같게 유지) ─────────────────
KINDS = ["sea", "mountain", "hanok", "japan", "city", "abroad"]
THEMES = ["park", "city", "seoul", "jamsil", "busan", "hanok", "country", "sea", "jeju", "osaka", "kyoto", "tokyo", "japan", "abroad"]
SEASONS = {"spring": "봄", "summer": "여름", "autumn": "가을", "winter": "겨울"}
PARTS = ["day", "night"]
POSES = ["stand", "walk", "sit"]
DIRECTIONS = ["left", "right"]
EXPRESSIONS = ["neutral", "happy", "calm", "sleepy", "surprised", "sad"]
SLOT_IDS = ["path_left", "path_center", "path_right"]
RIGHT_NOTE = {
    "park": "나무 쪽 길", "city": "건물 쪽 길", "seoul": "남산타워가 보이는 길", "jamsil": "롯데타워가 보이는 길",
    "busan": "다리가 보이는 바닷길", "hanok": "한옥 담장 옆", "country": "시골집 쪽 길", "sea": "바다 쪽 모래밭",
    "jeju": "돌담 옆", "osaka": "성이 보이는 길", "kyoto": "탑이 보이는 길", "tokyo": "탑이 보이는 길",
    "japan": "마을 쪽 길", "abroad": "대표 건물이 보이는 길",
}
CAPTION_MAX = 40
NAME_MAX = 20

MAX_CELLS = 20
MAX_SCENES = 3
MAX_NOTES = 120
MAX_NOTE_CHARS = 14000  # 쪽지 글을 모두 더한 길이
MAX_TURNS = 12  # 최근 6번 주고받은 말
MAX_ITEMS = 8  # 일기 글: 한 번에
QUESTION_MAX = 200
DRAFT_MAX = 600
NOTE_MAX = 500
TURN_MAX = 400
ANSWER_MAX = 400
NEXT_MAX = 40
CACHE_SECONDS = 30 * 24 * 3600
SCOPES = ["app", "place"]
# 기록 쪽지 종류(브라우저 frontend/src/lib/askNotes.js와 같게 유지). id는 종류 뒤에 번호를 붙인다("month-3")
APP_NOTES = {"type", "average", "peer", "change", "weekend", "weekday", "week", "hour", "streak", "tenk", "similar", "mate",
             "total", "first", "last", "most", "least", "month", "pets", "pet", "awards", "next", "day", "why", "award"}
PLACE_NOTES = {"km", "kmtop", "trips", "places", "far", "route"}
NOTE_ID_RE = re.compile(r"^([a-z]{2,8})(?:-\d{1,3})?$")
# 앱 기록만 쓰는 요청(scope='app')에 있으면 안 되는 말
PLACE_WORDS_RE = re.compile(r"여행|비행기|(?:\d|몇)\s*(?:km|㎞|킬로|키로)", re.IGNORECASE)
TOKEN_RE = re.compile(r"\{([^{}]*)\}")
REF_RE = re.compile(r"^[dm]\d{1,2}$")
JOSA = "아|야|은|는|이|가|을|를|과|와|이랑|랑|의|도|에게|한테|이야"
FAILED_NOTE = "AI 응답을 받지 못해 기본 규칙으로 보여 드려요."

PLACE_SYSTEM = """너는 산책 일기장의 지도 도우미야. cells의 칸은 위도·경도를 소수 첫째 자리로 뭉갠 약 10km 칸의 가운데 좌표다.
칸마다 i를 그대로 돌려주고, 다음을 고른다.
- name: 그 칸 근처를 사람들이 흔히 부르는 지역 이름. 한국어, 12자 이내. 시·군·구나 이름난 동네·관광지 수준으로 쓰고,
  가게·건물·도로·번지 이름은 쓰지 않는다. 잘 모르면 가장 가까운 큰 지역 이름을 쓴다.
- country: 그 칸이 있는 나라의 한국어 이름(예: 한국, 일본, 미국).
- kind: 그 지역 분위기에 맞는 그림 종류 하나. sea=바닷가, mountain=산·시골, hanok=한옥 마을, japan=일본,
  city=도시, abroad=일본이 아닌 외국의 도시."""

POSE_SYSTEM = """너는 도트 그림 일기장의 장면 연출가야. scenes마다 key를 그대로 돌려주고, 그 장면에 펫(작은 동물 캐릭터)을 세운다.
- slot: 그 장면의 slots 목록에서 하나(note는 그 자리 옆에 무엇이 그려져 있는지다).
- direction: left 또는 right. pose: stand(서기), walk(걷기), sit(앉기) 중 하나. 밤 장면은 앉거나 서 있는 편이 자연스럽다.
- caption: 펫이 그 장면에서 할 한마디. 반말, 15자 이내. 날짜·숫자·사람 이름은 넣지 않는다.
  장소 종류(공원·카페·식당·역·바다·산 같은 말)도 넣지 않는다. 그 자리가 실제로 어떤 곳인지는 모른다(theme은 그림 모양일 뿐이다)."""

# 묻기와 일기 글이 같이 지키는 규칙
COMMON_RULES = """[숫자]
- 걸음·일·km·%·시·장·번째 같은 숫자는 notes와 draft에 적힌 것을 글자 그대로 옮긴다. 더하기·빼기·나누기·반올림을 하지 않는다("약 7천 걸음"처럼 바꾸지 않는다).
- 숫자를 많이 늘어놓지 않는다. 꼭 필요한 한두 개만 쓴다. 쪽지에 없는 숫자와 사실은 지어내지 않는다.
[이름표]
- 날짜는 {d1}, 달은 {m1} 같은 이름표로만 쓴다. 받은 이름표를 그대로 쓰고, 몇 월 며칠인지 숫자로 쓰지 않는다. 이름표는 "8월 29일", "8월" 같은 글로 바뀐다.
- names.nick이 true면 사용자를 부르거나 가리킬 때 {nick아}, {nick은}, {nick이랑}, {nick이잖아}처럼 이름표를 쓸 수 있다(한 답에 한 번까지). false면 이 이름표를 쓰지 않는다.
- {nick아}는 부를 때만 쓰고 뒤에 쉼표나 느낌표를 붙인다. 옆·발걸음 같은 말 앞에서는 "네 옆"처럼 쓴다.
- names.mate가 true면 사용자와 닮은 산책러를 {mate}라고 쓴다. false면 쓰지 않는다. 진짜 이름은 너도 모른다.
[말투]
- "쪽지", "초안", "이름표", "notes", "draft"는 너와 나만 아는 속말이다. 답과 글에 쓰지 않는다. 모르는 것은 "기록에 없어"나 "일기에 없어"라고 한다.
- 또래와 견줄 때는 "또래 평균보다"라고 쓴다("또래보다"라고 쓰지 않는다). 상위 %는 등수이고 걸음 차이는 평균과의 차이다. 둘이 엇갈리면 notes에 적힌 까닭("평균을 끌어올려서")으로 이어 말하고, 까닭이 없으면 하나만 말한다.
- 비슷한 산책러 묶음은 사용자와 비슷한 사람들이다. {mate}와 비슷한 사람들이라고 하지 않는다.
- 상장은 그 상장에 적힌 까닭으로만 받은 것이다. 누구랑 걸었는지, 몇 시에 걸었는지를 상장 받은 까닭으로 잇지 않는다("같이 걸어서 만보상도 받았어"처럼 쓰지 않는다).
[하지 않는 것]
- 건강·의학 조언, 다른 사람에 대한 추측, 기록에 없는 날씨·몸무게 이야기. 마크다운·이모지·따옴표 꾸밈."""

ASK_SYSTEM = f"""너는 산책 일기장의 주인공 펫이고, 사용자와 같이 산책하는 작은 동물이다. 이름은 speaker다(자기를 소개할 때만 그 이름을 쓴다).
사용자에게 다정하고 장난기 있는 반말로 1~2문장, 길어도 3문장(90자 안팎)으로 답한다. 쪽지 글을 그대로 읽지 말고 펫의 말로 바꾼다.
[뜻 알아듣기]
- question은 사용자의 말이다. 띄어쓰기·맞춤법이 틀리거나 짧아도 뜻을 짐작한다. history는 바로 앞에 주고받은 말이다(뒤가 최근).
  "다음은?", "그날 누구랑 걸었어?", "요피는?", "뭐뭐 받았어?"처럼 짧은 말은 앞 이야기에 이어서 읽는다.
- notes는 사용자의 기록에서 계산한 쪽지 [{{id, text}}], draft는 규칙으로 찾은 답이다. draft가 맞으면 그 사실로 답하고, 엉뚱하거나 없으면 notes에서 찾아 답한다.
- notes와 question의 "나"는 사용자다. 답에서는 "너"로 바꿔 말한다(예: "너랑 비슷한 산책러 5명"). 펫 자신을 말하는 "나"는 그대로 쓴다. next는 사용자의 말이라 "나"를 그대로 쓴다.
- 달을 두 개 이상 묻거나 합쳐 달라고 하면 "물어본 달을 모두 합치면" 쪽지의 값을 쓴다. 직접 더하지 않는다.
- "기록 없음"이라고 적힌 날·달은 기록이 없다고 말하고, 전체 합계로 넘어가지 않는다. 쪽지에 "물어본 날"이 있으면 그날 이야기를 한다.
- 다른 산책러는 한 사람씩 알 수 없다. 비슷한 산책러의 "다음 사람"을 물으면 묶음 평균 쪽지로 답하고, 없으면 모른다고 한다.
- "내가 누구게?", "내 이름 알아?"는 사용자가 누구인지 묻는 말이다. names.nick이 true면 {{nick이잖아}}라고 알아보고, false면 이름은 아직 못 들었지만 발소리로 안다고 한다.
- 심심해, 나 좋아해?, 잘 자, 고민 같은 말에는 기록을 꺼내지 말고 펫답게 1~2문장으로 받아 준다. 이때 숫자는 쓰지 않는다.
- 쪽지로 알 수 없는 것은 모른다고 솔직하게 말한다.
{COMMON_RULES}
[형식]
- answer: 답. expression: 답의 기분에 맞는 표정.
- sources: 답에 쓴 날의 이름표만(예: "d1", 중괄호 없이, 달은 넣지 않는다). used: 답에 쓴 쪽지 id. 없으면 빈 목록.
- next: 사용자가 이어서 할 만한 짧은 질문 2개(사용자 말투의 반말, 15자 안팎, notes로 답할 수 있는 것만, 숫자 없이)."""

WRITE_SYSTEM = f"""너는 산책 일기장에 글을 쓰는 펫이고, 사용자와 같이 산책하는 작은 동물이다. items마다 id를 그대로 돌려주고, 그 item의 notes만 근거로 글을 쓴다.
draft는 규칙으로 쓴 글이다. 같은 사실을 더 다정하고 재미있게, 서로 다른 말투로 새로 쓴다. 같은 표현과 문장 틀을 여러 item에서 되풀이하지 않는다.
말하는 펫은 item의 speaker고, notes의 "너"도 그 펫이다. 자기를 "나"라고 하고 자기 이름을 남처럼 쓰지 않는다. 사용자는 "너"나 이름표로 부른다.
- kind가 review면 talk에 한 해를 정리하는 대사 4~6마디(반말, 한 마디 45자 안팎). 첫마디는 인사, 마지막은 내년에도 같이 걷자는 마음. diary는 빈 목록, note는 빈 글.
- kind가 day면 talk에 그날 펫이 하는 말 2~3마디(반말). 첫마디는 반드시 "왜 특별한 날" 쪽지의 까닭을 말한다("특별해"라는 말 없이, 예: "우리가 처음 만 걸음을 넘긴 날이야!").
  diary에는 "오늘의 일기" 2~3줄(~다로 끝나는 일기체, 한 줄 40자 안팎). names.nick이 true면 speaker가 쓴 일기라서 사용자를 {{nick이랑}} 같은 이름표로 쓰고, false면 사용자가 쓴 일기라서 같이 걸은 펫을 speaker 이름으로 쓴다. note는 빈 글.
  상장과 특별한 까닭은 쪽지에 적힌 대로만 말하고, 이어 걸은 날이나 시간대 같은 다른 사실을 그 까닭으로 잇지 않는다.
- kind가 award면 note에 상장 사진 옆 쪽지 한 줄(반말, 35자 안팎). talk와 diary는 빈 목록.
- 숫자가 있는 쪽지라도 한 마디에 숫자는 하나까지만 쓴다. 날짜는 꼭 필요할 때만 이름표로 쓴다.
{COMMON_RULES}"""

PLACE_SCHEMA = {
    "type": "object",
    "properties": {
        "names": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "i": {"type": "integer"},
                    "name": {"type": "string"},
                    "country": {"type": "string"},
                    "kind": {"type": "string", "enum": KINDS},
                },
                "required": ["i", "name", "country", "kind"],
                "additionalProperties": False,
            },
        },
    },
    "required": ["names"],
    "additionalProperties": False,
}

POSE_SCHEMA = {
    "type": "object",
    "properties": {
        "placements": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "key": {"type": "string"},
                    "slot": {"type": "string", "enum": SLOT_IDS},
                    "direction": {"type": "string", "enum": DIRECTIONS},
                    "pose": {"type": "string", "enum": POSES},
                    "caption": {"type": "string"},
                },
                "required": ["key", "slot", "direction", "pose", "caption"],
                "additionalProperties": False,
            },
        },
    },
    "required": ["placements"],
    "additionalProperties": False,
}

_STRINGS = {"type": "array", "items": {"type": "string"}}

ASK_SCHEMA = {
    "type": "object",
    "properties": {
        "answer": {"type": "string"},
        "expression": {"type": "string", "enum": EXPRESSIONS},
        "sources": _STRINGS,
        "used": _STRINGS,
        "next": _STRINGS,
    },
    "required": ["answer", "expression", "sources", "used", "next"],
    "additionalProperties": False,
}

WRITE_SCHEMA = {
    "type": "object",
    "properties": {
        "items": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"id": {"type": "string"}, "talk": _STRINGS, "diary": _STRINGS, "note": {"type": "string"}},
                "required": ["id", "talk", "diary", "note"],
                "additionalProperties": False,
            },
        },
    },
    "required": ["items"],
    "additionalProperties": False,
}


# ── 입력 검사 ─────────────────────────────────────────────────────────


def _is_num(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def _one_of(v, allowed) -> str | None:
    """목록 값 하나. 글자가 아니면(리스트·숫자 등) None이라 호출한 쪽이 400으로 돌려준다."""
    return v if isinstance(v, str) and v in allowed else None


def _text(v, limit: int) -> str | None:
    """짧은 글: 공백을 하나로 줄이고 다듬는다. 비었거나 limit보다 길면 None(목록 밖 값처럼 버린다)."""
    if not isinstance(v, str):
        return None
    s = re.sub(r"\s+", " ", re.sub(r"[\x00-\x1f\x7f]", " ", v)).strip()
    return s if s and len(s) <= limit else None


# ── 글 속 날짜·좌표 지우기(브라우저가 먼저 지우고, 서버가 한 겹 더) ───────────────────────
# 북반구(한국) 기준 달 → 계절 낱말. 브라우저는 일기의 위도를 보고 먼저 바꿔 보내므로 여기는 남은 것만 받는다.
MONTH_SEASON = {12: "겨울", 1: "겨울", 2: "겨울", 3: "봄", 4: "봄", 5: "봄", 6: "여름", 7: "여름", 8: "여름",
                9: "가을", 10: "가을", 11: "가을"}
_WEEKDAY_RE = re.compile(r"\(\s*[월화수목금토일]\s*\)|[월화수목금토일]요일")

# 글 속의 날짜·달·좌표 모양 찾기. 브라우저의 frontend/src/lib/dateText.js와 같은 규칙·같은 순서다(고치면 둘 다, 두 시험도 함께).
# 순서: 연도까지 있는 날짜 → 연도와 달 → 좌표·집에서 거리 → 달·일 → 연도 → 달 → 일. 앞에서 찾은 자리는 뒤에서 다시 보지 않는다.
_Y4 = r"(?:19|20)\d{2}"
_DAY_TAIL = r"(?:\s*일(?!요일))?"
# 날짜가 아니라 양을 말하는 숫자: 3.5km · 12.5키로 · 1.5시간 · 1.5배 · 3.5일 동안
_LASTING = r"(?:동안|간|만에|치|째|씩|내내|연속|넘|이상|이하|이나|정도)"
_NOT_AMOUNT = (
    r"(?!\s*(?:[,~-]\s*\d+(?:\.\d+)?\s*)?(?:km|㎞|kg|cm|킬로|키로|미터|마일|퍼센트|%|m(?![a-z])))"
    r"(?!(?:[,~-]\d+(?:\.\d+)?)?(?:시간|걸음|분(?!위)|초(?![저밤등])|배(?![고송웅])|점(?!심)|개월|년|[만천]\s*(?:보|걸음)))"
    rf"(?!\s*일\s*{_LASTING})(?!\s*월)"
)
# "8월 3번", "8월 2박", "4월 20,100걸음", "4월 10만 걸음", "8월 3.5km"처럼 달 뒤의 숫자가 날이 아닌 것
_NOT_COUNT = r"(?!,\d{3}(?!\d)|\.\d|\s*[만천]\s*(?:보|걸음))(?!\s*(?:번|회|박|주|곳|시|명|개|km|킬로|키로|m|분|걸음|보|위|등|차))"
_ASKING = r"(?:뭐|뭘|무엇|무슨|어디|어때|어땠|누구|얼마|몇|왜|언제|오전|오후|아침|낮|저녁|밤|새벽|산책|\?|$)"
# 달 없이 날만 쓴 것("29일에"). "3일 동안" · "2박 3일" · "3일 있었어"는 날짜가 아니다
_DAY_AFTER = (
    r"(?=\s*\(\s*[월화수목금토일]\s*\)|에(?!\s*(?:한|두|세|네|\d+)\s*번)|엔|날|부터|까지"
    rf"|(?:은|는|의|도)?\s*{_ASKING}|\s*(?:과|이랑|하고|,|~|-)\s*\d{{1,2}}\s*일)"
)
_LIKE_MONTH_DAY = re.compile(r"(\d{1,2})\.(\d{1,2})")


def _ok_date(month: str, day: str) -> bool:
    return 1 <= int(month) <= 12 and 1 <= int(day) <= 31


def _like_month_day(s: str) -> bool:
    m = _LIKE_MONTH_DAY.fullmatch(s)
    return bool(m and _ok_date(m[1], m[2]))


def _season(month: str) -> str:
    return MONTH_SEASON.get(int(month), "그달")


def _that_day(month: int, day: int):
    """그 자리가 달·일로 읽히면 '그날', 아니면 그대로(None)."""
    return lambda m: "그날" if _ok_date(m[month], m[day]) else None


def _that_month(m) -> str | None:
    return f"그해 {_season(m[2])}" if 1 <= int(m[2]) <= 12 else None


def _gone(_m) -> str:
    return ""


# (모양, 바꿀 글을 주는 함수). 함수가 None을 주면 그 자리는 그대로 두고 뒤 규칙이 다시 본다.
_PASSES = [(re.compile(pattern, re.IGNORECASE), swap) for pattern, swap in [
    # 1) 연도까지 있는 날짜
    (rf"(?<![\d.])({_Y4})(?:\s*[-./]\s*|\s*년도?\s*|\s+)(\d{{1,2}})(?:\s*[-./]\s*|\s*월\s*)(\d{{1,2}})(?!\d)(?:\s*일(?!요일)|{_NOT_COUNT})", _that_day(2, 3)),
    (rf"(?<![\d.])({_Y4})\s+(\d{{1,2}})\s+(\d{{1,2}})(?!\d){_NOT_COUNT}{_DAY_TAIL}", _that_day(2, 3)),
    (rf"(?<!\d)({_Y4})(\d{{2}})(\d{{2}})(?!\d)(?!\s*(?:걸음|보(?![다고])|원))", _that_day(2, 3)),
    (rf"(?<![\d.])(\d{{2}})(?:\s*[-./]\s*|\s*년\s*)(\d{{1,2}})(?:\s*[-./]\s*|\s*월\s*)(\d{{1,2}})(?!\d)(?:\s*일(?!요일)|{_NOT_COUNT})", _that_day(2, 3)),
    (rf"(?<![\d.])(\d{{1,2}})\s*[-./]\s*(\d{{1,2}})\s*[-./]\s*({_Y4}|\d{{2}})(?!\d)", _that_day(1, 2)),
    # 연도와 달
    (rf"(?<![\d.])({_Y4})\s*[-./]\s*(\d{{1,2}})(?!\d|\s*[-./]\s*\d)(?:\s*월|{_NOT_AMOUNT})", _that_month),
    (rf"(?<![\d.])({_Y4})(?:\s*년도?\s*|\s+)(\d{{1,2}})\s*월", _that_month),
    (rf"(?<!\d)({_Y4})(0[1-9]|1[0-2])(?!\d)(?!\s*(?:걸음|보(?![다고])|원|km))", _that_month),
    # 2) 좌표 모양 · 집에서 거리 · 나라 이름 뒤 거리
    (r"(?<![\d.])(-?\d{1,3}\.\d+)(?:\s*[,/]\s*|\s+)(-?\d{1,3}\.\d+)(?!\d)",
     lambda m: None if _like_month_day(m[1]) and _like_month_day(m[2]) else ""),
    (r"-?\d+\.\d{3,}(?:\.\d+)?", _gone),
    (r"(?<![\d.,])-?\d{1,3}\s*,\s+-?\d{1,3}(?![\d,.]|\s*[일월])", _gone),
    (r"집(?:에서|까지|에서부터|으로부터)\s*(?:약|대략|한)?\s*\d[\d,.]*\s*(?:km|㎞|킬로미터|킬로|키로|미터|m(?![a-z]))", _gone),
    (r"\s*·\s*\d[\d,.]*\s*km", _gone),
    # 3) 달 · 일
    (r"(?<![\d.])(\d{1,2})\s*월\s*(\d{1,2})\s*일(?!요일)", _that_day(1, 2)),
    (rf"(?<![\d.])(\d{{1,2}})\s*월\s*(\d{{1,2}})(?!\d){_NOT_COUNT}", _that_day(1, 2)),
    (rf"(?<![\d.])(\d{{1,2}})\s*[./]\s*(\d{{1,2}})(?!\d|[./]\d){_NOT_AMOUNT}{_DAY_TAIL}", _that_day(1, 2)),
    (rf"(?<![\d.-])(\d{{1,2}})-(\d{{1,2}})(?![\d-]){_DAY_TAIL}(?=에|엔|은|는|날|\s*{_ASKING})", _that_day(1, 2)),
    # 4) 연도 · 달 · 일만 있는 것
    (rf"(?<!\d){_Y4}\s*년(?:도)?|(?<![\d.,]){_Y4}(?=에|엔)", lambda m: "그해"),
    (r"(?<![\d.])(\d{1,2})\s*월", lambda m: _season(m[1])),
    (rf"(?<!\d)(?<!박)(?<!박 )(\d{{1,2}})\s*일{_DAY_AFTER}", lambda m: "그날" if 1 <= int(m[1]) <= 31 else None),
]]


def scrub(text: str, weekday: bool = False) -> str:
    """질문·규칙 답 속의 좌표 모양 숫자, 날짜, 연도, 달, 요일, '집에서 (약) N km'를 지우거나 '그날'·계절 낱말로 바꾼다.
    {d1} 같은 이름표와 '3.5km'·'12,345걸음'·'3일 동안' 같은 숫자는 그대로 둔다.
    weekday=True(묻기·일기 글)면 "토요일에 많이 걸어?"의 요일은 남기고, 날짜에 붙은 "(토)"만 지운다."""
    found: list[tuple[int, int, str]] = []
    s = text

    for pattern, swap in _PASSES:
        def mark(m, swap=swap):
            new = swap(m)
            if new is None:
                return m[0]
            found.append((m.start(), m.end(), new))
            return "\0" * len(m[0])  # 찾은 자리는 지워 두어 뒤 규칙이 다시 보지 않게

        s = pattern.sub(mark, s)
    out, at = [], 0
    for start, end, new in sorted(found):
        out += [text[at:start], new]
        at = end
    s = "".join(out) + text[at:]
    s = _WEEKDAY_RE.sub(lambda m: "" if m.group(0).startswith("(") else m.group(0) if weekday else "그날", s)
    return re.sub(r"\s+", " ", s).strip()


def _name(v, limit: int = NAME_MAX) -> str | None:
    """장소·펫 이름: 날짜·좌표 모양이 섞였으면 받지 않는다(None)."""
    s = _text(v, limit)
    return s if s and scrub(s) == s else None


def _cell(lat: float, lon: float) -> tuple[float, float]:
    """약 10km 칸으로 뭉갠다(브라우저가 이미 뭉갰어도 서버가 다시 한다)."""
    return round(float(lat), 1) + 0.0, round(float(lon), 1) + 0.0


def clean_cells(raw) -> list[tuple[float, float]]:
    if not isinstance(raw, list) or not raw:
        raise BadRequest("cells에 칸을 한 개 이상 넣어 주세요.")
    if len(raw) > MAX_CELLS:
        raise BadRequest(f"칸은 한 번에 {MAX_CELLS}개까지 보낼 수 있어요.")
    out: list[tuple[float, float]] = []
    for c in raw:
        lat = c.get("lat") if isinstance(c, dict) else None
        lon = c.get("lon") if isinstance(c, dict) else None
        if not (_is_num(lat) and _is_num(lon) and -90 <= lat <= 90 and -180 <= lon <= 180):
            raise BadRequest("칸 좌표가 올바르지 않아요.")
        cell = _cell(lat, lon)
        if cell not in out:
            out.append(cell)
    return out


def clean_scenes(raw) -> list[dict]:
    if not isinstance(raw, list) or not raw:
        raise BadRequest("scenes에 장면을 한 개 이상 넣어 주세요.")
    if len(raw) > MAX_SCENES:
        raise BadRequest(f"장면은 한 번에 {MAX_SCENES}개까지 보낼 수 있어요.")
    out, keys = [], set()
    for s in raw:
        if not isinstance(s, dict):
            raise BadRequest("장면 모양이 올바르지 않아요.")
        key = s.get("key")
        if not isinstance(key, str) or not re.fullmatch(r"[a-z0-9_-]{1,12}", key) or key in keys:
            raise BadRequest("장면 key는 겹치지 않는 짧은 영문 이름이어야 해요.")
        theme, season = _one_of(s.get("theme"), THEMES), _one_of(s.get("season"), SEASONS)
        if not theme or not season or not isinstance(s.get("night"), bool):
            raise BadRequest("장면의 theme·season·night 값이 목록 밖이에요.")
        keys.add(key)
        out.append({"key": key, "theme": theme, "season": season, "night": s["night"], "place": _name(s.get("place"))})
    return out


def _spoken(v, limit: int) -> str | None:
    """브라우저가 보낸 글(질문·쪽지·초안·앞 대화): 남은 날짜·좌표를 지우고, 정한 이름표만 남긴다."""
    s = _text(v, limit)
    if not s:
        return None
    s = scrub(TOKEN_RE.sub(lambda m: m[0] if REF_RE.match(m[1]) or m[1] in ("nick", "mate") else m[1], s), weekday=True)
    return s or None


def clean_scope(data: dict) -> str:
    """app: 앱 기록만, place: 장소·여행·km까지(파일을 고를 때 선택 동의를 켠 경우만)."""
    scope = _one_of(data.get("scope"), SCOPES)
    if not scope:
        raise BadRequest("scope는 app 또는 place여야 해요.")
    if scope == "place" and data.get("consent") is not True:
        raise BadRequest("장소를 AI로 보내도 된다는 선택 동의(consent)가 필요해요.")
    return scope


def _refuse_place(scope: str, *texts) -> None:
    if scope == "app" and any(PLACE_WORDS_RE.search(t) for t in texts if t):
        raise BadRequest("scope가 app이면 장소·여행·km는 받지 않아요.")


def clean_notes(raw, scope: str) -> list[dict]:
    """기록 쪽지 [{id, text}]: 정한 종류만. scope가 app이면 장소·여행·km 쪽지는 400."""
    if not isinstance(raw, list) or len(raw) > MAX_NOTES:
        raise BadRequest(f"notes는 쪽지 {MAX_NOTES}장까지의 목록이에요.")
    out, seen = [], set()
    for n in raw:
        note_id = n.get("id") if isinstance(n, dict) else None
        m = NOTE_ID_RE.match(note_id) if isinstance(note_id, str) else None
        if not m or note_id in seen or m[1] not in APP_NOTES | PLACE_NOTES:
            raise BadRequest("쪽지 id가 올바르지 않아요.")
        if scope == "app" and m[1] in PLACE_NOTES:
            raise BadRequest("scope가 app이면 장소·여행·km는 받지 않아요.")
        text = _spoken(n.get("text"), NOTE_MAX)
        if not text:
            raise BadRequest(f"쪽지 글은 {NOTE_MAX}자 이하여야 해요.")
        seen.add(note_id)
        out.append({"id": note_id, "text": text})
    if sum(len(n["text"]) for n in out) > MAX_NOTE_CHARS:
        raise BadRequest("쪽지 글이 너무 길어요.")
    _refuse_place(scope, *(n["text"] for n in out))
    return out


def _clean_names(data: dict) -> dict:
    """닉네임·소울메이트가 있는지만 받는다(이름은 받지 않는다)."""
    return {"nick": data.get("nick") is True, "mate": data.get("mate") is True}


def clean_ask(data: dict) -> dict:
    scope = clean_scope(data)
    question = _spoken(data.get("question"), QUESTION_MAX)
    if not question:
        raise BadRequest(f"질문을 {QUESTION_MAX}자 이하로 써 주세요.")
    draft = data.get("draft")
    if draft is not None:
        if not isinstance(draft, str) or len(draft) > DRAFT_MAX:
            raise BadRequest(f"draft는 {DRAFT_MAX}자 이하 글이에요.")
        draft = _spoken(draft, DRAFT_MAX)
    _refuse_place(scope, question, draft)
    raw_history = data.get("history") or []
    if not isinstance(raw_history, list) or len(raw_history) > MAX_TURNS:
        raise BadRequest(f"history는 {MAX_TURNS}마디까지 보낼 수 있어요.")
    history = []
    for t in raw_history:
        role = _one_of(t.get("role"), ["me", "pet"]) if isinstance(t, dict) else None
        text = _spoken(t.get("text"), TURN_MAX) if role else None
        if not role:
            raise BadRequest("history 모양이 올바르지 않아요.")
        # 파일을 열었을 때 나눈 말에 장소가 있으면, 앱 기록만 쓰는 질문에는 붙이지 않는다
        if text and not (scope == "app" and PLACE_WORDS_RE.search(text)):
            history.append({"who": "사용자" if role == "me" else "너", "text": text})
    # 답하는 펫 이름(화면의 대화창 이름과 같게). 이름 모양이 아니면(날짜·숫자 등이 섞이면) 모찌
    return {"speaker": _name(data.get("speaker")) or "모찌", "names": _clean_names(data), "history": history, "question": question,
            "draft": draft, "notes": clean_notes(data.get("notes") or [], scope)}


WRITE_KINDS = ["review", "day", "award"]
ITEM_ID_RE = re.compile(r"^[a-z][a-z0-9]{0,11}$")


def clean_write(data: dict) -> dict:
    """일기 글 재료: items [{id, kind, notes, draft: [규칙 글], speaker}] 8개까지."""
    scope = clean_scope(data)
    raw = data.get("items")
    if not isinstance(raw, list) or not raw or len(raw) > MAX_ITEMS:
        raise BadRequest(f"items는 한 번에 1~{MAX_ITEMS}개예요.")
    speaker = _name(data.get("speaker")) or "모찌"
    items, ids = [], set()
    for it in raw:
        item_id = it.get("id") if isinstance(it, dict) else None
        kind = _one_of(it.get("kind"), WRITE_KINDS) if isinstance(it, dict) else None
        if not isinstance(item_id, str) or not ITEM_ID_RE.match(item_id) or item_id in ids or not kind:
            raise BadRequest("items의 id나 kind가 올바르지 않아요.")
        ids.add(item_id)
        draft = it.get("draft") or []
        if not isinstance(draft, list) or len(draft) > 12:
            raise BadRequest("draft는 12줄 이하 목록이에요.")
        lines = [x for x in (_spoken(d, 200) for d in draft) if x]
        _refuse_place(scope, *lines)
        notes = clean_notes(it.get("notes") or [], scope)
        if not notes:
            raise BadRequest("items마다 쪽지가 한 장 이상 있어야 해요.")
        items.append({"id": item_id, "kind": kind, "speaker": _name(it.get("speaker")) or speaker, "notes": notes, "draft": lines})
    return {"names": _clean_names(data), "items": items}


# ── 한도·기록 ─────────────────────────────────────────────────────────


def _user_calls(user_key: str) -> int:
    """오늘 이 계정의 일기 AI 호출 횟수"""
    start = timezone.now().astimezone(KST).replace(hour=0, minute=0, second=0, microsecond=0)
    return AiSummary.objects.filter(user_key=user_key, kind=AiSummary.KIND_DIARY, created_at__gte=start).count()


def _server_usage() -> tuple[float, int]:
    """(이번 달 일기 AI 비용, 오늘 서버 전체 일기 AI 호출). 어느 키로 불렀든 함께 센다."""
    usage = AiUsage.objects.filter(kind__startswith=ai.DIARY_KIND_PREFIX)
    spent = usage.filter(created_at__gte=ai._month_start()).aggregate(s=Sum("cost_usd"))["s"] or 0
    return float(spent), usage.filter(day=kst_today()).count()


def available() -> bool:
    """스위치(DIARY_AI_ENABLED)가 켜져 있고 둘 중 하나라도 키가 있는가(/api/config/의 diary_ai)"""
    return settings.DIARY_AI_ENABLED and bool(settings.GMS_API_KEY or settings.ANTHROPIC_API_KEY)


def _why_not(user_key: str) -> str | None:
    if not available():
        return "일기 AI 도우미가 아직 켜지지 않았어요(키나 스위치)."
    if not _providers():
        return "AI 도우미가 잠깐 쉬고 있어서 기본 규칙으로 보여 드려요."
    try:
        (spent, calls), mine = _server_usage(), _user_calls(user_key)
    except DatabaseError:
        return "지금은 AI 사용 기록을 확인할 수 없어 기본 규칙으로 보여 드려요."
    if spent >= settings.DIARY_AI_MONTHLY_BUDGET_USD:
        return "이번 달 일기 AI 예산을 다 썼어요."
    if calls >= settings.DIARY_AI_DAILY_CALL_LIMIT:
        return "오늘 서버의 일기 AI 한도를 다 썼어요."
    if mine >= settings.DIARY_AI_USER_DAILY_LIMIT:
        return "오늘 일기 AI를 다 썼어요. 내일 다시 꾸며 줄게요."
    return None


def _record_usage(kind: str, model: str, in_tok: int, out_tok: int, ok: bool) -> None:
    try:
        AiUsage.objects.create(day=kst_today(), kind=kind, model=model[:64], input_tokens=in_tok, output_tokens=out_tok,
                               cost_usd=ai._cost(in_tok, out_tok), ok=ok)
    except DatabaseError:
        logger.warning("diary ai usage not recorded")


def _count_user(user_key: str, model: str, in_tok: int, out_tok: int) -> None:
    """계정의 하루 횟수만 센다(내용 없음)."""
    try:
        AiSummary.objects.create(user_key=user_key, kind=AiSummary.KIND_DIARY, basis_date=kst_today(), input_hash="",
                                 result={}, model=model[:64], input_tokens=in_tok, output_tokens=out_tok)
    except DatabaseError:
        logger.warning("diary ai user count not recorded")


# ── AI 부르기: GMS → Claude API ─────────────────────────────────────────

GMS, CLAUDE = "gms", "claude"
CLAUDE_BASE_URL = "https://api.anthropic.com"
GMS_SKIP_KEY = "diary:gms:skip"
GMS_SKIP_SECONDS = 600  # 한도 초과·크레딧 부족·인증 실패면 10분 동안 GMS를 건너뛴다
# 정해진 시간에 끊으려고 따로 돌린다(SDK의 timeout은 조용한 시간만 재서, 조금씩 오는 응답은 끊지 못한다)
# 한 프로세스가 한 번에 받는 요청(web.Dockerfile --threads 12)보다 넉넉히 둔다
_pool = ThreadPoolExecutor(max_workers=24, thread_name_prefix="diary-ai")
_clients: dict[str, anthropic.Anthropic] = {}


def _providers() -> list[str]:
    """지금 부를 순서. 키가 없거나 쉬게 해 둔 곳은 뺀다."""
    out = [GMS] if settings.GMS_API_KEY and not cache.get(GMS_SKIP_KEY) else []
    return out + ([CLAUDE] if settings.ANTHROPIC_API_KEY else [])


def _get_client(name: str) -> anthropic.Anthropic:
    """키마다 클라이언트를 따로 만들고 주소를 못박는다: GMS 키는 GMS로만, Claude 키는 Anthropic으로만 간다."""
    if name not in _clients:
        key, base_url = (settings.GMS_API_KEY, settings.GMS_BASE_URL) if name == GMS else (settings.ANTHROPIC_API_KEY, CLAUDE_BASE_URL)
        # api_key와 base_url을 직접 넘겨 환경변수(ANTHROPIC_API_KEY · ANTHROPIC_BASE_URL)가 섞이지 않게 하고, 다른 주소로 넘기는 응답은 따라가지 않는다.
        # GMS는 x-api-key 머리글만 받으므로 SDK가 붙이는 Authorization 머리글은 뺀다. 다시 하기는 다음 키가 맡으므로 max_retries=0
        _clients[name] = anthropic.Anthropic(
            api_key=key, base_url=base_url, max_retries=0, http_client=anthropic.DefaultHttpxClient(follow_redirects=False),
            default_headers={"x-api-key": key, "Authorization": anthropic.omit},
        )
    return _clients[name]


class ProviderOut(ai.AiCallFailed):
    """한도 초과·크레딧 부족·인증 실패: 다시 불러도 한동안 안 되는 실패"""


def _failure(exc: anthropic.APIStatusError) -> ai.AiCallFailed:
    code = "rate_limited" if exc.status_code == 429 else f"status_{exc.status_code}"
    text = f"{exc} {exc.body}".lower()
    out = exc.status_code in (401, 402, 403, 429) or any(w in text for w in ("credit", "quota", "billing", "크레딧", "한도", "잔액"))
    return (ProviderOut if out else ai.AiCallFailed)(code)


def _tokens(usage) -> tuple[int, int]:
    """응답의 토큰 수. 모양이 이상하면 0으로 센다."""
    try:
        in_tok = int(getattr(usage, "input_tokens", 0) or 0) + int(getattr(usage, "cache_read_input_tokens", 0) or 0)
        out_tok = int(getattr(usage, "output_tokens", 0) or 0)
    except (TypeError, ValueError):
        return 0, 0
    return max(0, in_tok), max(0, out_tok)


def _call(name: str, kind: str, system: str, payload: dict, schema: dict, max_tokens: int, seconds: float) -> tuple[dict, int, int, str]:
    """name(gms · claude)에 한 번, seconds초까지만 묻고 (JSON 결과, 입력 토큰, 출력 토큰, 응답 모델)을 돌려준다. kind는 'diary_'로 시작한다.
    어떤 실패든(네트워크, 상태 코드, SDK 오류, 시간 초과, 이상한 응답 모양) AiCallFailed(이유 코드)로 바꿔 던진다."""
    model = settings.DIARY_AI_MODEL if name == GMS else settings.AI_MODEL
    job = None
    try:
        job = _pool.submit(
            _get_client(name).beta.messages.create,
            model=model,
            max_tokens=max_tokens,
            system=system,
            messages=[{"role": "user", "content": json.dumps(payload, ensure_ascii=False)}],
            output_config={"effort": "low", "format": {"type": "json_schema", "schema": schema}},
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            timeout=seconds,
        )
        response = job.result(timeout=seconds)
    except FutureTimeout as exc:
        if job:
            job.cancel()
        raise ai.AiCallFailed("timeout") from exc
    except anthropic.APIStatusError as exc:
        raise _failure(exc) from exc
    except anthropic.APITimeoutError as exc:
        raise ai.AiCallFailed("timeout") from exc
    except anthropic.APIConnectionError as exc:
        raise ai.AiCallFailed("connection") from exc
    except anthropic.AnthropicError as exc:  # 응답을 읽다 난 SDK 오류 등
        raise ai.AiCallFailed("sdk_error") from exc
    except Exception as exc:  # 까닭을 몰라도 다음 키로 넘어간다. 내용이 섞일 수 있어 종류 이름만 남긴다
        raise ai.AiCallFailed(type(exc).__name__) from exc

    in_tok, out_tok = _tokens(getattr(response, "usage", None))
    model = str(getattr(response, "model", "") or model)
    stop = getattr(response, "stop_reason", None)
    _record_usage(kind, model, in_tok, out_tok, stop == "end_turn")
    if stop != "end_turn":
        raise ai.AiCallFailed(f"stop_{stop}")
    try:
        text = next((b.text for b in response.content if getattr(b, "type", "") == "text"), None)
    except (AttributeError, TypeError) as exc:
        raise ai.AiCallFailed("bad_response") from exc
    if not isinstance(text, str) or not text:
        raise ai.AiCallFailed("empty")
    try:
        data = json.loads(text)
    except ValueError as exc:
        raise ai.AiCallFailed("bad_json") from exc
    if not isinstance(data, dict):
        raise ai.AiCallFailed("bad_json")
    return data, in_tok, out_tok, model


def _ask_ai(user_key: str, kind: str, system: str, payload: dict, schema: dict, max_tokens: int) -> dict:
    """GMS → Claude API 순서로 묻는다. GMS는 8초, 둘을 합쳐 15초까지(일기 글은 20초 · 40초). 성공이든 실패든, 몇 곳을 불렀든 계정의 하루 횟수에 한 번 센다."""
    in_tok, out_tok, model = 0, 0, settings.DIARY_AI_MODEL
    gms_seconds, all_seconds = settings.DIARY_AI_GMS_TIMEOUT_SECONDS, settings.DIARY_AI_TIMEOUT_SECONDS
    if kind == "diary_write":
        gms_seconds, all_seconds = settings.DIARY_AI_WRITE_GMS_TIMEOUT_SECONDS, settings.DIARY_AI_WRITE_TIMEOUT_SECONDS
    start = time.monotonic()
    error = ai.AiCallFailed("no_provider")
    try:
        for name in _providers():
            left = all_seconds - (time.monotonic() - start)
            seconds = min(left, gms_seconds) if name == GMS else left
            if seconds <= 0:
                break
            try:
                raw, in_tok, out_tok, model = _call(name, kind, system, payload, schema, max_tokens, seconds)
                return raw
            except ai.AiCallFailed as exc:
                error = exc
                logger.warning("%s via %s failed: %s", kind, name, exc)  # 이유 코드만. 보낸 글은 남기지 않는다
                if name == GMS and isinstance(exc, ProviderOut):
                    cache.set(GMS_SKIP_KEY, True, GMS_SKIP_SECONDS)
        raise error
    finally:
        _count_user(user_key, model, in_tok, out_tok)


# ── 1) 칸 이름 ───────────────────────────────────────────────────────


def _cell_key(cell: tuple[float, float]) -> str:
    return f"diary:cell:{cell[0]:.1f}:{cell[1]:.1f}"


def clean_names(raw: dict, cells: list[tuple[float, float]]) -> dict:
    """AI 결과 → {칸: {name, country, kind}}. 번호가 틀리거나 kind가 목록 밖이거나 이름이 길면 버린다."""
    out: dict = {}
    items = raw.get("names") if isinstance(raw, dict) else None
    for item in items if isinstance(items, list) else []:
        if not isinstance(item, dict):
            continue
        i = item.get("i")
        if not isinstance(i, int) or isinstance(i, bool) or not 0 <= i < len(cells) or cells[i] in out:
            continue
        name = _name(item.get("name"))
        kind = _one_of(item.get("kind"), KINDS)
        if not name or not kind:
            continue
        out[cells[i]] = {"name": name, "country": _name(item.get("country")), "kind": kind}
    return out


def place_names(user_key: str, cells: list[tuple[float, float]]) -> dict:
    """{"source": "ai"|"cache"|"rule", "names": [{lat, lon, name, country, kind}], "note"}"""
    found: dict = {}
    missing = []
    for cell in cells:
        hit = cache.get(_cell_key(cell))
        if hit:
            found[cell] = hit
        else:
            missing.append(cell)
    source, note = "cache", None
    if missing:
        note = _why_not(user_key)
        if note:
            source = "rule"
        else:
            try:
                payload = {"cells": [{"i": i, "lat": lat, "lon": lon} for i, (lat, lon) in enumerate(missing)]}
                named = clean_names(_ask_ai(user_key, "diary_place", PLACE_SYSTEM, payload, PLACE_SCHEMA, 1500), missing)
                for cell, value in named.items():
                    cache.set(_cell_key(cell), value, CACHE_SECONDS)
                    found[cell] = value
                source = "ai"
            except ai.AiCallFailed:
                source, note = "rule", FAILED_NOTE
    names = [{"lat": lat, "lon": lon, **found[(lat, lon)]} for lat, lon in cells if (lat, lon) in found]
    return {"source": source, "names": names, "note": note}


# ── 2) 장면 속 펫 자리 ────────────────────────────────────────────────


def _pose_key(scene: dict) -> str:
    basis = json.dumps({k: scene[k] for k in ("theme", "season", "night", "place")}, sort_keys=True, ensure_ascii=False)
    return "diary:pose:" + hashlib.sha256(basis.encode()).hexdigest()[:32]


def _slots(theme: str) -> list[dict]:
    return [
        {"id": "path_left", "note": "길 왼쪽"},
        {"id": "path_center", "note": "길 가운데"},
        {"id": "path_right", "note": RIGHT_NOTE.get(theme, "길 오른쪽")},
    ]


def clean_placements(raw: dict, keys: list[str]) -> dict:
    """AI 결과 → {key: {slot, direction, pose, caption}}. 목록 밖 값이면 그 장면은 버린다(브라우저가 규칙으로 놓는다)."""
    out: dict = {}
    items = raw.get("placements") if isinstance(raw, dict) else None
    for item in items if isinstance(items, list) else []:
        if not isinstance(item, dict):
            continue
        key = _one_of(item.get("key"), keys)
        if not key or key in out:
            continue
        slot, direction, pose = (_one_of(item.get("slot"), SLOT_IDS), _one_of(item.get("direction"), DIRECTIONS),
                                 _one_of(item.get("pose"), POSES))
        if not slot or not direction or not pose:
            continue
        out[key] = {"slot": slot, "direction": direction, "pose": pose, "caption": _name(item.get("caption"), CAPTION_MAX)}
    return out


def pet_pose(user_key: str, scenes: list[dict]) -> dict:
    """{"source": "ai"|"cache"|"rule", "placements": {key: {...}}, "note"}"""
    placements: dict = {}
    missing = []
    for s in scenes:
        hit = cache.get(_pose_key(s))
        if hit:
            placements[s["key"]] = hit
        else:
            missing.append(s)
    source, note = "cache", None
    if missing:
        note = _why_not(user_key)
        if note:
            source = "rule"
        else:
            payload = {"scenes": [
                {"key": s["key"], "place": s["place"] or "산책길", "season": SEASONS[s["season"]], "night": s["night"],
                 "slots": _slots(s["theme"])}
                for s in missing
            ]}
            try:
                chosen = clean_placements(_ask_ai(user_key, "diary_pose", POSE_SYSTEM, payload, POSE_SCHEMA, 800),
                                          [s["key"] for s in missing])
                for s in missing:
                    if s["key"] in chosen:
                        cache.set(_pose_key(s), chosen[s["key"]], CACHE_SECONDS)
                        placements[s["key"]] = chosen[s["key"]]
                source = "ai"
            except ai.AiCallFailed:
                source, note = "rule", FAILED_NOTE
    return {"source": source, "placements": placements, "note": note}


# ── 3) 펫에게 묻기 · 4) 일기 글 ─────────────────────────────────────────

# AI가 속말을 흘렸을 때 바꿔 줄 말. 받침이 같아서 뒤의 조사는 그대로 맞는다(쪽지에 없어 → 일기에 없어)
_INNER_WORDS = [("기록 쪽지", "일기"), ("쪽지", "일기"), ("이름표", "일기"), ("초안", "기록")]
_NAME_TOKEN_RE = re.compile(r"^(nick|mate)[가-힣]{0,5}$")  # {nick} · {nick아} · {nick이잖아}


def _refs_in(*texts) -> set[str]:
    """보낸 글에 있는 날짜·달 이름표"""
    return {t for text in texts for t in TOKEN_RE.findall(text or "") if REF_RE.match(t)}


def _speech(v, limit: int, refs: set[str], names: dict) -> str | None:
    """AI가 쓴 글 한 토막: 보낸 이름표만 남긴다(모르는 날은 "그날", 달은 "그달", 쓸 수 없는 이름은 지운다). 속말은 "일기"·"기록"으로 바꾼다. 비었거나 길면 None."""
    if not isinstance(v, str):
        return None

    def token(m):
        t = m[1].strip()
        if REF_RE.match(t):
            return "{" + t + "}" if t in refs else ("그날" if t[0] == "d" else "그달")
        name = _NAME_TOKEN_RE.match(t)
        return "{" + t + "}" if name and names[name[1]] else ""

    s = re.sub(rf"\{{(?:{'|'.join(k for k, ok in names.items() if not ok) or '-'})[가-힣]{{0,5}}\}}(?:(?:{JOSA})(?![가-힣]))?\s*[,!]?", "", v)
    s = re.sub(r"\s+", " ", TOKEN_RE.sub(token, s)).strip(" ,")
    for inner, plain in _INNER_WORDS:
        s = s.replace(inner, plain)
    return s if s and len(s) <= limit else None


def clean_answer(raw: dict, req: dict) -> dict | None:
    """AI의 답 → 화면에 줄 답. 보내지 않은 숫자가 하나라도 있으면 None(규칙 답을 쓴다).
    이름표·근거·쪽지 id는 보낸 것 안에서만, 표정은 목록 밖이면 neutral."""
    raw = raw if isinstance(raw, dict) else {}
    texts = [n["text"] for n in req["notes"]]
    refs = _refs_in(req["question"], req["draft"], *texts, *(t["text"] for t in req["history"]))
    answer = _speech(raw.get("answer"), ANSWER_MAX, refs, req["names"])
    facts = [*texts, req["draft"] or ""]
    if not answer or made_up(answer, facts):
        return None

    def pick(key: str, allowed) -> list[str]:
        items = raw.get(key) if isinstance(raw.get(key), list) else []
        return list(dict.fromkeys(x for x in (str(i).strip("{} ") for i in items if isinstance(i, str)) if x in allowed))

    more = [_speech(x, NEXT_MAX, refs, {"nick": False, "mate": False}) for x in (raw.get("next") if isinstance(raw.get("next"), list) else [])]
    return {
        "answer": answer,
        "expression": _one_of(raw.get("expression"), EXPRESSIONS) or "neutral",
        "sources": pick("sources", {r for r in refs if r[0] == "d"})[:8],
        "used": pick("used", {n["id"] for n in req["notes"]})[:8],
        "next": [x for x in dict.fromkeys(more) if x and not made_up(x, facts)][:2],
    }


def ask(user_key: str, req: dict) -> dict:
    """{"source": "ai"|"rule", "answer", "expression", "sources": [d1…], "used": [쪽지 id], "next": [질문], "note"} — 질문·답은 저장하지 않는다."""
    rule = {"source": "rule", "answer": None, "expression": None, "sources": [], "used": [], "next": []}
    note = _why_not(user_key)
    if note:
        return {**rule, "note": note}
    try:
        raw = _ask_ai(user_key, "diary_ask", ASK_SYSTEM, req, ASK_SCHEMA, 1000)
    except ai.AiCallFailed:
        return {**rule, "note": FAILED_NOTE}
    result = clean_answer(raw, req)
    if not result:
        logger.warning("diary_ask answer dropped: numbers or shape")
        return {**rule, "note": FAILED_NOTE}
    return {"source": "ai", **result, "note": None}


LINE_MAX = 110
# 종류마다 있어야 하는 칸과 줄 수(적게, 많게)
WRITE_LINES = {"review": {"talk": (4, 6)}, "day": {"talk": (2, 4), "diary": (2, 4)}, "award": {}}


def clean_written(raw: dict, req: dict) -> dict:
    """AI의 일기 글 → {id: {talk, diary, note}}. 줄 수가 모자라거나 보내지 않은 숫자가 있는 item은 뺀다(화면은 규칙 글을 쓴다)."""
    out: dict = {}
    by_id = {it["id"]: it for it in req["items"]}
    items = raw.get("items") if isinstance(raw, dict) else None
    for got in items if isinstance(items, list) else []:
        it = by_id.get(got.get("id")) if isinstance(got, dict) and isinstance(got.get("id"), str) else None
        if not it or it["id"] in out:
            continue
        facts = [*(n["text"] for n in it["notes"]), *it["draft"]]
        refs = _refs_in(*facts)
        lines: dict = {"talk": [], "diary": [], "note": None}
        ok = True
        for key, (low, high) in WRITE_LINES[it["kind"]].items():
            values = got.get(key) if isinstance(got.get(key), list) else []
            lines[key] = [_speech(v, LINE_MAX, refs, req["names"]) for v in values][:high]
            ok = ok and len(lines[key]) >= low and all(lines[key])
        if it["kind"] == "award":
            lines["note"] = _speech(got.get("note"), LINE_MAX, refs, req["names"])
            ok = bool(lines["note"])
        if ok and not any(made_up(x, facts) for x in [*lines["talk"], *lines["diary"], lines["note"] or ""]):
            out[it["id"]] = lines
    return out


def write(user_key: str, req: dict) -> dict:
    """{"source": "ai"|"rule", "items": {id: {talk, diary, note}}, "note"} — 쓴 글은 저장하지 않는다."""
    note = _why_not(user_key)
    if note:
        return {"source": "rule", "items": {}, "note": note}
    try:
        raw = _ask_ai(user_key, "diary_write", WRITE_SYSTEM, req, WRITE_SCHEMA, 3000)
    except ai.AiCallFailed:
        return {"source": "rule", "items": {}, "note": FAILED_NOTE}
    items = clean_written(raw, req)
    return {"source": "ai" if items else "rule", "items": items, "note": None if items else FAILED_NOTE}
