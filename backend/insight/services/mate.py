"""닉네임으로 묻기(F1308): '나랑 ○○이랑 얼마나 비슷해?', '나랑 제일 비슷한 사람은?'

- 남의 값은 비슷한 정도(%)만 말한다. 걸음 수도, 언제 얼마나 걷는지의 비율도 답에 넣지 않는다.
- 견주는 말에 아는 낱말이 아닌 것이 섞여 있으면 닉네임으로 보고 여기서 답을 끝낸다. AI에도 검색 서버에도 보내지 않는다.
  정말 있는 닉네임인지는 보지 않고 글자만으로 정한다(있고 없고에 따라 다르게 굴면 누가 있는지 떠볼 수 있다).
- 없는 닉네임, 랭킹에 참여하지 않는 사람, 차단한 사이, 기록이 모자란 사람은 모두 같은 말로 답한다.
예시로 둘러보기(frontend/src/demo/mate.js)가 같은 규칙과 문장을 쓰며, docs/contract/mate-cases.json 으로 함께 시험한다.
"""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from datetime import date

from .query import spaced, understand

PRIVATE = "private"  # 다른 사람의 걸음을 묻거나 남들끼리 견주는 말
MAX_NAME = 20
MAX_NAMES = 24
BUDDIES = {"모찌", "요피", "루미", "디노", "하루", "당근", "호두", "토리", "레비", "머랭"}  # 앱의 캐릭터. 아는 낱말과 같은 이름(하루)도 있다

_ASKS = re.compile(r"비슷|닮|유사|똑같|같(?:아|은지|은가|은\s*편|나|냐|을까)|비교|소울\s*메이트|차이|달라|다른(?:지|가|\s*편)|다를까")
_CLOSEST = re.compile(r"소울\s*메이트|비슷한\s*(?:사람|분|산책러|친구|유저|이용자|애)|누구|누가")
_VERY = re.compile(r"(?:가장|제일|젤)\s*(?:비슷|닮|유사|똑같)")
_MINE = re.compile(r"걸|걷|산책|펫|캐릭터|댕댕이|최애")  # 내 기록이나 함께 걸은 캐릭터를 묻는 말
_QUOTED = re.compile(r"['\"‘“「『]([^'\"’”」』]{1,20})['\"’”」』]")
_PERSON = r"(?:닉네임|이름|사람|분|유저|이용자|친구|애|산책러)"
_CALLED = re.compile(r"^(.+?)\s*(이)?(?:라는|라고\s*하는)\s*" + _PERSON)
_NAMED = re.compile(r"(?:닉네임|이름)(?:이|은)?\s+(.+?)(이)?(?:인|이란)\s*" + _PERSON)
_SIR = re.compile(r"^(.+)님(?:이랑|랑|하고|과|와|보다|은|는|이|가|도|의|을|를){0,3}$")
_ME = re.compile(r"(?:나|저)(?:랑|하고|와)?(?:은|는|도|의|를|한테|보다|보단)?|내가?|제가?|내랑|우리|둘이?|서로")
_WITH_ME = re.compile(r"(?:나|저)(?:랑|하고|와)(?:은|는|도)?|내랑|우리|둘이?|서로")
_JOINED = re.compile(r".+(?:랑|하고|과|와)(?:은|는|도|만)?")
_THAN = re.compile(r".+(?:보다|보단)(?:는|도)?")
_SUBJECT = re.compile(r".+(?:은|는|이|가)(?<!하는)(?<!되는)(?<!있는)(?<!없는)")
_PARTICLE = re.compile(r"(?:하고|랑|과|와|보다|보단|은|는|이|가|도|의|을|를|만)$")

