"""말 → 조건(F1306·F1308). '지난주 저녁에 가장 많이 걸은 날은?'을 기간·시간대·정렬로 바꾼다.

검색과 질문이 함께 쓴다. 낱말 점수(BM25)만으로는 '가장 많이', '주말 저녁' 같은 말을 고를 수 없어서,
아는 말은 색인의 필드 조건으로 바꾸고 모르는 말만 낱말 검색에 넘긴다. AI 없이 규칙으로만 돈다.
이어 묻는 말('그중 주말만', '지난달은?', '저녁 조건 빼줘')은 converse가 앞 질문의 조건을 이어받아 푼다.
예시로 둘러보기(frontend/src/demo/understand.js)가 같은 규칙을 쓰며, 두 쪽 모두
docs/contract/question-cases.json 과 chat-cases.json 의 문장으로 시험한다. 규칙을 바꾸면 양쪽을 함께 고친다.
"""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field, replace
from datetime import date, timedelta

LEVELS = ["쉬는 날", "적게 걸은 날", "가벼운 날", "보통", "활발", "아주 활발"]
DAY_PARTS = ["새벽", "아침", "낮", "저녁", "밤"]
WEEKDAY_KO = ["월", "화", "수", "목", "금", "토", "일"]

# 기록에 없는 것(걸음 수·날짜·시간만 있다)
_UNSUPPORTED = [
    ("날씨", r"(?:비|눈)\s*(?:가\s*)?(?:오는|온|오던|내리는|내린|왔)|날씨|더운|추운|맑은|흐린|기온"),
    ("거리", r"거리|킬로미터|킬로|km|몇\s*미터"),
    ("칼로리", r"칼로리|kcal|살\s*(?:이|을)?\s*빠|몸무게|다이어트"),
    ("장소", r"어디(?:서|에서|를|로)?|장소|코스"),
    ("몸 상태", r"심박|맥박|혈압|수면|잠을?\s*(?:잤|자)|체중|체지방"),
]
_LEVEL_WORDS = [
    ("쉬는 날", r"쉬는\s*날|쉰\s*날|(?<!동)안\s*걸은\s*날|걷지\s*않은\s*날"),
    ("아주 활발", r"아주\s*활발(?:한|하게|히)?(?:\s*날)?"),
    ("활발", r"활발(?:한|하게|히)?(?:\s*날)?"),
    ("가벼운 날", r"가벼운\s*날|가볍게(?:\s*걸은(?:\s*날)?)?"),
    ("적게 걸은 날", r"적게\s*걸은\s*날|조금\s*걸은\s*날"),
    ("보통", r"보통(?:인|이었던)?\s*날"),
]
_MOST = r"(?:가장|제일|젤)\s*(?:많이|많은|열심히)|최고\s*기록|최다|최고(?:로)?"
_LEAST = r"(?:가장|제일|젤)\s*(?:적게|적은|조금|덜)|최저|최소"
# 조건도 검색어도 아닌 말(낱말째로 뺀다)과, 남은 낱말 끝의 조사
_PARTICLE = r"(?:에서|에는|에도|으로|에|은|는|이|가|을|를|의|과|와|랑|이랑|도|만|야|이야|요|엔|마다|쯤)"
_FILLER = re.compile(
    r"(?:걸음\s*수|걸음|걸었[가-힣]*|걸은|걷는|걷기|걷고[가-힣]*|걸어요?|걷나요?|산책(?:한|하는|했던|했어)?|기록|날짜|날들?|하루|"
    r"보여(?:줘요?)?|찾아(?:줘요?)?|알려(?:줘요?)?|줘요?|언제[가-힣]*|무슨|어느|몇|얼마[가-힣]*|나|내|제|나의|내가|제가|좀|주로|많이|적게|더|덜|"
    r"걷지|걷는|편이[가-힣]*|편|적|궁금[가-힣]*|정도|수|몇\s*시|"
    r"동안|중|중에서|있어요?|했어요?|이에요|예요)?" + _PARTICLE + "?"
)


