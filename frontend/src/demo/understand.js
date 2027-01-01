// 말 → 조건. backend/insight/services/query.py와 같은 규칙이다(예시로 둘러보기에서 서버 대신 쓴다).
// 두 쪽 모두 docs/contract/question-cases.json 과 chat-cases.json(이어 묻기)의 문장으로 시험한다. 규칙을 바꾸면 양쪽을 함께 고친다.
export const LEVELS = ['쉬는 날', '적게 걸은 날', '가벼운 날', '보통', '활발', '아주 활발']
export const DAY_PARTS = ['새벽', '아침', '낮', '저녁', '밤']
export const WEEKDAY_KO = ['월', '화', '수', '목', '금', '토', '일']

const UNSUPPORTED = [
  ['날씨', /(?:비|눈)\s*(?:가\s*)?(?:오는|온|오던|내리는|내린|왔)|날씨|더운|추운|맑은|흐린|기온/],
  ['거리', /거리|킬로미터|킬로|km|몇\s*미터/],
  ['칼로리', /칼로리|kcal|살\s*(?:이|을)?\s*빠|몸무게|다이어트/],
  ['장소', /어디(?:서|에서|를|로)?|장소|코스/],
  ['몸 상태', /심박|맥박|혈압|수면|잠을?\s*(?:잤|자)|체중|체지방/],
]
const LEVEL_WORDS = [
  ['쉬는 날', /쉬는\s*날|쉰\s*날|(?<!동)안\s*걸은\s*날|걷지\s*않은\s*날/],
  ['아주 활발', /아주\s*활발(?:한|하게|히)?(?:\s*날)?/],
  ['활발', /활발(?:한|하게|히)?(?:\s*날)?/],
  ['가벼운 날', /가벼운\s*날|가볍게(?:\s*걸은(?:\s*날)?)?/],
  ['적게 걸은 날', /적게\s*걸은\s*날|조금\s*걸은\s*날/],
  ['보통', /보통(?:인|이었던)?\s*날/],
]
const MOST = '(?:가장|제일|젤)\\s*(?:많이|많은|열심히)|최고\\s*기록|최다|최고(?:로)?'
const LEAST = '(?:가장|제일|젤)\\s*(?:적게|적은|조금|덜)|최저|최소'
const PARTICLE = '(?:에서|에는|에도|으로|에|은|는|이|가|을|를|의|과|와|랑|이랑|도|만|야|이야|요|엔|마다|쯤)'
const FILLER = new RegExp(
  '^(?:걸음\\s*수|걸음|걸었[가-힣]*|걸은|걷는|걷기|걷고[가-힣]*|걸어요?|걷나요?|산책(?:한|하는|했던|했어)?|기록|날짜|날들?|하루|' +
    '보여(?:줘요?)?|찾아(?:줘요?)?|알려(?:줘요?)?|줘요?|언제[가-힣]*|무슨|어느|몇|얼마[가-힣]*|나|내|제|나의|내가|제가|좀|주로|많이|적게|더|덜|' +
    '걷지|걷는|편이[가-힣]*|편|적|궁금[가-힣]*|정도|수|몇\\s*시|' +
    `동안|중|중에서|있어요?|했어요?|이에요|예요)?${PARTICLE}?$`,
)