# 닉네임이 아닌 말. 무리를 가리키는 말(_CROWD)과 때·걸음·묻는 말(_WORDS)
_CROWD = "또래|남|다른|사람|이용자|사용자|유저|친구|전체|평균|모두|다들|모든|누구|누가|어떤|대부분|상위|앱|소울메이트|소울|메이트"
_WORDS = "|".join([
    r"이번|지난|저번|다음|최근|요즘|요새|예전|옛날|이전|전|평소|평상시|보통|원래|하루|매일|어제|오늘|그제|그저께|엊그제|작년|재작년|올해",
    r"(?:지지난|저저번|지난|이번|저번)(?:주|달|주말|해)|지지난|저저번|상반기|하반기|불금|전(?:월|주|날|년)|[월주연]초|[월주연]말|그날|그때|이때|첫날|추석|설날?|크리스마스|성탄절|생일|휴가|여행|출근|퇴근|시험|운동|주말|평일|휴일|공휴일|연휴|방학|명절|주|달|해|초|말|중순|이맘때|처음|마지막|첫|봄|여름|가을|겨울",
    r"새벽|아침|점심|낮|오전|오후|저녁|밤|[월화수목금토일]요일|요일|무슨|어느|언제|날|날짜|때|시간|시간대",
    r"[0-9,]+(?:일|주|달|개월|년|월|시간|시|분|천|만|보|걸음|퍼센트|프로|%|명|번|위)*|[일이삼사오육칠팔구]?[천만]?\s*보|[천만]",
    r"걸음|걸음수|수|걷기|걷는|걸은|걸었[가-힣]*|걸어[가-힣]*|산책(?:하는|한|했[가-힣]*|할|하기)?|산책러|기록|통계|결과|추이|추세|흐름|그래프|순위|[0-9]+/[0-9]+|패턴|습관|방식|스타일|속도|거리|양|횟수|목표|활동|활동량",
    r"최고|최저|총|합계|생각|예상|기대|기준|무엇|뭐|이것|그것|비|눈|오는|온|오면|날씨|기온|칼로리|몸무게|킬로|장소|어디[가-힣]*|코스|더운|추운|맑은|흐린|쉬는|활발한|가벼운",
    r"얼마나|얼만큼|얼마큼|얼마|몇|좀|조금|많이|더|덜|가장|제일|젤|아주|매우|꽤|진짜|정말|혹시|그냥|거의|완전|약간|별로|안|못|잘|자주",
    r"많은|적은|적게|주로|한|두|세|네|다섯|늘[어었고][가-힣]*|줄[어었고][가-힣]*|변화|어때[가-힣]*|어떻게|어떤가[가-힣]*|커요?|큰가?요?|왜|이유|또|그럼|비슷[가-힣]*|닮[가-힣]*|유사[가-힣]*|비교[가-힣]*|똑같[가-힣]*|같(?:이|아요?|은(?:지|가|데)?|나요?|냐|을까요?)|차이[가-힣]*|다른[지가]|다를까|달라[가-힣]*",
    r"알려[가-힣]*|보여[가-힣]*|말해[가-힣]*|궁금[가-힣]*|줘요?|있[어나을][가-힣]*|없[어나을][가-힣]*|정도|편|것|거|게|건|하면|해|해줘[가-힣]*|해봐",
    r"퍼센트|프로|닉네임|이름|중|중에|중에서|대비",
])
# '나랑'이 있을 때도 이름일 수 없는 묻는 말. 나머지 아는 낱말(하루, 밤 산책)은 '나랑'과 함께면 닉네임으로 본다
_ASKING = r"얼마나|얼만큼|얼마큼|몇|좀|많이|더|덜|아주|진짜|정말|혹시|완전|약간|퍼센트|프로|정도|편|것|거|게|건|걷는|걸음|걸음수|시간|시간대|패턴|습관|방식|스타일|비슷[가-힣]*|닮[가-힣]*|유사[가-힣]*|비교[가-힣]*|똑같[가-힣]*|같[가-힣]*|차이[가-힣]*|다른[지가]|다를까|달라[가-힣]*|알려[가-힣]*|보여[가-힣]*|말해[가-힣]*|궁금[가-힣]*|줘요?|있[가-힣]+|닉네임|이름|어때[가-힣]*"
_TAIL = r"(?:이랑|랑|하고|과|와|보다|보단|들|은|는|이|가|도|의|을|를|만|에|에는|에서|엔|로|으로|야|이야|예요|이에요|인데|인지|인가|이고|쯤|끼리|마다|까지|부터|만큼|처럼){0,4}"  # 끝없이 되풀이하면(이랑=이+랑) 긴 질문에서 멈춘 듯 느려진다
# 닉네임이 아닌 것이 분명한 말. 대화에 닉네임이 나온 뒤에도 이런 말로만 물으면 AI가 답한다
_PLAIN = (
    r"이유|설명|분석|요약|정리|추천|조언|비결|칭찬|별명|데이터|숫자|자료|기준|계산|자세[가-힣]*|게으[가-힣]*|부지런[가-힣]*|꾸준[가-힣]*|잘[가-힣]{0,3}|건강[가-힣]*|부족[가-힣]*|충분[가-힣]*|"
    r"(?:설명|분석|요약|정리|추천|계산|비교|칭찬)[해하][가-힣]*|뭐[가-힣]*|뭔[가-힣]*|왜[가-힣]*|어떤[가-힣]*|어떻게[가-힣]*|얼마[가-힣]*|언제[가-힣]*|찾아[가-힣]*|걷[고지다던]?[가-힣]*|걸[을음어었은][가-힣]*|"
    r"넘[가-힣]*|이상|이하|미만|연속[가-힣]*|할|다시|그럼|그러면|근데|그런데|그리고|그래서|그중[가-힣]*|거기[가-힣]*|아니[가-힣]*|말고|빼고|빼줘|남기고|조건|해봐[가-힣]*|해주라|주라|줄래[가-힣]*|싶[가-힣]*|나온|나왔[가-힣]*|높[가-힣]*|그럴[가-힣]*|그런[가-힣]*|이런[가-힣]*|저런[가-힣]*|그거[가-힣]*|이거[가-힣]*|낮[아은]?[가-힣]*"
)
_CHAT = r"고마[가-힣]*|감사[가-힣]*|안녕[가-힣]*|신기[가-힣]*|대박|우와|와|오|헐|음|아하|좋[가-힣]*|굿|그래[가-힣]*|그렇[가-힣]*|응|넵?|네네|오케이|도와[가-힣]*|반가[가-힣]*|재밌[가-힣]*|웃기[가-힣]*"
_IS_PLAIN = re.compile(f"(?:{_PLAIN}|{_CHAT}){_TAIL}")
_IS_CROWD = re.compile(f"(?:{_CROWD}){_TAIL}")
_IS_ASKING = re.compile(f"(?:{_ASKING}){_TAIL}")
_IS_KNOWN = re.compile(f"(?:{_CROWD}|{_WORDS}){_TAIL}")