# 붙여 쓴 말('많이걸은날은')을 띄운다. 아는 말의 앞뒤에만 빈칸을 넣는다. 두 줄의 순서대로 바꾼다
_APART = [(re.compile(p), r) for p, r in (
    (r"(^|\s)(내가|제가|나는|저는)(?=[가-힣])", r"\1\2 "),
    (r"(?<=[가-힣\d])(가장|(?<!어)제일|젤(?=\s*(?:많|적|조금|덜))|얼마나|얼마큼|언제|며칠|몇|어느|무슨|걸은|걸었|걸어|걷는|걷고|걷지|많이|적게|비교|알려|보여|찾아|설명|빠지고|빠짐없이|낮은)", r" \1"),
    (r"(가장|제일|젤)(?=많|적|조금|덜|열심)", r"\1 "),
    (r"(걸은|걷는|걸었던|넘은|넘긴|넘는|많은|적은|낮은|높은|쉰|이상|이하)(?=날|요일|시간|때|주말|평일|편|적(?:\s|이)|걸은)", r"\1 "),
    (r"(걸은|걸었던)(?=달(?:은|이|을|\s|$|\?))", r"\1 "),
    (r"(총|평균|몇|요즘|최근|오늘|어제|주말|평일|이번\s?[주달]|지난\s?[주달]|저번\s?[주달])(에는|엔|에|은|는)?(?=걸음|하루)", r"\1\2 "),
    (r"(?<=\d월)(?=\d{1,2}월)", " "),
    (r"(월|주|달|주말|평일|요일|년|해|반기)(이랑|랑|하고|과|와)(?=\d|이번|지난|저번|평일|주말|[월화수목금토일]요일|비교|작년|올해|[상하]반기)", r"\1\2 "),
)]
# 말로 할 때 쓰는 표현을 규칙이 아는 말로
_SAID = [(re.compile(p), r) for p, r in (
    (r"(^|\s|가장|제일|젤|더)마니(?=\s|걸|$)", r"\1 많이"),
    (r"몇\s*일(?=째|이나|동안|\s|$|[?야])", "며칠"),
    (r"몇\s*보(?=\s|$|[?!.나야를걸쯤씩]|이[나야]|정도)", "몇 걸음"),
    (r"신기록|최고치", "최고 기록"),
    (r"크리스마스\s*이브", "12월 24일"),
    (r"크리스마스|성탄절", "12월 25일"),
    (r"(?:(?:최근|지난)\s*(?:일주일|한\s*주)|(?<![가-힣])(?:일주일|한\s*주)(?=\s*(?:동안|간|평균|총|걸음|기록)))", "최근 7일"),
    (r"(?:(?:최근|지난)\s*한\s*달|(?<![가-힣])한\s*달(?=\s*(?:동안|간|평균|총|걸음|기록)))", "최근 30일"),
    (r"많이\s*걸은\s*(?:순서?(?:대로|으로)?|날\s*(?:순서?(?:대로|으로)?|\d+\s*(?:개|일|위|등)))|(?:top|TOP|탑)\s*\d+|상위\s*\d+\s*(?:일|개|날|위)", "가장 많이 걸은 날"),
    (r"(가장|제일|젤)\s*가장", r"가장"),
)]


def spaced(text: str) -> str:
    """'제일 많이걸은날은 언제야' → '제일 많이 걸은 날은 언제야'"""
    for pattern, to in _APART:
        text = pattern.sub(to, text)
    return re.sub(r"\s+", " ", text).strip()


def _leftover(text: str) -> str:
    out = []
    for token in re.sub(r"[?!.,~]", " ", text).split():
        if _FILLER.fullmatch(token):
            continue
        out.append(re.sub(r"(?:에서|에는|에도|으로|에|은|는|을|를|의|과|와|랑|도)$", "", token) if len(token) > 2 else token)
    return " ".join(out)


@dataclass
class Plan:
    """알아들은 조건. labels는 화면에 '이렇게 알아들었어요'로 보여 줄 말."""

    # best · worst · average · total · count · trend · when(시간대) · weekday(요일별) · weekend(주말 대 평일) · month(달별)
    # versus(두 기간 견주기) · buddy(함께 걸은 캐릭터) · peers · streak · None
    kind: str | None = None
    weekend: bool | None = None
    weekdays: list[int] = field(default_factory=list)  # 1=월 … 7=일
    day_part: str = ""
    level: str = ""
    min_steps: int | None = None
    max_steps: int | None = None
    date_from: date | None = None
    date_to: date | None = None
    period: str = ""  # 화면에 쓰는 기간 이름
    versus: tuple[date, date, str] | None = None  # 견줄 앞 기간(kind가 versus일 때). date_from~date_to가 뒤 기간이다
    unsupported: str = ""
    rest: str = ""  # 못 알아들은 말(낱말 검색으로 넘긴다)
    labels: list[str] = field(default_factory=list)

    @property
    def filtered(self) -> bool:
        return bool(self.weekend is not None or self.weekdays or self.day_part or self.level or self.period
                    or self.min_steps or self.max_steps)

    @property
    def sort(self) -> str | None:
        return {"best": "steps", "worst": "steps_asc"}.get(self.kind or "")

    def matches(self, row: dict) -> bool:
        """row: {date, steps, weekday(1~7), weekend, level, peak_day_part}. 검색 서버가 멈췄을 때도 같은 조건으로 고른다."""
        return (
            (self.weekend is None or bool(row["weekend"]) == self.weekend)
            and (not self.weekdays or row["weekday_no"] in self.weekdays)
            and (not self.day_part or row.get("peak_day_part") == self.day_part)
            and (not self.level or row["level"] == self.level)
            and (self.date_from is None or row["date"] >= self.date_from.isoformat())
            and (self.date_to is None or row["date"] <= self.date_to.isoformat())
            and (self.min_steps is None or row["steps"] >= self.min_steps)
            and (self.max_steps is None or row["steps"] <= self.max_steps)
            and (self.kind not in ("best", "worst") or row["steps"] > 0)
        )


