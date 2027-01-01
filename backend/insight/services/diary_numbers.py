"""산책 일기 AI 답의 숫자 확인: 답에 나온 걸음·일·km·%·시·장·번째 같은 숫자가 보낸 쪽지에 있는지 본다.

숫자는 브라우저(코드)가 계산한 값만 쓴다. AI가 더하거나 반올림하거나 지어낸 숫자가 하나라도 있으면 부른 쪽이 그 글을 버린다.
쪽지와 답을 같은 방법으로 읽으므로 "1만 보"·"10,000걸음", "세 번째"·"3번째"는 같은 값으로 본다.
"""
from __future__ import annotations

import re

_NUM = r"\d[\d,]*(?:\.\d+)?"
_BIG = {"만": 10000, "천": 1000, "백": 100, "십": 10}
_DIGIT = {c: i for i, c in enumerate("일이삼사오육칠팔구", 1)}
_ONES = {"한": 1, "두": 2, "세": 3, "네": 4, "다섯": 5, "여섯": 6, "일곱": 7, "여덟": 8, "아홉": 9}
_TENS = {"열": 10, "스물": 20, "스무": 20, "서른": 30, "마흔": 40, "쉰": 50}
_DAYS = {"이틀": 2, "사흘": 3, "나흘": 4, "닷새": 5, "엿새": 6, "여드레": 8, "아흐레": 9, "열흘": 10, "보름": 15, "일주일": 7}

# (대표 이름, 숫자 뒤에 붙는 말). 앞에 있는 것부터 본다
_UNITS = [
    ("km", r"(?:km|㎞|킬로미터|킬로|키로)"),
    ("걸음", r"(?:걸음|보(?![가-힣])|보(?=를|나|는|도|가|에|이|의|로|씩|쯤|넘))"),
    ("%", r"(?:%|퍼센트|프로)"),
    ("시간", r"시간"),
    ("시", r"시"),
    ("분", r"분"),
    ("번째", r"(?:번째|위(?![가-힣])|위(?=는|가|야|로|에|를|도)|등(?![가-힣])|등(?=이|은|을|으|도))"),
    ("일", r"일"),
    ("장", r"장"),
    ("명", r"(?:명|사람)"),
    ("마리", r"마리"),
    ("배", r"배"),
    ("번", r"번"),
    ("곳", r"곳"),
    ("주", r"주"),
    ("월", r"월"),
    ("달", r"(?:개월|달)"),
    ("년", r"년"),
    ("m", r"(?:m(?![a-z])|미터)"),
]
_DIGITS_RE = re.compile(rf"((?:{_NUM}\s*[만천백]\s*)+(?:{_NUM})?|{_NUM})\s*(?:({')|('.join(u for _, u in _UNITS)}))?", re.IGNORECASE)
_SINO_RE = re.compile(rf"(?<![가-힣\d])([일이삼사오육칠팔구십백천만]*[십백천만][일이삼사오육칠팔구십백천만]*)\s*(?:({_UNITS[1][1]})|({_UNITS[2][1]}))")
_NATIVE_RE = re.compile(
    rf"(?<![가-힣])((?:{'|'.join(_TENS)})?(?:{'|'.join(_ONES)})|{'|'.join(_TENS)})\s*(번째|장|마리|명|시간|시|날|배|걸음|곳|번)"
)
_DAYS_RE = re.compile(rf"(?<![가-힣])({'|'.join(_DAYS)})")


def _digits(text: str) -> float:
    """"12,345" · "1만 2,345" · "7천" → 숫자"""
    total = 0.0
    for num, big in re.findall(rf"({_NUM})\s*([만천백]?)", text):
        total += float(num.replace(",", "")) * _BIG.get(big, 1)
    return round(total, 3)


def _sino(text: str) -> int:
    """"삼십만" → 300000"""
    total = part = digit = 0
    for c in text:
        if c in _DIGIT:
            digit = _DIGIT[c]
        elif c == "만":
            total += (part + digit or 1) * 10000
            part = digit = 0
        else:
            part += (digit or 1) * _BIG[c]
            digit = 0
    return total + part + digit


def _native(text: str) -> int:
    for word, value in _TENS.items():
        if text.startswith(word):
            return value + _ONES.get(text[len(word):], 0)
    return _ONES[text]


def amounts(text: str) -> set[tuple[str, float]]:
    """글 속의 숫자들 → {(단위, 값)}. 단위를 모르는 숫자는 단위가 ''다. {d1} 같은 이름표는 숫자로 보지 않는다."""
    s = re.sub(r"\{[^{}]*\}", " ", str(text or ""))
    found: set[tuple[str, float]] = set()
    for m in _DIGITS_RE.finditer(s):
        unit = next((name for i, (name, _) in enumerate(_UNITS, 2) if m[i]), "")
        found.add((unit, _digits(m[1])))
    for m in _SINO_RE.finditer(s):
        found.add(("걸음" if m[2] else "%", float(_sino(m[1]))))
    for m in _NATIVE_RE.finditer(s):
        value, unit = _native(m[1]), "일" if m[2] == "날" else m[2]
        # "한 번 더"·"첫 번째"는 세는 말이 아닐 때가 많고, "네 걸음"은 "너의 걸음"이다
        if value == 1 or (m[1] == "네" and unit in ("걸음", "시간", "일", "장", "배")):
            continue
        found.add((unit, float(value)))
    for m in _DAYS_RE.finditer(s):
        found.add(("일", float(_DAYS[m[1]])))
    return found


def made_up(text: str, sources: list[str]) -> set[tuple[str, float]]:
    """text에 나온 숫자 중 sources(보낸 쪽지·초안) 어디에도 없는 것. 단위가 없는 숫자는 값만 맞으면 된다."""
    known: set[tuple[str, float]] = set()
    for source in sources:
        known |= amounts(source)
    values = {v for _, v in known}
    return {(unit, v) for unit, v in amounts(text) if (v not in values if unit == "" else (unit, v) not in known)}