def _tidy(text: str) -> str:
    """자모가 풀린 글자와 보이지 않는 글자, 문장 끝의 부호·ㅋㅋ를 고르고, 붙여 쓴 '두부랑비슷해'를 띄운다."""
    t = unicodedata.normalize("NFC", text or "")
    t = "".join(" " if unicodedata.category(c) in ("Cc", "Cf") else c for c in t)
    t = re.sub(r"[ㄱ-ㅎㅏ-ㅣ^;]+", " ", t)
    t = re.sub(r"[?!.,~…]+(?=\s|$)", " ", t)
    t = re.sub(r"(랑|하고|과|와)(?=비슷|닮|유사|똑같|비교)", r"\1 ", t)
    t = re.sub(r"(^|\s)([나저]랑)(?!(?:은|는|도|만)?(?:\s|$))", r"\1\2 ", t)
    t = re.sub(r"\s+님(?=이랑|랑|하고|과|와|은|는|이|가|도|의|보다|\s|$)", "님", t)
    return re.sub(r"\s+", " ", t).strip()


def _known(words: list[str]) -> bool:
    return all(_IS_KNOWN.fullmatch(w) for w in words)


def _names(*phrases: list[str] | str) -> list[str]:
    """닉네임 후보를 긴 것부터: 앞뒤의 아는 낱말을 떼고, 끝의 조사를 하나씩 뗀다. '요즘 밤이랑' → …, 밤이랑, 밤이, 밤."""
    out: list[str] = []
    for phrase in phrases:
        words = phrase.split() if isinstance(phrase, str) else list(phrase)
        forms = [words]
        for end in (-1, 0):
            cut = list(forms[-1])
            while len(cut) > 1 and _IS_KNOWN.fullmatch(cut[end]):
                cut.pop(end)
            forms.append(cut)
        for form in forms:
            name = " ".join(form)
            for _ in range(5):
                out.append(name)
                short = _PARTICLE.sub("", name).strip()
                if not short or short == name:
                    break
                name = short
    return [n for n in dict.fromkeys(out) if 0 < len(n) <= MAX_NAME][:MAX_NAMES]


