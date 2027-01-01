import { spaced, understand } from './understand.js'

// 닉네임으로 묻기. backend/insight/services/mate.py와 같은 규칙과 문장이다(예시로 둘러보기에서 서버 대신 쓰고, 산책 일기의 묻기(lib/mateAsk.js)는 닉네임을 알아보는 데 쓴다).
// 두 쪽 모두 docs/contract/mate-cases.json 으로 시험한다. 규칙을 바꾸면 양쪽을 함께 고친다.
export const PRIVATE = 'private' // 다른 사람의 걸음을 묻거나 남들끼리 견주는 말
const MAX_NAME = 20
const MAX_NAMES = 24

export const ASKS = /비슷|닮|유사|똑같|같(?:아|은지|은가|은\s*편|나|냐|을까)|비교|소울\s*메이트|차이|달라|다른(?:지|가|\s*편)|다를까/
const CLOSEST = /소울\s*메이트|비슷한\s*(?:사람|분|산책러|친구|유저|이용자|애)|누구|누가/
const VERY = /(?:가장|제일|젤)\s*(?:비슷|닮|유사|똑같)/
const MINE = /걸|걷|산책|펫|캐릭터|댕댕이|최애/ // 내 기록이나 함께 걸은 캐릭터를 묻는 말
const QUOTED = /['"‘“「『]([^'"’”」』]{1,20})['"’”」』]/
const PERSON = String.raw`(?:닉네임|이름|사람|분|유저|이용자|친구|애|산책러)`
const CALLED = new RegExp(String.raw`^(.+?)\s*(이)?(?:라는|라고\s*하는)\s*${PERSON}`)
const NAMED = new RegExp(String.raw`(?:닉네임|이름)(?:이|은)?\s+(.+?)(이)?(?:인|이란)\s*${PERSON}`)
const SIR = /^(.+)님(?:이랑|랑|하고|과|와|보다|은|는|이|가|도|의|을|를){0,3}$/
const ME = /^(?:(?:나|저)(?:랑|하고|와)?(?:은|는|도|의|를|한테|보다|보단)?|내가?|제가?|내랑|우리|둘이?|서로)$/
const WITH_ME = /^(?:(?:나|저)(?:랑|하고|와)(?:은|는|도)?|내랑|우리|둘이?|서로)$/
const JOINED = /^.+(?:랑|하고|과|와)(?:은|는|도|만)?$/
const THAN = /^.+(?:보다|보단)(?:는|도)?$/
const SUBJECT = /^.+(?:은|는|이|가)(?<!하는)(?<!되는)(?<!있는)(?<!없는)$/
const PARTICLE = /(?:하고|랑|과|와|보다|보단|은|는|이|가|도|의|을|를|만)$/

// 닉네임이 아닌 말. 무리를 가리키는 말(CROWD)과 때·걸음·묻는 말(WORDS)
const CROWD =
  '또래|남|다른|사람|이용자|사용자|유저|친구|전체|평균|모두|다들|모든|누구|누가|어떤|대부분|상위|앱|소울메이트|소울|메이트'