// 붙여 쓴 말('많이걸은날은')을 띄운다. 아는 말의 앞뒤에만 빈칸을 넣는다. 적힌 순서대로 바꾼다
const APART = [
  [/(^|\s)(내가|제가|나는|저는)(?=[가-힣])/g, '$1$2 '],
  [/(?<=[가-힣\d])(가장|(?<!어)제일|젤(?=\s*(?:많|적|조금|덜))|얼마나|얼마큼|언제|며칠|몇|어느|무슨|걸은|걸었|걸어|걷는|걷고|걷지|많이|적게|비교|알려|보여|찾아|설명|빠지고|빠짐없이|낮은)/g, ' $1'],
  [/(가장|제일|젤)(?=많|적|조금|덜|열심)/g, '$1 '],
  [/(걸은|걷는|걸었던|넘은|넘긴|넘는|많은|적은|낮은|높은|쉰|이상|이하)(?=날|요일|시간|때|주말|평일|편|적(?:\s|이)|걸은)/g, '$1 '],
  [/(걸은|걸었던)(?=달(?:은|이|을|\s|$|\?))/g, '$1 '],
  [/(총|평균|몇|요즘|최근|오늘|어제|주말|평일|이번\s?[주달]|지난\s?[주달]|저번\s?[주달])(에는|엔|에|은|는)?(?=걸음|하루)/g, '$1$2 '],
  [/(?<=\d월)(?=\d{1,2}월)/g, ' '],
  [/(월|주|달|주말|평일|요일|년|해|반기)(이랑|랑|하고|과|와)(?=\d|이번|지난|저번|평일|주말|[월화수목금토일]요일|비교|작년|올해|[상하]반기)/g, '$1$2 '],
]
// 말로 할 때 쓰는 표현을 규칙이 아는 말로
const SAID = [
  [/(^|\s|가장|제일|젤|더)마니(?=\s|걸|$)/g, '$1 많이'],
  [/몇\s*일(?=째|이나|동안|\s|$|[?야])/g, '며칠'],
  [/몇\s*보(?=\s|$|[?!.나야를걸쯤씩]|이[나야]|정도)/g, '몇 걸음'],
  [/신기록|최고치/g, '최고 기록'],
  [/크리스마스\s*이브/g, '12월 24일'],
  [/크리스마스|성탄절/g, '12월 25일'],
  [/(?:(?:최근|지난)\s*(?:일주일|한\s*주)|(?<![가-힣])(?:일주일|한\s*주)(?=\s*(?:동안|간|평균|총|걸음|기록)))/g, '최근 7일'],
  [/(?:(?:최근|지난)\s*한\s*달|(?<![가-힣])한\s*달(?=\s*(?:동안|간|평균|총|걸음|기록)))/g, '최근 30일'],
  [/많이\s*걸은\s*(?:순서?(?:대로|으로)?|날\s*(?:순서?(?:대로|으로)?|\d+\s*(?:개|일|위|등)))|(?:top|TOP|탑)\s*\d+|상위\s*\d+\s*(?:일|개|날|위)/g, '가장 많이 걸은 날'],
  [/(가장|제일|젤)\s*가장/g, '가장'],
]
const change = (text, table) => table.reduce((t, [pattern, to]) => t.replace(pattern, to), text)
/** '제일 많이걸은날은 언제야' → '제일 많이 걸은 날은 언제야' */
export const spaced = (text) => change(text, APART).replace(/\s+/g, ' ').trim()

const pad = (n) => String(n).padStart(2, '0')
export const isoOf = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
const make = (y, m, d) => new Date(Date.UTC(y, m - 1, d))
export const parseIso = (iso) => new Date(`${iso}T00:00:00Z`)
export const plusDays = (iso, n) => {
  const d = parseIso(iso)
  d.setUTCDate(d.getUTCDate() + n)
  return isoOf(d)
}
export const comma = (n) => n.toLocaleString('ko-KR')

function leftover(text) {
  const out = []
  for (const token of text.replace(/[?!.,~]/g, ' ').split(/\s+/).filter(Boolean)) {
    if (FILLER.test(token)) continue
    out.push(token.length > 2 ? token.replace(/(?:에서|에는|에도|으로|에|은|는|을|를|의|과|와|랑|도)$/, '') : token)
  }
  return out.join(' ')
}

function take(text, pattern) {
  const m = new RegExp(pattern).exec(text)
  return m ? [m, `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`] : [null, text]
}

const AMOUNT = '(?:(\\d+)\\s*만|(만))?\\s*(?:(\\d+)\\s*천)?\\s*([\\d,]{3,7})?\\s*(?:보|걸음)\\s*'
function amount(text) {
  const tails = [
    '(?:넘[가-힣]*|이상(?:인|을)?|찍[가-힣]*|채[우운웠][가-힣]*|달성[가-힣]*|돌파[가-힣]*|걸은(?=\\s*날))',
    '(?:이하(?:인|로)?|미만(?:인|으로)?|안\\s*되[가-힣]*|못\\s*(?:넘|찍|채|걸)[가-힣]*)',
  ]
  const found = [null, null]
  tails.forEach((tail, i) => {
    for (const m of text.matchAll(new RegExp(`${AMOUNT}(?:을|를|도|이|가)?\\s*${tail}`, 'g'))) {
      const n = (m[1] ? Number(m[1]) : m[2] ? 1 : 0) * 10000 + Number(m[3] || 0) * 1000 + Number((m[4] || '0').replaceAll(',', ''))
      if (n > 0) {
        found[i] = n
        text = `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`
        break
      }
    }
  })
  return [...found, text]
}