# 누가 얼마나 걸었는지 묻는 말. '무릎이 아픈데 걸어도 돼?', '나한테 맞는 걸음 추천해줘'는 아니다
_STEPS_OF = re.compile(r"걸었|걸은|걸어(?!도|야|볼|보)|걷(?:는\s*(?:지|편|시간|때|사람)|나|니|지|고\s*있)|(?:얼마나|몇|많이|잘|언제)\s*(?:걸|걷)|걸음\s*(?:수)?(?:은|는|이|가|도|을|를)?\s*(?:얼마|몇|어때|어떄|알려|보여|궁금|많|적|평균)")
_I_WALK = re.compile(r"(?:^|\s)(?:내가|제가)(?=\s)")


def _about_other(t: str, tokens: list[str], parts: list[list[str]], with_me: bool) -> bool:
    """견주는 말은 없지만 이름을 대고 남의 걸음을 묻는 말: '두부보다 많이 걸었어?', '두부는 얼마나 걸었어?'."""
    strange = [w for w in tokens if not _ME.fullmatch(w) and not _known([w])]
    if any(_THAN.fullmatch(w) or (with_me and _JOINED.fullmatch(w)) for w in strange):
        return True
    if strange and re.search(r"(?:^|\s)[나저]보다", t):
        return True
    if _I_WALK.search(t):
        return False  # '내가 …'라고 했으니 걷는 사람은 나다
    first = [next((w for w in p if not _known([w])), None) for p in parts]
    return bool(_STEPS_OF.search(t)) and any(w and _SUBJECT.fullmatch(w) for w in first)


# '7월이랑8월비교'처럼 때와 때를 견주는 말
_TWO_TIMES = re.compile(r"(?:월|주|달|말|일|해|년|초|반기)(?:(?:이랑|랑|하고|과|와)\s+(?:\d|이번|지난|저번|평일|주말|[월화수목금토일]요일|비교|작년|올해|[상하]반기)|\s\d{1,2}월)")


def mate_names(text: str) -> list[str] | str | None:
    """누구와 비슷한지 묻는 말이면 닉네임 후보(긴 것부터), 가장 비슷한 사람을 물으면 [],
    다른 사람의 걸음을 묻거나 남들끼리 견주면 PRIVATE, 내 기록에 대한 질문이면 None."""
    t = _tidy(text)
    got, wide = _mate(t), spaced(t)
    if wide == t:
        return got
    # 붙여 쓴 말은 띄워서 한 번 더 읽는다: '많이걸은날은 언제야'는 내 기록이고, '두부는얼마나걸었어'는 남의 걸음이다
    again = _mate(wide)
    if again is None and (got == PRIVATE or (got and _TWO_TIMES.search(wide))):
        return None
    return again if got is None else got