const WORDS = [
  String.raw`이번|지난|저번|다음|최근|요즘|요새|예전|옛날|이전|전|평소|평상시|보통|원래|하루|매일|어제|오늘|그제|그저께|엊그제|작년|재작년|올해`,
  String.raw`(?:지지난|저저번|지난|이번|저번)(?:주|달|주말|해)|지지난|저저번|상반기|하반기|불금|전(?:월|주|날|년)|[월주연]초|[월주연]말|그날|그때|이때|첫날|추석|설날?|크리스마스|성탄절|생일|휴가|여행|출근|퇴근|시험|운동|주말|평일|휴일|공휴일|연휴|방학|명절|주|달|해|초|말|중순|이맘때|처음|마지막|첫|봄|여름|가을|겨울`,
  String.raw`새벽|아침|점심|낮|오전|오후|저녁|밤|[월화수목금토일]요일|요일|무슨|어느|언제|날|날짜|때|시간|시간대`,
  String.raw`[0-9,]+(?:일|주|달|개월|년|월|시간|시|분|천|만|보|걸음|퍼센트|프로|%|명|번|위)*|[일이삼사오육칠팔구]?[천만]?\s*보|[천만]`,
  String.raw`걸음|걸음수|수|걷기|걷는|걸은|걸었[가-힣]*|걸어[가-힣]*|산책(?:하는|한|했[가-힣]*|할|하기)?|산책러|기록|통계|결과|추이|추세|흐름|그래프|순위|[0-9]+/[0-9]+|패턴|습관|방식|스타일|속도|거리|양|횟수|목표|활동|활동량`,
  String.raw`최고|최저|총|합계|생각|예상|기대|기준|무엇|뭐|이것|그것|비|눈|오는|온|오면|날씨|기온|칼로리|몸무게|킬로|장소|어디[가-힣]*|코스|더운|추운|맑은|흐린|쉬는|활발한|가벼운`,
  String.raw`얼마나|얼만큼|얼마큼|얼마|몇|좀|조금|많이|더|덜|가장|제일|젤|아주|매우|꽤|진짜|정말|혹시|그냥|거의|완전|약간|별로|안|못|잘|자주`,
  String.raw`많은|적은|적게|주로|한|두|세|네|다섯|늘[어었고][가-힣]*|줄[어었고][가-힣]*|변화|어때[가-힣]*|어떻게|어떤가[가-힣]*|커요?|큰가?요?|왜|이유|또|그럼|비슷[가-힣]*|닮[가-힣]*|유사[가-힣]*|비교[가-힣]*|똑같[가-힣]*|같(?:이|아요?|은(?:지|가|데)?|나요?|냐|을까요?)|차이[가-힣]*|다른[지가]|다를까|달라[가-힣]*`,
  String.raw`알려[가-힣]*|보여[가-힣]*|말해[가-힣]*|궁금[가-힣]*|줘요?|있[어나을][가-힣]*|없[어나을][가-힣]*|정도|편|것|거|게|건|하면|해|해줘[가-힣]*|해봐`,
  String.raw`퍼센트|프로|닉네임|이름|중|중에|중에서|대비`,
].join('|')
// '나랑'이 있을 때도 이름일 수 없는 묻는 말. 나머지 아는 낱말(하루, 밤 산책)은 '나랑'과 함께면 닉네임으로 본다
const ASKING =
  '얼마나|얼만큼|얼마큼|몇|좀|많이|더|덜|아주|진짜|정말|혹시|완전|약간|퍼센트|프로|정도|편|것|거|게|건|걷는|걸음|걸음수|시간|시간대|패턴|습관|방식|스타일|비슷[가-힣]*|닮[가-힣]*|유사[가-힣]*|비교[가-힣]*|똑같[가-힣]*|같[가-힣]*|차이[가-힣]*|다른[지가]|다를까|달라[가-힣]*|알려[가-힣]*|보여[가-힣]*|말해[가-힣]*|궁금[가-힣]*|줘요?|있[가-힣]+|닉네임|이름|어때[가-힣]*'
const TAIL =
  '(?:이랑|랑|하고|과|와|보다|보단|들|은|는|이|가|도|의|을|를|만|에|에는|에서|엔|로|으로|야|이야|예요|이에요|인데|인지|인가|이고|쯤|끼리|마다|까지|부터|만큼|처럼){0,4}' // 끝없이 되풀이하면(이랑=이+랑) 긴 질문에서 멈춘 듯 느려진다
// 닉네임이 아닌 것이 분명한 말. 대화에 닉네임이 나온 뒤에도 이런 말로만 물으면 AI가 답한다(예시에서는 AI를 쓰지 않는다)
const PLAIN =
  '이유|설명|분석|요약|정리|추천|조언|비결|칭찬|별명|데이터|숫자|자료|기준|계산|자세[가-힣]*|게으[가-힣]*|부지런[가-힣]*|꾸준[가-힣]*|잘[가-힣]{0,3}|건강[가-힣]*|부족[가-힣]*|충분[가-힣]*|(?:설명|분석|요약|정리|추천|계산|비교|칭찬)[해하][가-힣]*|뭐[가-힣]*|뭔[가-힣]*|왜[가-힣]*|어떤[가-힣]*|어떻게[가-힣]*|얼마[가-힣]*|언제[가-힣]*|찾아[가-힣]*|걷[고지다던]?[가-힣]*|걸[을음어었은][가-힣]*|넘[가-힣]*|이상|이하|미만|연속[가-힣]*|할|다시|그럼|그러면|근데|그런데|그리고|그래서|그중[가-힣]*|거기[가-힣]*|아니[가-힣]*|말고|빼고|빼줘|남기고|조건|해봐[가-힣]*|해주라|주라|줄래[가-힣]*|싶[가-힣]*|나온|나왔[가-힣]*|높[가-힣]*|그럴[가-힣]*|그런[가-힣]*|이런[가-힣]*|저런[가-힣]*|그거[가-힣]*|이거[가-힣]*|낮[아은]?[가-힣]*|고마[가-힣]*|감사[가-힣]*|안녕[가-힣]*|신기[가-힣]*|대박|우와|와|오|헐|음|아하|좋[가-힣]*|굿|그래[가-힣]*|그렇[가-힣]*|응|넵?|네네|오케이|도와[가-힣]*|반가[가-힣]*|재밌[가-힣]*|웃기[가-힣]*'