// 해를 붙인 말: '작년 12월', '2025년 겨울'
const YEAR = '(?:(?:(20\\d{2})\\s*년|(재작년|작년|지난\\s*해|올해))\\s*)?'
const BLOCKS = [
  ['봄(?=에|엔|은|이|과|철|\\s|[?.!]|$)', 3, 3, '봄'], ['여름', 6, 3, '여름'], ['가을', 9, 3, '가을'], ['겨울', 12, 3, '겨울'],
  ['상반기', 1, 6, '상반기'], ['하반기', 7, 6, '하반기'],
]

function saidYear(number, word, year) {
  if (number) return [Number(number), `${Number(number)}년 `]
  if (!word) return [null, '']
  const back = { 올해: 0, 재작년: 2 }[word] ?? 1
  return [year - back, `${['올해', '작년', '재작년'][back]} `]
}

function dayOf(y, m, d) {
  const got = make(y, m, d)
  return got.getUTCMonth() + 1 === m && got.getUTCDate() === d ? isoOf(got) : null
}

/** 그 달부터 몇 달. 아직 오지 않은 날은 뺀다. */
function months(y, m, count, today) {
  const [start, end] = [isoOf(make(y, m, 1)), isoOf(make(y, m + count, 0))]
  return [start, start <= today && end > today ? today : end]
}

/** 기간 하나 → [[처음, 끝, 이름], 남은 글, 글에서의 자리]. after: 해를 말하지 않은 달을 이날 뒤에서 찾는다. */
function period(text, today, after = null) {
  const now = parseIso(today)
  const [year, month] = [now.getUTCFullYear(), now.getUTCMonth() + 1]
  const monday = plusDays(today, -((now.getUTCDay() + 6) % 7))
  const first = isoOf(make(year, month, 1))
  const yearOf = (m, d = 1) => {
    const md = `${pad(m)}-${pad(d)}`
    if (after) return Number(after.slice(0, 4)) + (md < after.slice(5) ? 1 : 0)
    return year - (md > today.slice(5) ? 1 : 0)
  }
  let [m, rest] = take(text, `${YEAR}(\\d{1,2})(?:월\\s*|/)(\\d{1,2})(?:일|(?![\\d월주번시천만개%보]))`)
  if (m) {
    const [y, said] = saidYear(m[1], m[2], year)
    const [mo, da] = [Number(m[3]), Number(m[4])]
    const d = dayOf(y ?? yearOf(mo, da), mo, da)
    return d ? [[d, d, `${said}${mo}월 ${da}일`], rest, m.index] : [null, text, 0]
  }
  ;[m, rest] = take(text, `${YEAR}(\\d{1,2})월(?:달)?`)
  if (m && Number(m[3]) >= 1 && Number(m[3]) <= 12) {
    const [y, said] = saidYear(m[1], m[2], year)
    const n = Number(m[3])
    return [[...months(y ?? yearOf(n), n, 1, today), `${said}${n}월`], rest, m.index]
  }
  ;[m, rest] = take(text, '(?:최근|지난)\\s*(\\d{1,3})\\s*(일|주|달|개월)')
  if (m && Number(m[1]) > 0) {
    const n = Number(m[1])
    const days = n * ({ 일: 1, 주: 7 }[m[2]] ?? 30)
    return [[plusDays(today, 1 - Math.min(days, 730)), today, `최근 ${n}${m[2] === '개월' ? '달' : m[2]}`], rest, m.index]
  }
  for (const [pattern, mo, count, name] of BLOCKS) {
    ;[m, rest] = take(text, `${YEAR}(?:${pattern})`)
    if (m) {
      const [y, said] = saidYear(m[1], m[2], year)
      return [[...months(y ?? yearOf(mo), mo, count, today), `${said}${name}`], rest, m.index]
    }
  }
  ;[m, rest] = take(text, '(20\\d{2})\\s*년(?!\\s*전)')
  if (m) return [[...months(Number(m[1]), 1, 12, today), `${Number(m[1])}년`], rest, m.index]
  const fixed = [
    ['그저께|그제', plusDays(today, -2), plusDays(today, -2), '그저께'],
    ['어제', plusDays(today, -1), plusDays(today, -1), '어제'],
    ['오늘', today, today, '오늘'],
    ['이번\\s*주(?!말)', monday, today, '이번 주'],
    ['(?:지지난|저저번)\\s*주(?!말)', plusDays(monday, -14), plusDays(monday, -8), '지지난주'],
    ['(?:지난|저번)\\s*주(?!말)', plusDays(monday, -7), plusDays(monday, -1), '지난주'],
    ['이번\\s*달', first, today, '이번 달'],
    ['(?:지지난|저저번)\\s*달', isoOf(make(year, month - 2, 1)), isoOf(make(year, month - 1, 0)), '지지난달'],
    ['(?:지난|저번)\\s*달', isoOf(make(year, month - 1, 1)), plusDays(first, -1), '지난달'],
    ['올해', isoOf(make(year, 1, 1)), today, '올해'],
    ['재작년', isoOf(make(year - 2, 1, 1)), isoOf(make(year - 2, 12, 31)), '재작년'],
    ['작년|지난\\s*해', isoOf(make(year - 1, 1, 1)), isoOf(make(year - 1, 12, 31)), '작년'],
  ]
  for (const [pattern, from, to, name] of fixed) {
    ;[m, rest] = take(text, pattern)
    if (m) return [[from, to, name], rest, m.index]
  }
  m = /(이번|지난|저번)\s*주말/.exec(text)
  if (m) {
    const now7 = m[1] === '이번'
    const start = plusDays(monday, now7 ? 0 : -7)
    const end = plusDays(start, 6)
    return [[start, end < today ? end : today, now7 ? '이번 주' : '지난주'], `${text.slice(0, m.index)} 주말${text.slice(m.index + m[0].length)}`, m.index]
  }
  return [null, text, 0]
}