def day_names(plan: Plan) -> list[str]:
    """요일 조건을 부르는 말. 여섯 요일이면 빠진 하루로 읽는다('월요일 뺀 날')."""
    if plan.weekend is not None:
        return ["주말" if plan.weekend else "평일"]
    if len(plan.weekdays) == 6:
        return [f"{WEEKDAY_KO[28 - sum(plan.weekdays) - 1]}요일 뺀 날"]
    return [f"{WEEKDAY_KO[d - 1]}요일" for d in plan.weekdays]


def label(plan: Plan) -> Plan:
    """조건을 화면에 보여 줄 말로 적는다."""
    out = [f"{plan.versus[2]}·{plan.period}"] if plan.versus else [plan.period] if plan.period else []
    out += day_names(plan)
    if plan.day_part:
        out.append(plan.day_part)
    if plan.level:
        out.append(plan.level)
    if plan.min_steps:
        out.append(f"{plan.min_steps:,}걸음 이상")
    if plan.max_steps:
        out.append(f"{plan.max_steps:,}걸음 이하")
    if plan.kind in ("best", "worst"):
        out.append("걸음 많은 순" if plan.kind == "best" else "걸음 적은 순")
    plan.labels = out
    return plan


def _month_range(year: int, month: int) -> tuple[date, date]:
    first = date(year, month, 1)
    last = date(year + (month == 12), month % 12 + 1, 1) - timedelta(days=1)
    return first, last


_AMOUNT = r"(?:(\d+)\s*만|(만))?\s*(?:(\d+)\s*천)?\s*([\d,]{3,7})?\s*(?:보|걸음)\s*"
_AT_LEAST = r"(?:넘[가-힣]*|이상(?:인|을)?|찍[가-힣]*|채[우운웠][가-힣]*|달성[가-힣]*|돌파[가-힣]*|걸은(?=\s*날))"
_AT_MOST = r"(?:이하(?:인|로)?|미만(?:인|으로)?|안\s*되[가-힣]*|못\s*(?:넘|찍|채|걸)[가-힣]*)"


def _amount(text: str) -> tuple[int | None, int | None, str]:
    """'만 보 넘게' → 10000 이상, '5천보 이하' → 5000 이하. 둘 다 있으면 사이."""
    found: list[int | None] = [None, None]
    for i, tail in enumerate((_AT_LEAST, _AT_MOST)):
        for m in re.finditer(_AMOUNT + r"(?:을|를|도|이|가)?\s*" + tail, text):
            n = (int(m[1]) if m[1] else 1 if m[2] else 0) * 10000 + int(m[3] or 0) * 1000 + int((m[4] or "0").replace(",", "") or 0)
            if n > 0:
                found[i], text = n, text[: m.start()] + " " + text[m.end():]
                break
    return found[0], found[1], text


def _take(text: str, pattern: str) -> tuple[re.Match | None, str]:
    m = re.search(pattern, text)
    return (m, text[: m.start()] + " " + text[m.end():]) if m else (None, text)


# 해를 붙인 말: '작년 12월', '2025년 겨울'
_YEAR = r"(?:(?:(20\d{2})\s*년|(재작년|작년|지난\s*해|올해))\s*)?"
_BLOCKS = [(r"봄(?=에|엔|은|이|과|철|\s|[?.!]|$)", 3, 3, "봄"), (r"여름", 6, 3, "여름"), (r"가을", 9, 3, "가을"), (r"겨울", 12, 3, "겨울"),
           (r"상반기", 1, 6, "상반기"), (r"하반기", 7, 6, "하반기")]