def _mate(t: str) -> list[str] | str | None:
    tokens = t.split()
    with_me = any(_WITH_ME.fullmatch(w) for w in tokens)
    parts: list[list[str]] = [[]]  # '나랑' 같은 말에서 끊은 토막
    for w in tokens:
        if _ME.fullmatch(w):
            parts.append([])
        else:
            parts[-1].append(w)
    parts = [p for p in parts if p]
    asks = bool(_ASKS.search(t))

    m = _QUOTED.search(t)
    if asks and m and (with_me or not _known(m[1].split())):
        return _names(m[1])
    for part in parts:
        body = " ".join(part)
        m = _CALLED.search(body) or _NAMED.search(body)
        if m:
            return _names(m[1] + "이", m[1]) if asks and m[2] else _names(m[1]) if asks else PRIVATE
        for i, w in enumerate(part):
            m = _SIR.fullmatch(w)
            if m:
                before = part[:i]
                return _names([*before, m[1] + "님"], [*before, m[1]]) if asks else PRIVATE
    if not asks:
        return PRIVATE if _about_other(t, tokens, parts, with_me) else None

    joined = []  # '○○이랑'으로 끝나는 토막, 뒤에 있는 것부터
    for part in parts:
        ends = [i for i, w in enumerate(part) if _JOINED.fullmatch(w) or _THAN.fullmatch(w)]
        joined += [part[: i + 1] for i in reversed(ends)]
    strange = [p for p in joined if not _known(p)]
    if strange:
        if not with_me and sum(not _known([w]) for w in tokens if _JOINED.fullmatch(w) and not _ME.fullmatch(w)) > 1:
            return PRIVATE
        return _names(*strange)
    if with_me and joined and not any(_IS_CROWD.fullmatch(w) for p in joined for w in p):
        return _names(*joined)  # '나랑 밤이랑': 나와 견주니 때가 아니라 닉네임이다
    if _CLOSEST.search(t) or (with_me and _VERY.search(t)):
        return []
    left = [p for p in parts if not _known(p)]
    if left:
        return _names(*left)
    if with_me and not any(_IS_CROWD.fullmatch(w) for w in tokens) and not re.search(r"의\s[나저]랑", t):
        # 아는 낱말로만 된 닉네임: '하루는 나랑 비슷해?', '나랑 밤 산책 비슷해?'
        after = next(i for i, w in enumerate(tokens) if _WITH_ME.fullmatch(w))
        rest = [tokens[after + 1:]] + ([tokens[:after]] if after and _SUBJECT.fullmatch(tokens[after - 1]) else [])
        named = [[w for w in p if not _IS_ASKING.fullmatch(w)] for p in rest]
        if any(named):
            return _names(*[p for p in named if p])
    return None


_BESIDE_ME = re.compile(r"(?:^|\s)(?:[나저내]랑|[나저](?:하고|와))(?:은|는|도)?(?=\s|$)")
_LEAD = re.compile(r"^(?:그럼|그러면|그렇다면|그리고|근데|그런데|또|아니|혹시)\s+")
_NAME_ONLY = re.compile(r"\S+(?:\s\S+){0,2}?(?:은|는|도|랑|하고|과|와|님)(?:요)?")  # '달리는 곰은'처럼 이름만 바꿔 댄 말
# 바로 앞에서 닉네임으로 물었을 때만 본다
_WHY = re.compile(r"이유|왜|설명|자세|근거|어째서|기준|무슨\s*(?:뜻|말|소리)|어떻게\s*(?:계산|알|구|정|나온|나왔|뽑|고르|골|찾)|(?:뭐가|어디가|어떤\s*(?:점|게|면))")
_WHAT_IS = re.compile(r"소울\s*메이트(?:가|는|란|이란|라는\s*(?:게|건))?\s*(?:뭐|뭔|무엇|무슨\s*뜻)")
_THEM = re.compile(r"(?:^|\s)(?:(?:그|이|저)\s*(?:사람|분|친구|애|산책러)|걔|얘|쟤|상대)(?:님)?(?:은|는|이|가|도|의|보다|랑|이랑|하고)*(?=\s|$)")


@dataclass
class Talk:
    names: list[str] | str | None  # 마지막 질문의 mate_names
    kept: list[str] = field(default_factory=list)  # 닉네임 이야기를 뺀 앞 질문들
    plain: list[int] = field(default_factory=list)  # kept 중 AI에 함께 보내도 되는 질문의 자리(questions에서)
    why: bool = False  # 바로 앞에서 본 비슷한 정도의 까닭을 묻는 말
    doubt: bool = False  # 닉네임일 수 있는 낱말이 있다. 검색 서버에도 AI에도 보내지 않는다. 앱에 있는 닉네임인지는 chat.py가 한 번 더 본다


def _strange(text: str) -> list[str]:
    """누가 봐도 닉네임이 아닌 말을 뺀 낱말들"""
    words = spaced(_tidy(text)).split()
    return [w for w in words if not (_ME.fullmatch(w) or _IS_KNOWN.fullmatch(w) or _IS_PLAIN.fullmatch(w))]


