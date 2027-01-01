// 글 속의 날짜 · 달 · 좌표 모양 찾기. 날짜를 '읽는' 쪽(lib/petAsk.js)과 '가리는' 쪽(lib/diaryAi.js maskText)이 이 한 함수를 같이 쓴다.
// 읽을 수 있는 날짜는 반드시 가려지게 하려는 것이다. 서버의 한 겹 더(backend/insight/services/diary_ai.py scrub)도 같은 규칙이니
// 여기를 고치면 서버와 두 시험(tests/unit/dateText.test.js · insight/tests/test_units.py)을 함께 고친다.
//
// 찾는 순서: 연도까지 있는 날짜 → 연도와 달 → 좌표 · 집에서 거리 → 달 · 일 → 연도 → 달 → 일. 앞에서 찾은 자리는 뒤에서 다시 보지 않는다.
// ("2026.08.29"를 좌표로, "10.24"를 숫자로 잘못 보지 않게)

const Y4 = '(?:19|20)\\d{2}'
const DAY_TAIL = '(?:\\s*일(?!요일))?' // "29일"의 '일'까지. "29 일요일"의 '일'은 남긴다
// 날짜가 아니라 양을 말하는 숫자: 3.5km · 12.5키로 · 1.5시간 · 1.5배 · 3.5일 동안
const LASTING = '(?:동안|간|만에|치|째|씩|내내|연속|넘|이상|이하|이나|정도)'
const NOT_AMOUNT =
  '(?!\\s*(?:[,~-]\\s*\\d+(?:\\.\\d+)?\\s*)?(?:km|㎞|kg|cm|킬로|키로|미터|마일|퍼센트|%|m(?![a-z])))' +
  '(?!(?:[,~-]\\d+(?:\\.\\d+)?)?(?:시간|걸음|분(?!위)|초(?![저밤등])|배(?![고송웅])|점(?!심)|개월|년|[만천]\\s*(?:보|걸음)))' +
  `(?!\\s*일\\s*${LASTING})(?!\\s*월)`
// "8월 3번", "8월 2박", "4월 20,100걸음", "4월 10만 걸음", "8월 3.5km"처럼 달 뒤의 숫자가 날이 아닌 것
const NOT_COUNT = '(?!,\\d{3}(?!\\d)|\\.\\d|\\s*[만천]\\s*(?:보|걸음))(?!\\s*(?:번|회|박|주|곳|시|명|개|km|킬로|키로|m|분|걸음|보|위|등|차))'
const ASKING = '(?:뭐|뭘|무엇|무슨|어디|어때|어땠|누구|얼마|몇|왜|언제|오전|오후|아침|낮|저녁|밤|새벽|산책|\\?|$)'
// 달 없이 날만 쓴 것("29일에"). "3일 동안" · "2박 3일" · "3일 있었어"는 날짜가 아니다
const DAY_AFTER =
  '(?=\\s*\\(\\s*[월화수목금토일]\\s*\\)|에(?!\\s*(?:한|두|세|네|\\d+)\\s*번)|엔|날|부터|까지' +
  `|(?:은|는|의|도)?\\s*${ASKING}|\\s*(?:과|이랑|하고|,|~|-)\\s*\\d{1,2}\\s*일)`

const okMonth = (m) => m >= 1 && m <= 12
const okDate = (m, d) => okMonth(m) && d >= 1 && d <= 31
const date = (y, m, d) => (okDate(+m, +d) ? { kind: 'date', year: y.length === 2 ? `20${y}` : y, month: +m, day: +d } : null)
const md = (m, d) => (okDate(+m, +d) ? { kind: 'md', month: +m, day: +d } : null)
const ym = (y, m) => (okMonth(+m) ? { kind: 'ym', year: y, month: +m } : null)
const coord = () => ({ kind: 'coord' })
/** "10.24"처럼 달.일로도 읽히는 소수인지(좌표 두 개로 잘못 보지 않게) */
const likeMonthDay = (s) => {
  const x = /^(\d{1,2})\.(\d{1,2})$/.exec(s)
  return Boolean(x && okDate(+x[1], +x[2]))
}