const IS_PLAIN = new RegExp(`^(?:${PLAIN})${TAIL}$`)
const IS_CROWD = new RegExp(`^(?:${CROWD})${TAIL}$`)
const IS_ASKING = new RegExp(`^(?:${ASKING})${TAIL}$`)
const IS_KNOWN = new RegExp(`^(?:${CROWD}|${WORDS})${TAIL}$`)

/** 자모가 풀린 글자와 보이지 않는 글자, 문장 끝의 부호·ㅋㅋ를 고르고, 붙여 쓴 '두부랑비슷해'를 띄운다. */
function tidy(text) {
  return String(text ?? '')
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
    .replace(/[ㄱ-ㅎㅏ-ㅣ^;]+/g, ' ')
    .replace(/[?!.,~…]+(?=\s|$)/g, ' ')
    .replace(/(랑|하고|과|와)(?=비슷|닮|유사|똑같|비교)/g, '$1 ')
    .replace(/(^|\s)([나저]랑)(?!(?:은|는|도|만)?(?:\s|$))/g, '$1$2 ')
    .replace(/\s+님(?=이랑|랑|하고|과|와|은|는|이|가|도|의|보다|\s|$)/g, '님')
    .replace(/\s+/g, ' ')
    .trim()
}

const known = (words) => words.every((w) => IS_KNOWN.test(w))

/** 닉네임 후보를 긴 것부터: 앞뒤의 아는 낱말을 떼고, 끝의 조사를 하나씩 뗀다. '요즘 밤이랑' → …, 밤이랑, 밤이, 밤. */
function namesOf(...phrases) {
  const out = []
  for (const phrase of phrases) {
    const words = typeof phrase === 'string' ? phrase.split(/\s+/).filter(Boolean) : phrase
    const last = [...words]
    while (last.length > 1 && IS_KNOWN.test(last.at(-1))) last.pop()
    const both = [...last]
    while (both.length > 1 && IS_KNOWN.test(both[0])) both.shift()
    for (const form of [words, last, both]) {
      let name = form.join(' ')
      for (let i = 0; i < 5; i++) {
        out.push(name)
        const short = name.replace(PARTICLE, '').trim()
        if (!short || short === name) break
        name = short
      }
    }
  }
  const long = (n) => [...n].length
  return [...new Set(out)].filter((n) => long(n) > 0 && long(n) <= MAX_NAME).slice(0, MAX_NAMES)
}

// 누가 얼마나 걸었는지 묻는 말. '무릎이 아픈데 걸어도 돼?', '나한테 맞는 걸음 추천해줘'는 아니다
const STEPS_OF = /걸었|걸은|걸어(?!도|야|볼|보)|걷(?:는\s*(?:지|편|시간|때|사람)|나|니|지|고\s*있)|(?:얼마나|몇|많이|잘|언제)\s*(?:걸|걷)|걸음\s*(?:수)?(?:은|는|이|가|도|을|를)?\s*(?:얼마|몇|어때|어떄|알려|보여|궁금|많|적|평균)/
const I_WALK = /(?:^|\s)(?:내가|제가)(?=\s)/