const SPAN_DAY = /(\d{1,2})월\s*(\d{1,2})일?\s*(부터|에서|~|-)\s*(\d{1,2})일/g
const SPAN = /부터|까지|사이|~/g
const VERSUS = /비교|차이|보다|보단|대비|견주|중\s*(?:에\s*)?(?:언제|어느)|(?:이랑|랑|하고|과|와)\s|(?:많|더\s).*(?:많|더\s)/
// '지난주보다 늘었어?'는 지난주와 이번 주를 견준다
const NEXT = { 어제: '오늘', 그저께: '오늘', 지난주: '이번 주', 지난달: '이번 달', 작년: '올해' }
const byStart = (a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : 1) : a[0] < b[0] ? -1 : 1)

const SINCE = /부터|이후(?:로)?|이래(?:로)?/
const NO_YEAR = /^\d{1,2}월(?: \d{1,2}일)?$/ // 해를 말하지 않은 달과 날

function aYearBefore(p) {
  const [y, m, d] = p[0].split('-').map(Number)
  const start = dayOf(y - 1, m, d) ?? p[0]
  return [start, p[0] === p[1] ? start : isoOf(make(Number(start.slice(0, 4)), m + 1, 0)), p[2]]
}

/** 기간 하나, '7월부터 9월까지'처럼 이은 기간, '7월이랑 8월 비교'처럼 견줄 두 기간 → [기간, 앞 기간, 남은 글] */
function periods(text, today) {
  text = text.replace(SPAN_DAY, '$1월 $2일$3 $1월 $4일')
  let [one, rest, at] = period(text, today)
  if (!one) return [null, null, text]
  const told = /^(?:\d{4}년 |재?작년 |올해 )/.test(one[2]) // '작년 10월부터 12월까지'의 12월도 작년이다
  const [two, after, at2] = period(rest, today, told ? one[0] : null)
  if (two && (two[0] !== one[0] || two[1] !== one[1])) {
    if (rest.search(SPAN) >= 0) {
      let [first, last] = at <= at2 ? [one, two] : [two, one]
      if (first[0] > last[0] && NO_YEAR.test(first[2]) && NO_YEAR.test(last[2])) first = aYearBefore(first) // '12월부터 1월까지'는 해를 넘긴다
      ;[first, last] = [first, last].sort(byStart)
      return [[first[0], last[1], `${first[2]}~${last[2]}`], null, after.replace(SPAN, ' ')]
    }
    if (VERSUS.test(rest)) {
      const [first, last] = [one, two].sort(byStart)
      return [last, first, after.replace(/비교[가-힣]*|차이[가-힣]*|견주[가-힣]*|대비|보다|보단|중에?(?=\s|$)/g, ' ')]
    }
  }
  if (NEXT[one[2]] && /보다|보단|대비/.test(rest)) return [period(NEXT[one[2]], today)[0], one, rest.replace(/보다|보단|대비/g, ' ')]
  if (SINCE.test(rest)) { // '12월 1일부터 얼마나 걸었어?'
    one = [one[0], one[1] > today ? one[1] : today, `${one[2]} 이후`]
    rest = rest.replace(new RegExp(SINCE, 'g'), ' ').replace(/(?:지금|현재)?\s*까지/g, ' ')
  }
  return [one, null, rest]
}