const PASSES = [
  // 1) 연도까지 있는 날짜
  [`(?<![\\d.])(${Y4})(?:\\s*[-./]\\s*|\\s*년도?\\s*|\\s+)(\\d{1,2})(?:\\s*[-./]\\s*|\\s*월\\s*)(\\d{1,2})(?!\\d)(?:\\s*일(?!요일)|${NOT_COUNT})`, (m) => date(m[1], m[2], m[3])],
  [`(?<![\\d.])(${Y4})\\s+(\\d{1,2})\\s+(\\d{1,2})(?!\\d)${NOT_COUNT}${DAY_TAIL}`, (m) => date(m[1], m[2], m[3])],
  [`(?<!\\d)(${Y4})(\\d{2})(\\d{2})(?!\\d)(?!\\s*(?:걸음|보(?![다고])|원))`, (m) => date(m[1], m[2], m[3])],
  [`(?<![\\d.])(\\d{2})(?:\\s*[-./]\\s*|\\s*년\\s*)(\\d{1,2})(?:\\s*[-./]\\s*|\\s*월\\s*)(\\d{1,2})(?!\\d)(?:\\s*일(?!요일)|${NOT_COUNT})`, (m) => date(m[1], m[2], m[3])],
  [`(?<![\\d.])(\\d{1,2})\\s*[-./]\\s*(\\d{1,2})\\s*[-./]\\s*(${Y4}|\\d{2})(?!\\d)`, (m) => date(m[3], m[1], m[2])],
  // 연도와 달
  [`(?<![\\d.])(${Y4})\\s*[-./]\\s*(\\d{1,2})(?!\\d|\\s*[-./]\\s*\\d)(?:\\s*월|${NOT_AMOUNT})`, (m) => ym(m[1], m[2])],
  [`(?<![\\d.])(${Y4})(?:\\s*년도?\\s*|\\s+)(\\d{1,2})\\s*월`, (m) => ym(m[1], m[2])],
  [`(?<!\\d)(${Y4})(0[1-9]|1[0-2])(?!\\d)(?!\\s*(?:걸음|보(?![다고])|원|km))`, (m) => ym(m[1], m[2])],
  // 2) 좌표 모양 · 집에서 거리 · 나라 이름 뒤 거리
  ['(?<![\\d.])(-?\\d{1,3}\\.\\d+)(?:\\s*[,/]\\s*|\\s+)(-?\\d{1,3}\\.\\d+)(?!\\d)', (m) => (likeMonthDay(m[1]) && likeMonthDay(m[2]) ? null : coord())],
  ['-?\\d+\\.\\d{3,}(?:\\.\\d+)?', coord],
  ['(?<![\\d.,])-?\\d{1,3}\\s*,\\s+-?\\d{1,3}(?![\\d,.]|\\s*[일월])', coord],
  ['집(?:에서|까지|에서부터|으로부터)\\s*(?:약|대략|한)?\\s*\\d[\\d,.]*\\s*(?:km|㎞|킬로미터|킬로|키로|미터|m(?![a-z]))', coord],
  ['\\s*·\\s*\\d[\\d,.]*\\s*km', coord],
  // 3) 달 · 일
  ['(?<![\\d.])(\\d{1,2})\\s*월\\s*(\\d{1,2})\\s*일(?!요일)', (m) => md(m[1], m[2])],
  [`(?<![\\d.])(\\d{1,2})\\s*월\\s*(\\d{1,2})(?!\\d)${NOT_COUNT}`, (m) => md(m[1], m[2])],
  [`(?<![\\d.])(\\d{1,2})\\s*[./]\\s*(\\d{1,2})(?!\\d|[./]\\d)${NOT_AMOUNT}${DAY_TAIL}`, (m) => md(m[1], m[2])],
  [`(?<![\\d.-])(\\d{1,2})-(\\d{1,2})(?![\\d-])${DAY_TAIL}(?=에|엔|은|는|날|\\s*${ASKING})`, (m) => md(m[1], m[2])],
  // 4) 연도 · 달 · 일만 있는 것
  [`(?<!\\d)(${Y4})\\s*년(?:도)?|(?<![\\d.,])(${Y4})(?=에|엔)`, (m) => ({ kind: 'year', year: m[1] ?? m[2] })],
  ['(?<![\\d.])(\\d{1,2})\\s*월', (m) => ({ kind: 'month', month: okMonth(+m[1]) ? +m[1] : null })],
  [`(?<!\\d)(?<!박)(?<!박 )(\\d{1,2})\\s*일${DAY_AFTER}`, (m) => (+m[1] >= 1 && +m[1] <= 31 ? { kind: 'day', day: +m[1] } : null)],
].map(([src, make]) => [new RegExp(src, 'gi'), make])