/** 견주는 말은 없지만 이름을 대고 남의 걸음을 묻는 말: '두부보다 많이 걸었어?', '두부는 얼마나 걸었어?'. */
function aboutOther(t, tokens, parts, withMe) {
  const strange = tokens.filter((w) => !ME.test(w) && !known([w]))
  if (strange.some((w) => THAN.test(w) || (withMe && JOINED.test(w)))) return true
  if (strange.length && /(?:^|\s)[나저]보다/.test(t)) return true
  if (I_WALK.test(t)) return false // '내가 …'라고 했으니 걷는 사람은 나다
  return STEPS_OF.test(t) && parts.some((p) => SUBJECT.test(p.find((w) => !known([w])) ?? ''))
}

// '7월이랑8월비교'처럼 때와 때를 견주는 말
const TWO_TIMES = /(?:월|주|달|말|일|해|년|초|반기)(?:(?:이랑|랑|하고|과|와)\s+(?:\d|이번|지난|저번|평일|주말|[월화수목금토일]요일|비교|작년|올해|[상하]반기)|\s\d{1,2}월)/

/** 누구와 비슷한지 묻는 말이면 닉네임 후보(긴 것부터), 가장 비슷한 사람을 물으면 [],
 *  다른 사람의 걸음을 묻거나 남들끼리 견주면 PRIVATE, 내 기록에 대한 질문이면 null. */
export function mateNames(text) {
  const t = tidy(text)
  const got = mate(t)
  const wide = spaced(t)
  if (wide === t) return got
  // 붙여 쓴 말은 띄워서 한 번 더 읽는다: '많이걸은날은 언제야'는 내 기록이고, '두부는얼마나걸었어'는 남의 걸음이다
  const again = mate(wide)
  if (again === null && (got === PRIVATE || (got?.length && TWO_TIMES.test(wide)))) return null
  return got === null ? again : got
}

function mate(t) {
  const tokens = t.split(' ').filter(Boolean)
  const withMe = tokens.some((w) => WITH_ME.test(w))
  let parts = [[]] // '나랑' 같은 말에서 끊은 토막
  for (const w of tokens) ME.test(w) ? parts.push([]) : parts.at(-1).push(w)
  parts = parts.filter((p) => p.length)
  const asks = ASKS.test(t)

  const quoted = QUOTED.exec(t)
  if (asks && quoted && (withMe || !known(quoted[1].split(' ').filter(Boolean)))) return namesOf(quoted[1])
  for (const part of parts) {
    const body = part.join(' ')
    const m = CALLED.exec(body) ?? NAMED.exec(body)
    if (m) {
      if (!asks) return PRIVATE
      return m[2] ? namesOf(`${m[1]}이`, m[1]) : namesOf(m[1])
    }
    for (const [i, w] of part.entries()) {
      const sir = SIR.exec(w)
      if (sir) return asks ? namesOf([...part.slice(0, i), `${sir[1]}님`], [...part.slice(0, i), sir[1]]) : PRIVATE
    }
  }
  if (!asks) return aboutOther(t, tokens, parts, withMe) ? PRIVATE : null

  const joined = [] // '○○이랑'으로 끝나는 토막, 뒤에 있는 것부터
  for (const part of parts) {
    for (let i = part.length - 1; i >= 0; i--) if (JOINED.test(part[i]) || THAN.test(part[i])) joined.push(part.slice(0, i + 1))
  }
  const strange = joined.filter((p) => !known(p))
  if (strange.length) {
    if (!withMe && tokens.filter((w) => JOINED.test(w) && !ME.test(w) && !known([w])).length > 1) return PRIVATE
    return namesOf(...strange)
  }
  if (withMe && joined.length && !joined.flat().some((w) => IS_CROWD.test(w))) return namesOf(...joined) // '나랑 밤이랑'
  if (CLOSEST.test(t) || (withMe && VERY.test(t))) return []
  const left = parts.filter((p) => !known(p))
  if (left.length) return namesOf(...left)
  if (withMe && !tokens.some((w) => IS_CROWD.test(w)) && !/의\s[나저]랑/.test(t)) {
    // 아는 낱말로만 된 닉네임: '하루는 나랑 비슷해?', '나랑 밤 산책 비슷해?'
    const after = tokens.findIndex((w) => WITH_ME.test(w))
    const rest = [tokens.slice(after + 1)]
    if (after && SUBJECT.test(tokens[after - 1])) rest.push(tokens.slice(0, after))
    const named = rest.map((p) => p.filter((w) => !IS_ASKING.test(w))).filter((p) => p.length)
    if (named.length) return namesOf(...named)
  }
  return null
}