def _again(text: str, today: date) -> list[str] | None:
    """닉네임으로 물은 다음의 '그럼 두부는?', 견주는 말을 줄인 '나랑 두부는?'도 닉네임이다. 조건이나 통계를 묻는 말이면 None."""
    t = _LEAD.sub("", _tidy(text))
    if not (_NAME_ONLY.fullmatch(t) or _BESIDE_ME.search(t)) or not _strange(t):
        return None
    plan = understand(t, today)
    if not plan.rest or plan.unsupported or _MINE.search(t):
        return None
    got = mate_names(f"{t} 비슷해?")
    return got if isinstance(got, list) and got else None


def _doubtful(text: str) -> bool:
    """닉네임일 수 있는 낱말이 든 말인가: 낱말 하나만 댄 '두부는?', '내가 … 두부는 …'."""
    t = _LEAD.sub("", _tidy(text))
    alone = re.fullmatch(r"\S+(?:은|는|랑|하고)", spaced(t))
    mine = _I_WALK.search(t) and any(_SUBJECT.fullmatch(w) and w.endswith(("은", "는")) for w in _strange(t))
    return bool((alone or mine) and _strange(t))


def talk_names(questions: list[str], today: date) -> Talk:
    """대화 전체에서 닉네임 이야기를 가려낸다."""
    kept, doubtful, told = [], [], []  # told: 앞에서 댄 닉네임들
    names, why = None, False
    for i, text in enumerate(questions):
        before, names, why = names, mate_names(text), False
        t = _tidy(text)
        if before is not None and names is None:
            if _THEM.search(t):
                names = before if _ASKS.search(t) else PRIVATE
            elif _WHY.search(t) and (_ASKS.search(t) or not _MINE.search(t)) and not _strange(t):
                names, why = before, True
        if names is None and (before is not None or _BESIDE_ME.search(t)):
            names = _again(text, today)
        if isinstance(names, list) and (_WHAT_IS.search(t) or _WHY.search(t)):
            why = True  # '나랑 두부랑 왜 비슷해?', '소울메이트는 어떻게 뽑아?'
        if names is not None:
            told += [n for n in names if len(n) > 1 and _strange(n)] if names != PRIVATE else []
            continue
        kept.append(i)
        # 닉네임일 수 있는 말: 낱말 하나만 댄 말, 앞에서 댄 닉네임이 든 말, 닉네임 이야기 바로 뒤에 모르는 낱말로만 한 말
        if _doubtful(text) or any(n in t for n in told) or (before is not None and _strange(text) and not _MINE.search(t)):
            doubtful.append(i)
    last = len(questions) - 1
    return Talk(names, [questions[i] for i in kept if i != last], plain=[i for i in kept if i != last and i not in doubtful],
                why=why, doubt=last in doubtful)


_PARTNER = re.compile(r"^(?:(?:내가|나는|나|제가|저는)\s+)?(\S+?)(?:이랑|랑|하고|과|와)(?:은|는)?\s+(?:(?:같이|함께|이번|지난|요즘)\S*\s+)*(?:얼마나|얼마큼|몇|많이|같이|함께)?.*걸")


def partner(text: str) -> str | None:
    """'모찌랑 얼마나 걸었어?' → '모찌'. 함께 걸은 캐릭터의 걸음을 묻는 말이 아니면 None."""
    t = spaced(_tidy(text))
    m = _PARTNER.search(t)
    if not m or _ASKS.search(t) or _ME.fullmatch(m[1]) or _BESIDE_ME.search(t) or _TWO_TIMES.search(t) or _IS_CROWD.fullmatch(m[1]):
        return None
    return m[1] if m[1] in BUDDIES or not _IS_KNOWN.fullmatch(m[1]) else None


def nicknames_in(text: str, nicknames: list[str]) -> list[str]:
    """text에 든 닉네임. '산책'처럼 걸음을 물을 때 쓰는 말로만 된 닉네임은 닉네임을 말한 것인지 알 수 없어 뺀다."""
    t = _tidy(text).lower()
    return [n for n in nicknames if len(n) >= 2 and n.lower() in t and _strange(n)]