/** 요일 조건을 부르는 말. 여섯 요일이면 빠진 하루로 읽는다('월요일 뺀 날'). */
export function dayNames(p) {
  if (p.weekend !== null) return [p.weekend ? '주말' : '평일']
  if (p.weekdays.length === 6) return [`${WEEKDAY_KO[27 - p.weekdays.reduce((a, b) => a + b, 0)]}요일 뺀 날`]
  return p.weekdays.map((d) => `${WEEKDAY_KO[d - 1]}요일`)
}

/** 조건을 화면에 보여 줄 말로 적는다 */
function label(p) {
  p.labels = [
    p.versus ? `${p.versus[2]}·${p.period}` : p.period,
    ...dayNames(p), p.day_part, p.level,
    p.min_steps ? `${comma(p.min_steps)}걸음 이상` : '',
    p.max_steps ? `${comma(p.max_steps)}걸음 이하` : '',
    { best: '걸음 많은 순', worst: '걸음 적은 순' }[p.kind] ?? '',
  ].filter(Boolean)
  return p
}

const emptyPlan = () => ({
  kind: null, weekend: null, weekdays: [], day_part: '', level: '', min_steps: null, max_steps: null,
  from: null, to: null, period: '', versus: null, unsupported: '', rest: '', labels: [],
})

const ONE_DAY = '(?:주말|평일|[월화수목금토일]요일)'
const EXCEPT = `${ONE_DAY}(?:\\s*(?:이랑|랑|하고|과|와|,)?\\s*${ONE_DAY})*\\s*(?:은|는|을|도)?\\s*(?:빼고|뺀|말고|제외[가-힣]*)(?:\\s*날)?`