const BESIDE_ME = /(?:^|\s)(?:[나저내]랑|[나저](?:하고|와))(?:은|는|도)?(?=\s|$)/
const LEAD = /^(?:그럼|그러면|그렇다면|그리고|근데|그런데|또|아니|혹시)\s+/
const NAME_ONLY = /^\S+(?:\s\S+){0,2}?(?:은|는|도|랑|하고|과|와|님)(?:요)?$/ // '달리는 곰은'처럼 이름만 바꿔 댄 말
// 바로 앞에서 닉네임으로 물었을 때만 본다
const WHY = /이유|왜|설명|자세|근거|어째서|기준|무슨\s*(?:뜻|말|소리)|어떻게\s*(?:계산|알|구|정|나온|나왔|뽑|고르|골|찾)|(?:뭐가|어디가|어떤\s*(?:점|게|면))/
const WHAT_IS = /소울\s*메이트(?:가|는|란|이란|라는\s*(?:게|건))?\s*(?:뭐|뭔|무엇|무슨\s*뜻)/
const THEM = /(?:^|\s)(?:(?:그|이|저)\s*(?:사람|분|친구|애|산책러)|걔|얘|쟤|상대)(?:님)?(?:은|는|이|가|도|의|보다|랑|이랑|하고)*(?=\s|$)/

/** 누가 봐도 닉네임이 아닌 말을 뺀 낱말들 */
const strangeIn = (t) => spaced(t).split(' ').filter((w) => w && !(ME.test(w) || IS_KNOWN.test(w) || IS_PLAIN.test(w)))

/** 닉네임으로 물은 다음의 '그럼 두부는?', 견주는 말을 줄인 '나랑 두부는?'도 닉네임이다. 조건이나 통계를 묻는 말이면 null. */
function again(text, today) {
  const t = tidy(text).replace(LEAD, '')
  if (!(NAME_ONLY.test(t) || BESIDE_ME.test(t)) || !strangeIn(t).length) return null
  const plan = understand(t, today)
  if (!plan.rest || plan.unsupported || MINE.test(t)) return null
  const got = mateNames(`${t} 비슷해?`)
  return Array.isArray(got) && got.length ? got : null
}

/** 대화 전체에서 닉네임 이야기를 가려낸다 → { names: 마지막 질문의 mateNames, kept: 닉네임 이야기를 뺀 앞 질문들, why: 바로 앞에서 본 비슷한 정도의 까닭을 묻는 말 }
 *  서버의 talk_names는 AI에 보내도 되는 질문까지 가리지만, 예시에서는 AI를 쓰지 않는다. */
export function talkNames(questions, today) {
  const kept = []
  let names = null
  let why = false
  questions.forEach((text, i) => {
    const before = names
    const t = tidy(text)
    names = mateNames(text)
    why = false
    if (before !== null && names === null) {
      if (THEM.test(t)) names = ASKS.test(t) ? before : PRIVATE
      else if (WHY.test(t) && (ASKS.test(t) || !MINE.test(t)) && !strangeIn(t).length) [names, why] = [before, true]
    }
    if (names === null && (before !== null || BESIDE_ME.test(t))) names = again(text, today)
    if (Array.isArray(names) && (WHAT_IS.test(t) || WHY.test(t))) why = true // '나랑 두부랑 왜 비슷해?', '소울메이트는 어떻게 뽑아?'
    if (names === null && i < questions.length - 1) kept.push(text)
  })
  return { names, kept, why }
}

const PARTNER = /^(?:(?:내가|나는|나|제가|저는)\s+)?(\S+?)(?:이랑|랑|하고|과|와)(?:은|는)?\s+(?:(?:같이|함께|이번|지난|요즘)\S*\s+)*(?:얼마나|얼마큼|몇|많이|같이|함께)?.*걸/
const BUDDIES = ['모찌', '요피', '루미', '디노', '하루', '당근', '호두', '토리', '레비', '머랭'] // 앱의 캐릭터. 아는 낱말과 같은 이름(하루)도 있다