def _said_year(number: str | None, word: str | None, today: date) -> tuple[int | None, str]:
    if number:
        return int(number), f"{int(number)}년 "
    if not word:
        return None, ""
    back = {"올해": 0, "재작년": 2}.get(word, 1)
    return today.year - back, f"{('올해', '작년', '재작년')[back]} "


def _day(year: int, month: int, day: int) -> date | None:
    try:
        return date(year, month, day)
    except ValueError:
        return None


def _months(year: int, month: int, count: int, today: date) -> tuple[date, date]:
    """그 달부터 몇 달. 아직 오지 않은 날은 뺀다."""
    start, last = date(year, month, 1), year * 12 + month + count - 2
    end = _month_range(last // 12, last % 12 + 1)[1]
    return start, min(end, today) if start <= today else end


def _period(text: str, today: date, after: date | None = None) -> tuple[tuple[date, date, str] | None, str, int]:
    """기간 하나 → ((처음, 끝, 이름), 남은 글, 글에서의 자리). after: 해를 말하지 않은 달을 이날 뒤에서 찾는다."""
    def year_of(month: int, day: int = 1) -> int:
        if after:
            return after.year + ((month, day) < (after.month, after.day))
        return today.year - ((month, day) > (today.month, today.day))

    monday = today - timedelta(days=today.weekday())
    first_of_month = today.replace(day=1)
    m, rest = _take(text, _YEAR + r"(\d{1,2})(?:월\s*|/)(\d{1,2})(?:일|(?![\d월주번시천만개%보]))")
    if m:
        year, said = _said_year(m[1], m[2], today)
        month, day = int(m[3]), int(m[4])
        d = _day(year or year_of(month, day), month, day)
        return (None, text, 0) if d is None else ((d, d, f"{said}{month}월 {day}일"), rest, m.start())
    m, rest = _take(text, _YEAR + r"(\d{1,2})월(?:달)?")
    if m and 1 <= int(m[3]) <= 12:
        year, said = _said_year(m[1], m[2], today)
        month = int(m[3])
        return (*_months(year or year_of(month), month, 1, today), f"{said}{month}월"), rest, m.start()
    m, rest = _take(text, r"(?:최근|지난)\s*(\d{1,3})\s*(일|주|달|개월)")
    if m and int(m[1]) > 0:
        n = int(m[1])
        days = n * {"일": 1, "주": 7}.get(m[2], 30)
        unit = "달" if m[2] == "개월" else m[2]
        return (today - timedelta(days=min(days, 730) - 1), today, f"최근 {n}{unit}"), rest, m.start()
    for pattern, month, count, name in _BLOCKS:
        m, rest = _take(text, _YEAR + f"(?:{pattern})")
        if m:
            year, said = _said_year(m[1], m[2], today)
            return (*_months(year or year_of(month), month, count, today), f"{said}{name}"), rest, m.start()
    m, rest = _take(text, r"(20\d{2})\s*년(?!\s*전)")
    if m:
        return (*_months(int(m[1]), 1, 12, today), f"{int(m[1])}년"), rest, m.start()
    fixed = [
        (r"그저께|그제", today - timedelta(days=2), today - timedelta(days=2), "그저께"),
        (r"어제", today - timedelta(days=1), today - timedelta(days=1), "어제"),
        (r"오늘", today, today, "오늘"),
        (r"이번\s*주(?!말)", monday, today, "이번 주"),
        (r"(?:지지난|저저번)\s*주(?!말)", monday - timedelta(days=14), monday - timedelta(days=8), "지지난주"),
        (r"(?:지난|저번)\s*주(?!말)", monday - timedelta(days=7), monday - timedelta(days=1), "지난주"),
        (r"이번\s*달", first_of_month, today, "이번 달"),
        (r"(?:지지난|저저번)\s*달", *_month_range(*_prev_month(_prev_month_start(today))), "지지난달"),
        (r"(?:지난|저번)\s*달", _month_range(*_prev_month(today))[0], first_of_month - timedelta(days=1), "지난달"),
        (r"올해", date(today.year, 1, 1), today, "올해"),
        (r"재작년", date(today.year - 2, 1, 1), date(today.year - 2, 12, 31), "재작년"),
        (r"작년|지난\s*해", date(today.year - 1, 1, 1), date(today.year - 1, 12, 31), "작년"),
    ]
    for pattern, start, end, name in fixed:
        m, rest = _take(text, pattern)
        if m:
            return (start, end, name), rest, m.start()
    # 이번 주말·지난 주말: 기간만 잡고 '주말'은 남긴다
    m = re.search(r"(이번|지난|저번)\s*주말", text)
    if m:
        back = 0 if m[1] == "이번" else 7
        start = monday - timedelta(days=back)
        name = "이번 주" if back == 0 else "지난주"
        return (start, min(start + timedelta(days=6), today), name), text[: m.start()] + " 주말" + text[m.end():], m.start()
    return None, text, 0


_SPAN_DAY = re.compile(r"(\d{1,2})월\s*(\d{1,2})일?\s*(부터|에서|~|-)\s*(\d{1,2})일")
_SPAN = re.compile(r"부터|까지|사이|~")
_VERSUS = re.compile(r"비교|차이|보다|보단|대비|견주|중\s*(?:에\s*)?(?:언제|어느)|(?:이랑|랑|하고|과|와)\s|(?:많|더\s).*(?:많|더\s)")
# '지난주보다 늘었어?'는 지난주와 이번 주를 견준다
_NEXT = {"어제": "오늘", "그저께": "오늘", "지난주": "이번 주", "지난달": "이번 달", "작년": "올해"}


_SINCE = re.compile(r"부터|이후(?:로)?|이래(?:로)?")
_NO_YEAR = re.compile(r"\d{1,2}월(?: \d{1,2}일)?")  # 해를 말하지 않은 달과 날


def _a_year_before(p: tuple[date, date, str]) -> tuple[date, date, str]:
    start = _day(p[0].year - 1, p[0].month, p[0].day) or p[0]
    return start, start if p[0] == p[1] else _month_range(start.year, start.month)[1], p[2]


def _periods(text: str, today: date):
    """기간 하나, '7월부터 9월까지'처럼 이은 기간, '7월이랑 8월 비교'처럼 견줄 두 기간 → (기간, 앞 기간, 남은 글)."""
    text = _SPAN_DAY.sub(r"\1월 \2일\3 \1월 \4일", text)
    one, rest, at = _period(text, today)
    if not one:
        return None, None, text
    told = re.match(r"\d{4}년 |재?작년 |올해 ", one[2])  # '작년 10월부터 12월까지'의 12월도 작년이다
    two, after, at2 = _period(rest, today, one[0] if told else None)
    if two and two[:2] != one[:2]:
        if _SPAN.search(rest):
            first, last = (one, two) if at <= at2 else (two, one)
            if first[0] > last[0] and _NO_YEAR.fullmatch(first[2]) and _NO_YEAR.fullmatch(last[2]):
                first = _a_year_before(first)  # '12월부터 1월까지'는 해를 넘긴다
            first, last = sorted((first, last))
            return (first[0], last[1], f"{first[2]}~{last[2]}"), None, _SPAN.sub(" ", after)
        if _VERSUS.search(rest):
            first, last = sorted((one, two))
            return last, first, re.sub(r"비교[가-힣]*|차이[가-힣]*|견주[가-힣]*|대비|보다|보단|중에?(?=\s|$)", " ", after)
    if one[2] in _NEXT and re.search(r"보다|보단|대비", rest):
        now = _period(_NEXT[one[2]], today)[0]
        return now, one, re.sub(r"보다|보단|대비", " ", rest)
    if _SINCE.search(rest):  # '12월 1일부터 얼마나 걸었어?'
        one = (one[0], max(one[1], today), f"{one[2]} 이후")
        rest = re.sub(r"(?:지금|현재)?\s*까지", " ", _SINCE.sub(" ", rest))
    return one, None, rest


def _prev_month_start(today: date) -> date:
    return date(*_prev_month(today), 1)


def _prev_month(today: date) -> tuple[int, int]:
    return (today.year - 1, 12) if today.month == 1 else (today.year, today.month - 1)


_ONE_DAY = r"(?:주말|평일|[월화수목금토일]요일)"
_EXCEPT = _ONE_DAY + r"(?:\s*(?:이랑|랑|하고|과|와|,)?\s*" + _ONE_DAY + r")*\s*(?:은|는|을|도)?\s*(?:빼고|뺀|말고|제외[가-힣]*)(?:\s*날)?"


def understand(text: str, today: date) -> Plan:
    """한국어 문장을 조건으로. 하나도 못 알아들으면 빈 Plan(rest에 원문)을 돌려준다."""
    plan = Plan()
    t = re.sub(r"\s+", " ", unicodedata.normalize("NFKC", text or "").strip()).replace("불금", "금요일")
    for pattern, to in _SAID:
        t = pattern.sub(to, t)
    t = spaced(t)
    for name, pattern in _UNSUPPORTED:
        if re.search(pattern, t):
            plan.unsupported = name
            plan.rest = t
            return plan

    plan.min_steps, plan.max_steps, t = _amount(t)
    if re.search(r"또래|남들|다른\s*사람|평균보다|상위\s*몇", t):
        plan.kind = "peers"
        t = re.sub(r"또래[가-힣]*|남들[가-힣]*|다른\s*사람[가-힣]*|평균보다|상위\s*몇[가-힣%]*|비교[가-힣]*|편이[가-힣]*|얼마나", " ", t)
    elif re.search(r"연속|연달아|며칠째|안\s*빠지고|빠짐없이", t):
        plan.kind = "streak"
        t = re.sub(r"연속[가-힣]*|연달아|며칠[가-힣]*|몇\s*일[가-힣]*|안\s*빠지고|빠짐없이", " ", t)
    elif re.search(r"누구(?:랑|하고|와)|최애|(?:어떤|무슨|어느)\s*(?:펫|캐릭터|댕댕이|친구)|(?:펫|캐릭터|댕댕이)(?:랑|이랑|와|하고|는|은|$|\s)", t):
        plan.kind = "buddy"
        t = ""
    elif re.search(r"몇\s*월|(?:무슨|어느|어떤|걸은)\s*달|달별|월별", t):
        plan.kind = "month"
        t = re.sub(r"몇\s*월[가-힣]*|(?:무슨|어느|어떤|걸은)\s*달[가-힣]*|달별[가-힣]*|월별[가-힣]*|" + _MOST, " ", t)
    elif re.search(r"(?<![월화수목금토일])요일", t):  # '무슨 요일', '많이 걸은 요일', '요일별'
        plan.kind = "weekday"
        t = re.sub(r"(?:(?:무슨|어느|어떤)\s*)?(?<![월화수목금토일])요일[가-힣]*|" + _MOST, " ", t)
    elif "주말" in t and "평일" in t:
        plan.kind = "weekend"
        t = re.sub(r"주말(?:이랑|하고|과|에)?|평일(?:이랑|하고|과|에)?|차이[가-힣]*|비교[가-힣]*|" + _MOST, " ", t)

    # '주말 빼고'는 평일, '월요일이랑 화요일 말고'는 나머지 요일
    m, rest = _take(t, _EXCEPT)
    if m:
        out = {i for i, name in enumerate(WEEKDAY_KO, 1) if f"{name}요일" in m[0]}
        out |= ({6, 7} if "주말" in m[0] else set()) | ({1, 2, 3, 4, 5} if "평일" in m[0] else set())
        left = [i for i in range(1, 8) if i not in out]
        if left in ([1, 2, 3, 4, 5], [6, 7]):
            t = rest + (" 주말" if left == [6, 7] else " 평일")
        else:
            t, plan.weekdays = rest, left

    # 묻는 것. '가장 많이'가 날을 가리키면 최고 기록, 때를 가리키면 시간대다.
    asks_day = bool(re.search(r"날|하루|기록|요일", t))
    asks_when = bool(re.search(r"언제|몇\s*시|시간대|어느\s*때", t))
    most, t_most = _take(t, _MOST)
    least, t_least = _take(t, _LEAST)
    if plan.kind:
        pass
    elif least:
        plan.kind, t = "worst", t_least
    elif most and (asks_day or not asks_when or "걸었" in t):  # '언제 제일 많이 걸었어'는 날, '걸어'는 시간대를 묻는다
        plan.kind, t = "best", t_most
    elif asks_when and not asks_day:
        plan.kind, t = "when", t_most
    if plan.kind is None:
        for kind, pattern in (
            ("trend", r"늘었[가-힣]*|늘고[가-힣 ]*|줄었[가-힣]*|줄고[가-힣 ]*|변했[가-힣]*|달라졌[가-힣]*|추세|추이"),
            ("count", r"며칠(?:이나|이야|이에요)?|몇\s*(?:일|번|날)(?:이나|이야|이에요)?|횟수"),
            ("total", r"총|합계|모두\s*합[가-힣]*|통틀어"),
            ("average", r"평균(?:은|이)?|얼마나|얼마|몇\s*걸음(?:이나|이야)?"),
        ):
            m, rest = _take(t, pattern)
            if m:
                plan.kind, t = kind, rest
                break

    found, before, t = _periods(t, today)
    if found:
        plan.date_from, plan.date_to, plan.period = found
        if before:
            plan.kind, plan.versus = "versus", before
    elif plan.kind in ("trend", "when", "average", "weekday", "weekend", "peers", "streak"):
        t = re.sub(r"요즘|최근|요새", " ", t)

    for level, pattern in _LEVEL_WORDS:
        m, rest = _take(t, pattern)
        if m:
            plan.level, t = level, rest
            break

    has_weekend, t = _take(t, r"주말")
    has_weekday, t = _take(t, r"평일")
    if has_weekend and not has_weekday:
        plan.weekend = True
    elif has_weekday and not has_weekend:
        plan.weekend = False
    for i, name in enumerate(WEEKDAY_KO, 1):
        m, rest = _take(t, f"{name}요일")
        if m:
            t = rest
            if i not in plan.weekdays:
                plan.weekdays = sorted([*plan.weekdays, i])

    # '낮은'은 시간대 낮이 아니다
    m, rest = _take(t, r"새벽|아침|저녁|낮(?![은아게추])|점심|밤")
    if m:
        plan.day_part, t = ("낮" if m[0] == "점심" else m[0]), rest

    plan.rest = _leftover(re.sub(r"요즘|최근|요새", " ", t))
    if plan.kind is None and _OVERALL.fullmatch(plan.rest) and not (plan.rest == "잘" and asks_day):  # '잘 걸은 날'은 날을 찾는 말
        plan.kind, plan.rest = "average" if plan.filtered else "report", ""
    return label(plan)


# ── 이어 묻기 ─────────────────────────────────────────────────────────

_OVERALL = re.compile(r"(?:분석|요약|정리)[가-힣]*|잘|어때[가-힣]*|어떄|어땠[가-힣]*")  # 통틀어 어떤지 묻는 말
_CARRY = re.compile(r"(?:그|이|저)\s*중(?:에서|에|엔)?|거기(?:서|에서)?|그\s*(?:때|날들?|기간|조건|안|주|달)(?:에서|에|엔|은|는)?|그건|그거")
_LINK = re.compile(r"^(?:그럼|그러면|그렇다면|그리고|근데|그런데|또|아니|혹시|음+|아)[,.\s]+")
_DROP = re.compile(r"(?:조건(?:은|을|도|만)?\s*(?:다\s*|모두\s*|전부\s*)?(?:빼|지우|지워|없애|풀어|없이)|(?:빼|지워|없애)\s*(?:줘|주세요|고\s*다시))")
_ALL = re.compile(r"전부|모두|모든|다\s*(?:빼|지우|지워|없애)|처음부터|초기화")
_FIXED = ("peers", "streak", "buddy", "report")  # 조건을 받지 않는 답
GROUPS = ("period", "days", "part", "level", "steps")
_KEEP = re.compile(r"(.+?)(?:만|은|는|을|를)?\s*남기고")  # '저녁만 남기고 다 빼줘'


def groups(plan: Plan) -> list[dict]:
    """걸려 있는 조건을 종류별로. 화면이 하나씩 뺄 수 있게 한다."""
    if plan.kind in _FIXED:
        return []
    steps = [f"{plan.min_steps:,}걸음 이상"] if plan.min_steps else []
    steps += [f"{plan.max_steps:,}걸음 이하"] if plan.max_steps else []
    said = {"period": "" if plan.versus else plan.period, "days": "·".join(day_names(plan)), "part": plan.day_part, "level": plan.level, "steps": " ".join(steps)}
    # drop: 이 조건을 빼는 말. 화면이 그대로 다음 질문으로 보낸다
    return [{"key": k, "label": said[k], "drop": f"{'보통인 날' if said[k] == '보통' else said[k]} 조건 빼줘"} for k in GROUPS if said[k]]


def _without(plan: Plan, names) -> Plan:
    out = replace(plan, weekdays=list(plan.weekdays), rest="", unsupported="")
    if "period" in names:
        out.date_from = out.date_to = out.versus = None
        out.period = ""
        if out.kind == "versus":
            out.kind = "average"
    if "days" in names:
        out.weekend, out.weekdays = None, []
    if "part" in names:
        out.day_part = ""
    if "level" in names:
        out.level = ""
    if "steps" in names:
        out.min_steps = out.max_steps = None
    return label(out)


_AGAINST_NOW = re.compile(r"^((?:지난|저번)\s*(?:주|달)|작년|어제)(?:이랑|랑|하고|과|와)\s*비교[가-힣]*(?:\s*(?:줘|주세요))?$")


def follow(prev: Plan | None, text: str, today: date) -> tuple[Plan, bool]:
    """앞 질문의 조건(prev)을 이어받을 말이면 합친 조건과 True, 새 질문이면 그 질문의 조건과 False."""
    said = _LINK.sub("", spaced(re.sub(r"\s+", " ", (text or "").strip())))
    if not (prev and prev.period):  # 견줄 기간을 하나만 댔고 앞에서 본 기간도 없으면 '지난주랑 비교해줘'는 이번 주와 견준다
        said = _AGAINST_NOW.sub(r"\1보다", said)
    if prev is None:
        return understand(_CARRY.sub(" ", said), today), False
    keep = _KEEP.match(said)
    if keep:
        named = [g["key"] for g in groups(understand(keep[1], today))]
        if named:
            return _without(prev, [g for g in GROUPS if g not in named]), True
    drop = _DROP.search(said)
    if drop:
        if _ALL.search(said):
            return _without(prev, GROUPS), True
        named = [g["key"] for g in groups(understand(said[: drop.start()] + " " + said[drop.end():], today))]
        if named == ["days"] and not (prev.weekend is not None or prev.weekdays):
            said = said[: drop.start()] + " 빼고"  # 걸려 있지 않은 '주말은 빼줘'는 평일만 보자는 말
        elif named:
            return _without(prev, named), True
    carried = _CARRY.search(said)
    cur = understand(_CARRY.sub(" ", said), today)
    if cur.unsupported or cur.kind in _FIXED:
        return cur, False
    # 앞에서 본 기간과 견주는 말: '10월에 걸은 날' 다음의 '11월이랑 비교해줘'
    against = prev.period and cur.period and not cur.versus and not prev.versus and re.search(r"비교|차이|대비|견주|보다", said)
    if against and (prev.date_from, prev.date_to) != (cur.date_from, cur.date_to):
        first, last = sorted([(prev.date_from, prev.date_to, prev.period), (cur.date_from, cur.date_to, cur.period)])
        cur.versus, cur.kind = first, "versus"
        cur.date_from, cur.date_to, cur.period = last
        cur.rest = _leftover(re.sub(r"비교[가-힣]*|차이[가-힣]*|대비|견주[가-힣]*", " ", cur.rest))
    # '지난달은?', '주말만', '평균은?'처럼 걷는다는 말 없이 조건이나 묻는 것만 댄 말은 이어 묻는 말이다
    piece = not re.search(r"걸(?!음)|걷|산책", said) and (cur.filtered or cur.kind) and not cur.rest
    if not (carried or piece) or not (cur.filtered or cur.kind):
        return cur, False
    out = replace(prev, weekdays=list(prev.weekdays), rest=cur.rest, unsupported="")
    if out.kind in _FIXED:
        out = Plan(rest=cur.rest)
    if cur.period:
        out.date_from, out.date_to, out.period, out.versus = cur.date_from, cur.date_to, cur.period, cur.versus
    if cur.weekend is not None or cur.weekdays:
        out.weekend, out.weekdays = cur.weekend, list(cur.weekdays)
    out.day_part = cur.day_part or out.day_part
    if cur.level or cur.min_steps or cur.max_steps:
        out.level, out.min_steps, out.max_steps = cur.level, cur.min_steps, cur.max_steps
    out.kind = cur.kind or out.kind
    if cur.kind != "versus" and (cur.kind or cur.period):
        out.versus = None
    if not cur.kind and (
        (out.kind == "versus" and not out.versus)
        or (out.kind in ("weekend", "weekday") and (cur.weekend is not None or cur.weekdays))
        or (out.kind == "when" and cur.day_part) or (out.kind == "month" and cur.period)
    ):
        out.kind = "average"  # '주로 언제 걸어?' 다음의 '저녁은?'은 저녁에 걸은 날의 평균
    return label(out), True


def converse(questions: list[str], today: date) -> tuple[Plan | None, bool]:
    """앞 질문들과 지금 질문 → (지금 질문의 조건, 이어 물은 말인지). 서버는 대화를 저장하지 않으므로 매번 처음부터 푼다."""
    before: Plan | None = None
    plan, joined = None, False
    for text in questions:
        plan, joined = follow(before, text, today)
        if not plan.unsupported and (plan.kind or plan.filtered) and plan.kind not in _FIXED:
            before = plan
    return plan, joined