def _percent(score: float) -> int:
    return int(score * 100 + 0.5)


def _explain(got: dict) -> dict:
    """'이유가 뭐야?' — 무엇을 견줬고 어디가 더 닮았는지. 남이 언제 걷는지는 말하지 않는다."""
    name, score = got["nickname"], _percent(got["score"])
    text = "비슷한 정도는 최근 4주 동안 하루 중 언제 걷는지와 무슨 요일에 많이 걷는지, 두 가지를 견줘서 계산해요."
    bars = [{"label": "둘을 합친 것", "value": score, "strong": True}]
    if got.get("parts") is not None:
        parts, days = _percent(got["parts"]), _percent(got["days"])
        text += f" {name} 님과는 시간대가 {parts}%, 요일이 {days}% 비슷해서 "
        text += "둘 다 고르게 닮았어요." if abs(parts - days) < 3 else "시간대가 더 닮았어요." if parts > days else "요일이 더 닮았어요."
        bars += [{"label": "시간대", "value": parts, "strong": False}, {"label": "요일", "value": days, "strong": False}]
    if got.get("average") is not None:
        mean = _percent(got["average"])
        text += f" 다른 산책러들과는 평균 {mean}% 비슷해요."
        bars.append({"label": "산책러 평균", "value": mean, "strong": False})
    return {"text": text, "facts": {"label": f"{name} 님과 비슷한 정도", "value": score, "unit": "%", "bars": bars if len(bars) > 1 else [], "bar_unit": "%"}}


def reply(got: dict, why: bool = False) -> dict:
    """got: stats.compare()의 결과 → {"text", "facts"}. why: 까닭을 물었다."""
    state = got["state"]
    if why and state == PRIVATE:
        return {"facts": None, "text": "걸음 수와 걷는 시간은 본인만 볼 수 있는 기록이라서 그래요. 나와 얼마나 비슷한지는 닉네임으로 물어볼 수 있어요."}
    if why and state == "ok":
        return _explain(got)
    if state != "ok":
        return {"facts": None, "text": {
            "few": "아직 비교할 기록이 모자라요. 최근 4주에 7일 이상 걸으면 다음 날부터 비교할 수 있어요.",
            "me": "그건 내 닉네임이에요. 다른 사람의 닉네임으로 물어봐 주세요.",
            "many": "같은 닉네임을 쓰는 사람이 여럿이라 누구인지 알 수 없어요.",
            PRIVATE: "다른 사람의 걸음은 알려 드리지 않아요. 나와 얼마나 비슷한지는 닉네임으로 물어볼 수 있어요. 내 걸음이 궁금하면 '내가'를 넣어 다시 물어봐 주세요.",
            "alone": "아직 닉네임을 보여 드릴 수 있는 비슷한 산책러가 없어요. 내일 다시 찾아볼게요.",
        }.get(state, "그 닉네임은 비교할 수 있는 사람 중에 없어요. 앱 전체 랭킹에 참여하고 최근 4주에 7일 이상 걸은 사람만 비교할 수 있어요.")}
    name, score = got["nickname"], _percent(got["score"])
    top = got.get("soulmate")
    closest = bool(top) and top["nickname"] == name
    text = f"내 걸음 소울메이트는 {name} 님이에요. 걷는 패턴이 {score}% 비슷해요." if closest else f"{name} 님과는 걷는 패턴이 {score}% 비슷해요."
    if got.get("parts") is not None:
        text += f" 걷는 시간대는 {_percent(got['parts'])}%, 요일은 {_percent(got['days'])}% 비슷해요."
    bars = [{"label": name, "value": score, "strong": True}]
    if top and not closest:
        bars.append({"label": "소울메이트", "value": _percent(top["score"]), "strong": False})
    if got.get("average") is not None:
        bars.append({"label": "산책러 평균", "value": _percent(got["average"]), "strong": False})
    return {"text": text, "facts": {"label": f"{name} 님과 비슷한 정도", "value": score, "unit": "%",
                                    "bars": bars if len(bars) > 1 else [], "bar_unit": "%"}}