/** 한국어 문장 → 조건. today는 'YYYY-MM-DD'(한국 날짜). */
export function understand(text, today) {
  const plan = emptyPlan()
  let t = String(text ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').replaceAll('불금', '금요일')
  t = spaced(change(t, SAID))
  for (const [name, pattern] of UNSUPPORTED) {
    if (pattern.test(t)) return { ...plan, unsupported: name, rest: t }
  }
  let m
  let rest
  ;[plan.min_steps, plan.max_steps, t] = amount(t)
  const drop = (pattern) => {
    t = t.replace(new RegExp(pattern, 'g'), ' ')
  }
  if (/또래|남들|다른\s*사람|평균보다|상위\s*몇/.test(t)) {
    plan.kind = 'peers'
    drop('또래[가-힣]*|남들[가-힣]*|다른\\s*사람[가-힣]*|평균보다|상위\\s*몇[가-힣%]*|비교[가-힣]*|편이[가-힣]*|얼마나')
  } else if (/연속|연달아|며칠째|안\s*빠지고|빠짐없이/.test(t)) {
    plan.kind = 'streak'
    drop('연속[가-힣]*|연달아|며칠[가-힣]*|몇\\s*일[가-힣]*|안\\s*빠지고|빠짐없이')
  } else if (/누구(?:랑|하고|와)|최애|(?:어떤|무슨|어느)\s*(?:펫|캐릭터|댕댕이|친구)|(?:펫|캐릭터|댕댕이)(?:랑|이랑|와|하고|는|은|$|\s)/.test(t)) {
    plan.kind = 'buddy'
    t = ''
  } else if (/몇\s*월|(?:무슨|어느|어떤|걸은)\s*달|달별|월별/.test(t)) {
    plan.kind = 'month'
    drop(`몇\\s*월[가-힣]*|(?:무슨|어느|어떤|걸은)\\s*달[가-힣]*|달별[가-힣]*|월별[가-힣]*|${MOST}`)
  } else if (/(?:^|[^월화수목금토일])요일/.test(t)) {
    plan.kind = 'weekday'
    drop(`(?:(?:무슨|어느|어떤)\\s*)?(?:^|\\s)요일[가-힣]*|${MOST}`)
    drop('무슨|어느|어떤')
  } else if (t.includes('주말') && t.includes('평일')) {
    plan.kind = 'weekend'
    drop(`주말(?:이랑|하고|과|에)?|평일(?:이랑|하고|과|에)?|차이[가-힣]*|비교[가-힣]*|${MOST}`)
  }

  // '주말 빼고'는 평일, '월요일이랑 화요일 말고'는 나머지 요일
  ;[m, rest] = take(t, EXCEPT)
  if (m) {
    const said = m[0]
    const left = [1, 2, 3, 4, 5, 6, 7].filter((i) => !said.includes(`${WEEKDAY_KO[i - 1]}요일`) && !said.includes(i > 5 ? '주말' : '평일'))
    if (left.join('') === '12345') t = `${rest} 평일`
    else if (left.join('') === '67') t = `${rest} 주말`
    else [t, plan.weekdays] = [rest, left]
  }

  const asksDay = /날|하루|기록|요일/.test(t)
  const asksWhen = /언제|몇\s*시|시간대|어느\s*때/.test(t)
  const [most, tMost] = take(t, MOST)
  const [least, tLeast] = take(t, LEAST)
  if (!plan.kind) {
    if (least) [plan.kind, t] = ['worst', tLeast]
    else if (most && (asksDay || !asksWhen || t.includes('걸었'))) [plan.kind, t] = ['best', tMost]
    else if (asksWhen && !asksDay) [plan.kind, t] = ['when', tMost]
  }
  if (!plan.kind) {
    const kinds = [
      ['trend', '늘었[가-힣]*|늘고[가-힣 ]*|줄었[가-힣]*|줄고[가-힣 ]*|변했[가-힣]*|달라졌[가-힣]*|추세|추이'],
      ['count', '며칠(?:이나|이야|이에요)?|몇\\s*(?:일|번|날)(?:이나|이야|이에요)?|횟수'],
      ['total', '총|합계|모두\\s*합[가-힣]*|통틀어'],
      ['average', '평균(?:은|이)?|얼마나|얼마|몇\\s*걸음(?:이나|이야)?'],
    ]
    for (const [kind, pattern] of kinds) {
      ;[m, rest] = take(t, pattern)
      if (m) {
        ;[plan.kind, t] = [kind, rest]
        break
      }
    }
  }

  const [found, before, left] = periods(t, today)
  t = left
  if (found) {
    ;[plan.from, plan.to, plan.period] = found
    if (before) [plan.kind, plan.versus] = ['versus', before]
  }
  for (const [level, pattern] of LEVEL_WORDS) {
    ;[m, rest] = take(t, pattern)
    if (m) {
      ;[plan.level, t] = [level, rest]
      break
    }
  }
  let we
  let wd
  ;[we, t] = take(t, '주말')
  ;[wd, t] = take(t, '평일')
  if (we && !wd) plan.weekend = true
  else if (wd && !we) plan.weekend = false
  WEEKDAY_KO.forEach((name, i) => {
    ;[m, rest] = take(t, `${name}요일`)
    if (m) {
      t = rest
      if (!plan.weekdays.includes(i + 1)) plan.weekdays = [...plan.weekdays, i + 1].sort()
    }
  })
  ;[m, rest] = take(t, '새벽|아침|저녁|낮(?![은아게추])|점심|밤')
  if (m) [plan.day_part, t] = [m[0] === '점심' ? '낮' : m[0], rest]

  plan.rest = leftover(t.replace(/요즘|최근|요새/g, ' '))
  if (!plan.kind && OVERALL.test(plan.rest) && !(plan.rest === '잘' && asksDay)) [plan.kind, plan.rest] = [isFiltered(plan) ? 'average' : 'report', ''] // '잘 걸은 날'은 날을 찾는 말
  return label(plan)
}

// ── 이어 묻기(query.py의 follow · converse와 같다) ──────────────────────────
const OVERALL = /^(?:(?:분석|요약|정리)[가-힣]*|잘|어때[가-힣]*|어떄|어땠[가-힣]*)$/ // 통틀어 어떤지 묻는 말
const CARRY = /(?:그|이|저)\s*중(?:에서|에|엔)?|거기(?:서|에서)?|그\s*(?:때|날들?|기간|조건|안|주|달)(?:에서|에|엔|은|는)?|그건|그거/
const LINK = /^(?:그럼|그러면|그렇다면|그리고|근데|그런데|또|아니|혹시|음+|아)[,.\s]+/
const DROP = /조건(?:은|을|도|만)?\s*(?:다\s*|모두\s*|전부\s*)?(?:빼|지우|지워|없애|풀어|없이)|(?:빼|지워|없애)\s*(?:줘|주세요|고\s*다시)/
const ALL = /전부|모두|모든|다\s*(?:빼|지우|지워|없애)|처음부터|초기화/
const FIXED = ['peers', 'streak', 'buddy', 'report'] // 조건을 받지 않는 답
const GROUPS = ['period', 'days', 'part', 'level', 'steps']
const KEEP = /^(.+?)(?:만|은|는|을|를)?\s*남기고/ // '저녁만 남기고 다 빼줘'
const copy = (p, more) => ({ ...p, weekdays: [...p.weekdays], ...more })
const withoutCarry = (text) => text.replace(new RegExp(CARRY, 'g'), ' ')

/** 걸려 있는 조건을 종류별로. drop은 그 조건을 빼는 말이라 화면이 그대로 다음 질문으로 보낸다 */
export function groups(p) {
  if (FIXED.includes(p.kind)) return []
  const steps = [p.min_steps && `${comma(p.min_steps)}걸음 이상`, p.max_steps && `${comma(p.max_steps)}걸음 이하`]
  const said = { period: p.versus ? '' : p.period, days: dayNames(p).join('·'), part: p.day_part, level: p.level, steps: steps.filter(Boolean).join(' ') }
  return GROUPS.filter((key) => said[key]).map((key) => ({ key, label: said[key], drop: `${said[key] === '보통' ? '보통인 날' : said[key]} 조건 빼줘` }))
}

function without(p, names) {
  const out = copy(p, { rest: '', unsupported: '' })
  if (names.includes('period')) {
    Object.assign(out, { from: null, to: null, versus: null, period: '' })
    if (out.kind === 'versus') out.kind = 'average'
  }
  if (names.includes('days')) Object.assign(out, { weekend: null, weekdays: [] })
  if (names.includes('part')) out.day_part = ''
  if (names.includes('level')) out.level = ''
  if (names.includes('steps')) Object.assign(out, { min_steps: null, max_steps: null })
  return label(out)
}

const AGAINST_NOW = /^((?:지난|저번)\s*(?:주|달)|작년|어제)(?:이랑|랑|하고|과|와)\s*비교[가-힣]*(?:\s*(?:줘|주세요))?$/

/** 앞 질문의 조건(prev)을 이어받을 말이면 [합친 조건, true], 새 질문이면 [그 질문의 조건, false] */
export function follow(prev, text, today) {
  let said = spaced(String(text ?? '').trim().replace(/\s+/g, ' ')).replace(LINK, '')
  if (!prev?.period) said = said.replace(AGAINST_NOW, '$1보다') // 견줄 기간을 하나만 댔고 앞에서 본 기간도 없으면 이번 주(달)와 견준다
  if (!prev) return [understand(withoutCarry(said), today), false]
  const keep = KEEP.exec(said)
  if (keep) {
    const named = groups(understand(keep[1], today)).map((g) => g.key)
    if (named.length) return [without(prev, GROUPS.filter((g) => !named.includes(g))), true]
  }
  const drop = DROP.exec(said)
  if (drop) {
    if (ALL.test(said)) return [without(prev, GROUPS), true]
    const named = groups(understand(`${said.slice(0, drop.index)} ${said.slice(drop.index + drop[0].length)}`, today)).map((g) => g.key)
    if (named.length === 1 && named[0] === 'days' && prev.weekend === null && !prev.weekdays.length) said = `${said.slice(0, drop.index)} 빼고`
    else if (named.length) return [without(prev, named), true]
  }
  const carried = CARRY.test(said)
  const cur = understand(withoutCarry(said), today)
  if (cur.unsupported || FIXED.includes(cur.kind)) return [cur, false]
  // 앞에서 본 기간과 견주는 말: '10월에 걸은 날' 다음의 '11월이랑 비교해줘'
  const against = prev.period && cur.period && !cur.versus && !prev.versus && /비교|차이|대비|견주|보다/.test(said)
  if (against && (prev.from !== cur.from || prev.to !== cur.to)) {
    const [first, last] = [[prev.from, prev.to, prev.period], [cur.from, cur.to, cur.period]].sort(byStart)
    Object.assign(cur, { versus: first, kind: 'versus', from: last[0], to: last[1], period: last[2] })
    cur.rest = leftover(cur.rest.replace(/비교[가-힣]*|차이[가-힣]*|대비|견주[가-힣]*/g, ' '))
  }
  // '지난달은?', '주말만', '평균은?'처럼 걷는다는 말 없이 조건이나 묻는 것만 댄 말은 이어 묻는 말이다
  const says = isFiltered(cur) || cur.kind
  const piece = !/걸(?!음)|걷|산책/.test(said) && says && !cur.rest
  if (!(carried || piece) || !says) return [cur, false]
  const out = FIXED.includes(prev.kind) ? { ...emptyPlan(), rest: cur.rest } : copy(prev, { rest: cur.rest, unsupported: '' })
  if (cur.period) Object.assign(out, { from: cur.from, to: cur.to, period: cur.period, versus: cur.versus })
  if (cur.weekend !== null || cur.weekdays.length) Object.assign(out, { weekend: cur.weekend, weekdays: [...cur.weekdays] })
  out.day_part = cur.day_part || out.day_part
  if (cur.level || cur.min_steps || cur.max_steps) Object.assign(out, { level: cur.level, min_steps: cur.min_steps, max_steps: cur.max_steps })
  out.kind = cur.kind || out.kind
  if (cur.kind !== 'versus' && (cur.kind || cur.period)) out.versus = null
  if (
    !cur.kind &&
    ((out.kind === 'versus' && !out.versus) ||
      (['weekend', 'weekday'].includes(out.kind) && (cur.weekend !== null || cur.weekdays.length)) ||
      (out.kind === 'when' && cur.day_part) || (out.kind === 'month' && cur.period))
  ) out.kind = 'average' // '주로 언제 걸어?' 다음의 '저녁은?'은 저녁에 걸은 날의 평균
  return [label(out), true]
}

/** 앞 질문들과 지금 질문 → [지금 질문의 조건, 이어 물은 말인지] */
export function converse(questions, today) {
  let before = null
  let got = [null, false]
  for (const text of questions) {
    got = follow(before, text, today)
    const [p] = got
    if (!p.unsupported && (p.kind || isFiltered(p)) && !FIXED.includes(p.kind)) before = p
  }
  return got
}

export const isFiltered = (p) =>
  Boolean(p.weekend !== null || p.weekdays.length || p.day_part || p.level || p.period || p.min_steps || p.max_steps)

/** 하루 기록이 조건에 맞는가 */
export const matches = (p, r) =>
  (p.weekend === null || r.weekend === p.weekend) &&
  (!p.weekdays.length || p.weekdays.includes(r.weekday_no)) &&
  (!p.day_part || r.peak_day_part === p.day_part) &&
  (!p.level || r.level === p.level) &&
  (!p.from || r.date >= p.from) &&
  (!p.to || r.date <= p.to) &&
  (!p.min_steps || r.steps >= p.min_steps) &&
  (!p.max_steps || r.steps <= p.max_steps) &&
  (!['best', 'worst'].includes(p.kind) || r.steps > 0)