/** '모찌랑 얼마나 걸었어?' → '모찌'. 함께 걸은 캐릭터의 걸음을 묻는 말이 아니면 null */
export function partnerOf(text) {
  const t = spaced(tidy(text))
  const name = PARTNER.exec(t)?.[1]
  if (!name || ASKS.test(t) || ME.test(name) || BESIDE_ME.test(t) || TWO_TIMES.test(t) || IS_CROWD.test(name)) return null
  return BUDDIES.includes(name) || !IS_KNOWN.test(name) ? name : null
}

const percent = (score) => Math.floor(score * 100 + 0.5)
export const REFUSALS = {
  few: '아직 비교할 기록이 모자라요. 최근 4주에 7일 이상 걸으면 다음 날부터 비교할 수 있어요.',
  me: '그건 내 닉네임이에요. 다른 사람의 닉네임으로 물어봐 주세요.',
  many: '같은 닉네임을 쓰는 사람이 여럿이라 누구인지 알 수 없어요.',
  [PRIVATE]: '다른 사람의 걸음은 알려 드리지 않아요. 나와 얼마나 비슷한지는 닉네임으로 물어볼 수 있어요. 내 걸음이 궁금하면 \'내가\'를 넣어 다시 물어봐 주세요.',
  alone: '아직 닉네임을 보여 드릴 수 있는 비슷한 산책러가 없어요. 내일 다시 찾아볼게요.',
  none: '그 닉네임은 비교할 수 있는 사람 중에 없어요. 앱 전체 랭킹에 참여하고 최근 4주에 7일 이상 걸은 사람만 비교할 수 있어요.',
}

/** '이유가 뭐야?' — 무엇을 견줬고 어디가 더 닮았는지. 남이 언제 걷는지는 말하지 않는다 */
function explain(got) {
  const { nickname: name } = got
  const score = percent(got.score)
  let text = '비슷한 정도는 최근 4주 동안 하루 중 언제 걷는지와 무슨 요일에 많이 걷는지, 두 가지를 견줘서 계산해요.'
  const bars = [{ label: '둘을 합친 것', value: score, strong: true }]
  if (got.parts != null) {
    const [parts, days] = [percent(got.parts), percent(got.days)]
    text += ` ${name} 님과는 시간대가 ${parts}%, 요일이 ${days}% 비슷해서 `
    text += Math.abs(parts - days) < 3 ? '둘 다 고르게 닮았어요.' : parts > days ? '시간대가 더 닮았어요.' : '요일이 더 닮았어요.'
    bars.push({ label: '시간대', value: parts, strong: false }, { label: '요일', value: days, strong: false })
  }
  if (got.average != null) {
    text += ` 다른 산책러들과는 평균 ${percent(got.average)}% 비슷해요.`
    bars.push({ label: '산책러 평균', value: percent(got.average), strong: false })
  }
  return { text, facts: { label: `${name} 님과 비슷한 정도`, value: score, unit: '%', bars: bars.length > 1 ? bars : [], bar_unit: '%' } }
}

/** 비교 결과 → { text, facts }. why: 까닭을 물었다 */
export function mateReply(got, why = false) {
  if (why && got.state === PRIVATE) return { text: '걸음 수와 걷는 시간은 본인만 볼 수 있는 기록이라서 그래요. 나와 얼마나 비슷한지는 닉네임으로 물어볼 수 있어요.', facts: null }
  if (why && got.state === 'ok') return explain(got)
  if (got.state !== 'ok') return { text: REFUSALS[got.state] ?? REFUSALS.none, facts: null }
  const { nickname: name, soulmate: top } = got
  const score = percent(got.score)
  const closest = Boolean(top) && top.nickname === name
  let text = closest ? `내 걸음 소울메이트는 ${name} 님이에요. 걷는 패턴이 ${score}% 비슷해요.` : `${name} 님과는 걷는 패턴이 ${score}% 비슷해요.`
  if (got.parts != null) text += ` 걷는 시간대는 ${percent(got.parts)}%, 요일은 ${percent(got.days)}% 비슷해요.`
  const bars = [{ label: name, value: score, strong: true }]
  if (top && !closest) bars.push({ label: '소울메이트', value: percent(top.score), strong: false })
  if (got.average != null) bars.push({ label: '산책러 평균', value: percent(got.average), strong: false })
  return { text, facts: { label: `${name} 님과 비슷한 정도`, value: score, unit: '%', bars: bars.length > 1 ? bars : [], bar_unit: '%' } }
}