/**
 * 글 → 날짜 · 좌표 모양 목록(글 순서) [{ at, len, kind, year?, month?, day? }]
 * kind: date(연 · 월 · 일) · ym(연 · 월) · md(월 · 일) · year · month · day(일만) · coord(지울 숫자)
 * day에는 바로 앞에서 말한 달이 있으면 month를 붙인다("8월에는 29일(토)에" → 8월 29일).
 */
export function scanDates(text) {
  let s = String(text ?? '')
  const found = []
  for (const [re, make] of PASSES) {
    re.lastIndex = 0
    s = s.replace(re, (...args) => {
      const at = args.findIndex((x) => typeof x === 'number')
      const token = make(args.slice(0, at))
      if (!token) return args[0]
      found.push({ at: args[at], len: args[0].length, ...token })
      return '\u0000'.repeat(args[0].length) // 찾은 자리는 지워 두어 뒤 규칙이 다시 보지 않게
    })
  }
  found.sort((a, b) => a.at - b.at)
  let month = null
  let year = null
  for (const t of found) {
    if (t.kind === 'day') {
      if (month) Object.assign(t, { month, year })
    } else if (t.month) {
      month = t.month
      year = t.year ?? null
    }
  }
  return found
}

const pad2 = (n) => String(n).padStart(2, '0')

/** "2025-08-10", "20250810", "10월 24일", "10/24", "10.24", "8.29일", "8월에는 29일에" → { year?, mmdd: 'MM-DD' } | null */
export function findMonthDay(text) {
  const all = scanDates(text)
  const t = all.find((x) => x.kind === 'date') ?? all.find((x) => x.kind === 'md') ?? all.find((x) => x.kind === 'day' && x.month)
  return t ? { year: t.year ?? null, mmdd: `${pad2(t.month)}-${pad2(t.day)}` } : null
}

/** "8월", "2026-08" → '08' | null */
export function findMonth(text) {
  const t = scanDates(text).find((x) => (x.kind === 'month' || x.kind === 'ym') && x.month)
  return t ? pad2(t.month) : null
}

/**
 * 질문에서 말한 달 모두 ['YYYY-MM', …](이른 달부터, 겹치면 한 번). "이번 달" · "지난달", "5월부터 7월까지" · "5~7월"도 읽는다.
 * 연도가 없으면 앞에서 말한 연도 → 일기에 있는 가장 최근 달 → 지나간 달 중 가장 최근. days: [{ date }] 날짜 오름차순, today: 'YYYY-MM-DD'
 */
export function monthsAsked(text, days, today) {
  const now = today.slice(0, 7)
  const back = (ym) => (ym.endsWith('-01') ? `${ym.slice(0, 4) - 1}-12` : `${ym.slice(0, 5)}${pad2(ym.slice(5) - 1)}`)
  const after = (ym) => (ym.endsWith('-12') ? `${Number(ym.slice(0, 4)) + 1}-01` : `${ym.slice(0, 5)}${pad2(Number(ym.slice(5)) + 1)}`)
  const real = (ym) => `${ym.slice(0, 4)}년 ${Number(ym.slice(5))}월`
  const s = String(text ?? '')
    .replace(/이번\s*달|이달/g, real(now))
    .replace(/지난\s*달|저번\s*달/g, real(back(now)))
    .replace(/(?<![\d.])(\d{1,2})\s*([~,-])\s*(?=\d{1,2}\s*월)/g, '$1월$2')
  const have = new Set(days.map((d) => d.date.slice(0, 7)))
  const recent = [...have].sort().reverse()
  const out = []
  let year = null
  let last = null
  for (const t of scanDates(s)) {
    if (!['month', 'ym'].includes(t.kind) || !t.month) continue
    const mm = pad2(t.month)
    year = t.year ?? year
    const mine = year && `${year}-${mm}`
    const guess = `${now.slice(0, 5)}${mm}` <= now ? `${now.slice(0, 5)}${mm}` : `${now.slice(0, 4) - 1}-${mm}`
    const key = t.year || have.has(mine) ? mine : (recent.find((x) => x.endsWith(`-${mm}`)) ?? mine ?? guess)
    // "5월부터 7월까지"면 사이의 달도
    if (last && last.key < key && /^\s*(?:부터|에서|~|-)\s*$/.test(s.slice(last.end, t.at))) for (let x = after(last.key); x < key; x = after(x)) out.push(x)
    out.push(key)
    last = { key, end: t.at + t.len }
  }
  return [...new Set(out)].sort()
}

/** "2026년", "2026-08" → '2026' | null */
export function findYear(text) {
  return scanDates(text).find((x) => x.year)?.year ?? null
}
