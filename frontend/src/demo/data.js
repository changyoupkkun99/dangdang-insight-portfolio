// 예시로 둘러보기의 기록. 실제 사람의 자료가 아니라 난수로 만든 한 사람의 200일이다.
// 서버와 같은 모양(docs/api-spec.md)과 같은 기준(걸음 수준·시간대 구간)을 쓴다.
import { answer, buddyReply, nexts, partnerReply } from './answers.js'
import { FIXED, fixedKind } from './fixed.js'
import { BUDDY_PICTURES, BUDDY_WALKS } from './pictures.js'
import { mateReply, partnerOf, PRIVATE, talkNames } from './mate.js'
import { comma, converse, groups, isoOf, matches, parseIso, plusDays, understand, WEEKDAY_KO } from './understand.js'

const DAYS = 200
const sum = (list) => list.reduce((a, b) => a + b, 0)
const mean = (list) => (list.length ? Math.round(sum(list) / list.length) : null)
const pct = (a, b) => (b ? Math.round(((a - b) / b) * 100) : null)

function rng(seed) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

/** 걸음 수준: pipeline/flink/sql/insight_job.sql 과 같은 기준 */
export function levelOf(steps) {
  if (steps <= 0) return '쉬는 날'
  if (steps < 5000) return '적게 걸은 날'
  if (steps < 7500) return '가벼운 날'
  if (steps < 10000) return '보통'
  if (steps < 12500) return '활발'
  return '아주 활발'
}
const partOf = (h) => (h < 6 ? '새벽' : h < 11 ? '아침' : h < 17 ? '낮' : h < 21 ? '저녁' : '밤')

// 하루 걸음을 0~23시로 나눈다: 평일은 출근·점심·저녁 산책, 주말은 오후 나들이.
const bump = (h, at, width) => Math.exp(-((h - at) ** 2) / (2 * width ** 2))
function spread(steps, weekend, rand) {
  const evening = weekend ? 0.35 + rand() * 0.9 : 0.9 + rand() * 0.8
  const morning = weekend ? 0.15 : 0.35 + rand() * 0.85
  const noon = weekend ? 0.7 + rand() * 0.7 : 0.25 + rand() * 0.35
  const late = 0.1 + rand() * 0.3
  const shape = Array.from({ length: 24 }, (_, h) =>
    h < 6 ? 0 : morning * bump(h, 8, 0.8) + noon * bump(h, weekend ? 15 : 12, weekend ? 1.6 : 0.8) + evening * bump(h, 19, 1.1) + late * bump(h, 22, 0.9) + (h < 23 ? 0.04 : 0),
  )
  const total = sum(shape)
  return shape.map((v) => Math.round((steps * v) / total))
}

export function makeRecords(today) {
  const rand = rng(20261224)
  const out = []
  for (let i = DAYS - 1; i >= 0; i -= 1) {
    const date = plusDays(today, -1 - i)
    const no = ((parseIso(date).getUTCDay() + 6) % 7) + 1
    const weekend = no >= 6
    let steps = Math.round((weekend ? 5200 : 7300) + rand() * (weekend ? 3400 : 4600) + (no === 5 ? 1500 : 0))
    if (i >= 28) steps = Math.round(steps * 0.9)
    const dice = rand()
    if (i > 44 && dice < 0.06) steps = 0
    else if (dice > 0.95) steps += 6200
    const hours = steps ? spread(steps, weekend, rand) : null
    if (hours) steps = sum(hours)
    const peak = hours ? hours.indexOf(Math.max(...hours)) : null
    out.push({
      date, weekday: WEEKDAY_KO[no - 1], weekday_no: no, steps, level: levelOf(steps), weekend,
      peak_hour: peak, peak_day_part: peak === null ? null : partOf(peak), hours,
    })
  }
  return out
}

const PEERS = { peers: 128, avg_steps: 7480, p10: 2900, p25: 4800, p50: 7100, p75: 9600, p90: 12800, weekday_avg: 7700, weekend_avg: 6900, peak_hour: 18 }
/** 또래 분포에서 내 자리(나보다 적게 걸은 비율) */
function percentileOf(v) {
  const at = [[0, 0], [PEERS.p10, 10], [PEERS.p25, 25], [PEERS.p50, 50], [PEERS.p75, 75], [PEERS.p90, 90], [25000, 100]]
  const i = at.findIndex(([x]) => v <= x)
  const [[x0, y0], [x1, y1]] = [at[i - 1], at[i]]
  return Math.round((y0 + ((v - x0) / (x1 - x0)) * (y1 - y0)) * 10) / 10
}

export function makeOverview(records, { peers: withPeers = true } = {}) {
  const daily = records.slice(-28)
  const active = daily.filter((d) => d.steps > 0)
  const avg = (list) => mean(list.filter((d) => d.steps > 0).map((d) => d.steps))
  const mine = avg(daily)
  const weekdayAvg = avg(daily.filter((d) => !d.weekend))
  const weekendAvg = avg(daily.filter((d) => d.weekend))
  const prev = avg(records.slice(-56, -28))
  const best = active.reduce((a, d) => (d.steps > a.steps ? d : a))
  const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, avg_steps: mean(active.map((d) => d.hours[hour])) }))
  const parts = {}
  for (const h of hourly) parts[partOf(h.hour)] = (parts[partOf(h.hour)] ?? 0) + h.avg_steps
  let streak = 0
  for (let i = records.length - 1; i >= 0 && records[i].steps > 0; i -= 1) streak += 1
  const end = daily.at(-1).date
  const weekly = Array.from({ length: 12 }, (_, i) => {
    const start = plusDays(end, -7 * (11 - i) - 6)
    const week = records.filter((r) => r.date >= start && r.date <= plusDays(start, 6) && r.steps > 0)
    return { week_start: start, avg_steps: avg(week), active_days: week.length, overall_avg: withPeers ? 7300 + ((i * 137) % 500) : null }
  })
  const vsWeekday = pct(weekendAvg, weekdayAvg)
  const change = pct(mine, prev)
  const percentile = percentileOf(mine)
  const vsPeer = pct(mine, PEERS.avg_steps)
  const part = Object.keys(parts).reduce((a, k) => (parts[k] > parts[a] ? k : a))
  const lines = [
    withPeers
      ? `또래보다 ${Math.abs(vsPeer)}% ${vsPeer >= 0 ? '더' : '덜'} 걸었고, 상위 ${Math.max(1, Math.round(100 - percentile))}%예요.`
      : `최근 4주 하루 평균 약 ${comma(mine)}걸음이에요.`,
    `주말에는 평일보다 ${Math.abs(vsWeekday)}% ${vsWeekday > 0 ? '더' : '덜'} 걷는 편이에요.`,
    `지난 4주보다 걸음이 ${Math.abs(change)}% ${change > 0 ? '늘었어요' : '줄었어요'}.`,
  ]
  return {
    has_data: true,
    source: withPeers ? 'batch' : 'live',
    basis_date: end,
    resting: false,
    me: {
      window_start: daily[0].date, window_end: end, active_days: active.length, total_steps: sum(active.map((d) => d.steps)),
      avg_steps: mine, weekday_avg: weekdayAvg, weekend_avg: weekendAvg, weekend_vs_weekday_pct: vsWeekday,
      peak_hour: hourly.reduce((a, h) => (h.avg_steps > a.avg_steps ? h : a)).hour, peak_day_part: part,
      best_date: best.date, best_steps: best.steps, prev_avg_steps: prev, change_pct: change,
      percentile: withPeers ? percentile : null, vs_peer_pct: withPeers ? vsPeer : null, peer_eligible: true, streak_days: streak,
    },
    peers: withPeers ? { snapshot_date: end, ...PEERS } : null,
    daily: daily.map(({ date, weekday, steps, level, hours }) => ({ date, weekday, steps, level, hours })),
    hourly,
    weekly,
    soulmate: withPeers
      ? {
          nickname: '밤산책하는곰', score: 0.96, reasons: [`둘 다 ${part}에 가장 많이 걸어요`, '둘 다 평일에 더 걸어요'],
          match: {
            parts: { score: 0.93, labels: ['새벽', '아침', '낮', '저녁', '밤'], me: [0, 24, 22, 42, 12], mate: [1, 21, 24, 38, 16] },
            days: { score: 0.98, labels: WEEKDAY_KO, me: [15, 15, 14, 15, 18, 12, 11], mate: [14, 17, 13, 15, 17, 11, 13] },
          },
        }
      : null,
    similar: withPeers ? { count: 5, avg_steps: 8500, peak_day_part: '저녁' } : null,
    latest_summary: { source: 'rule', summary: { headline: `${part}형 꾸준 산책러`, lines, basis: [] }, created_at: null, model: null },
  }
}

export function makeBuddies(today) {
  const one = (id, name, level, steps, from, to) => ({ id, name, portrait: BUDDY_PICTURES[id], walk: BUDDY_WALKS[id], level, stars: 0, steps, from, to })
  return {
    status: 'ok',
    since: plusDays(today, -50),
    buddies: [
      one('mochi', '모찌', 6, 152340, 120000, 180000),
      one('haru', '하루', 4, 51200, 40000, 75000),
      one('tori', '토리', 3, 21800, 15000, 40000),
      one('carrot', '당근', 2, 6400, 3000, 15000),
      one('walnut', '호두', 1, 900, 0, 3000),
    ],
  }
}

/** 서버의 GET /me/pets/ 와 같은 답(산책 일기의 바로 보기). 9일씩 돌아가며 같이 걷고, 35일마다 새 펫을 만난다. */
export function makePets(records, buddies) {
  const list = buddies.buddies
  const [days, steps, hours] = [{}, {}, {}]
  records.forEach((r, i) => {
    if (!r.steps) return
    const met = 1 + Math.min(list.length - 1, Math.floor(i / 35))
    days[r.date] = list[Math.floor(i / 9) % met].id
    steps[r.date] = r.steps
    hours[r.date] = r.hours
  })
  return {
    status: 'ok', companion_id: 'haru', nickname: '산책하는희망', days, steps, hours,
    pets: list.map(({ id, name, portrait }) => ({ id, name, owned: true, portrait })),
  }
}

/** 서버의 GET /me/search/ 와 같은 답. 알아들은 말은 조건으로, 남은 말은 기록 문장에서 찾는다. */
export function searchIn(records, today, query = {}) {
  const q = String(query.q ?? '').trim()
  const size = Math.min(50, Number(query.size) || 10)
  const page = Math.max(1, Number(query.page) || 1)
  const plan = understand(q, today)
  const base = { query: q, page, size }
  if (plan.unsupported) {
    return { ...base, total: 0, items: [], days: [], understood: [], sort: 'recent', note: `${plan.unsupported}는 기록에 없어요. 요일, 시간대, 날짜, 걸음 수로 찾아 보세요.` }
  }
  if (query.level) plan.level = ''
  if (query.day_part) plan.day_part = ''
  if (query.weekend) plan.weekend = null
  if (query.date_from || query.date_to) [plan.from, plan.to] = [null, null]
  const words = plan.rest.split(' ').filter(Boolean)
  const textOf = (r) => `${Number(r.date.slice(5, 7))}월 ${Number(r.date.slice(8))}일 ${r.weekday}요일 ${r.weekend ? '주말' : '평일'}, ${comma(r.steps)}걸음, ${r.level}${r.peak_day_part ? `, ${r.peak_day_part}에 가장 많이 걸음` : ''}`
  const picked = query.sort && query.sort !== 'relevance' ? query.sort : ''
  const by = picked || { best: 'steps', worst: 'steps_asc' }[plan.kind] || (words.length ? 'relevance' : 'recent')
  const list = records
    .filter((r) => matches(plan, r))
    .filter((r) => !query.level || r.level === query.level)
    .filter((r) => !query.day_part || r.peak_day_part === query.day_part)
    .filter((r) => !query.weekend || String(r.weekend) === query.weekend)
    .filter((r) => (!query.date_from || r.date >= query.date_from) && (!query.date_to || r.date <= query.date_to))
    .filter((r) => words.every((w) => textOf(r).includes(w)))
    .sort((a, b) => (by === 'steps' ? b.steps - a.steps : by === 'steps_asc' ? a.steps - b.steps : 0) || b.date.localeCompare(a.date))
  const items = list.slice((page - 1) * size, page * size).map(({ hours, ...r }) => ({ ...r, text: textOf(r), highlight: [], score: null }))
  return {
    ...base, total: list.length, items, days: list.map((r) => ({ date: r.date, steps: r.steps })), understood: plan.labels,
    sort: by === 'steps_asc' ? 'steps' : by,
    note: plan.rest && !list.length ? `'${plan.rest}'에 맞는 기록이 없어요. 요일, 시간대, 날짜, 걸음 수로 찾아 보세요.` : null,
  }
}

// 예시에서 닉네임으로 물어볼 수 있는 지어낸 산책러들(소울메이트 '밤산책하는곰'은 overview에 있다)
const MATES = {
  새벽달리기: { score: 0.61, parts: 0.42, days: 0.94 },
  느긋한고양이: { score: 0.83, parts: 0.76, days: 0.95 },
  '점심 산책': { score: 0.74, parts: 0.63, days: 0.91 },
}
function compareIn(overview, names) {
  const top = overview.soulmate
  if (!top) return { state: 'few' }
  const soulmate = { nickname: top.nickname, score: top.score }
  const base = { state: 'ok', average: 0.77, soulmate }
  const name = names.length ? names.find((n) => n === top.nickname || Object.hasOwn(MATES, n)) : top.nickname // 예시 닉네임에는 영문이 없어 대소문자를 따지지 않는다
  if (!name) return { state: 'none' }
  if (name === top.nickname) return { ...base, ...soulmate, parts: top.match.parts.score, days: top.match.days.score }
  return { ...base, nickname: name, ...MATES[name] }
}

/** 서버의 POST /me/ask/ 와 같은 답(AI 없이 기록으로 계산). history: 앞에서 주고받은 말들 [{ q, a }] */
export function askIn(records, today, overview, question, history = []) {
  const asked = question.replace(/[?!. ]+$/, '')
  const alone = { sources: [], total: 0, retrieval: 'demo', note: null, understood: [], conditions: [], followed: false, suggestions: nexts(null, 0, [], today, asked) }
  const byRule = ({ text, facts = null }) => ({ question, source: 'rule', answer: text, facts, ...alone })
  const asks = history.slice(-30).map((h) => (typeof h === 'string' ? h : h.q))
  const { names, kept: before, why } = talkNames([...asks, question], today)
  const named = Array.isArray(names) && names.length > 0
  const kind = named ? null : fixedKind(question)
  if (kind) return byRule({ text: FIXED[kind] })
  const partner = named ? null : partnerOf(question) // '모찌랑 얼마나 걸었어?'
  if (partner) return byRule(partnerReply(makeBuddies(today), partner))
  if (names) return byRule(mateReply(names === PRIVATE ? { state: names } : compareIn(overview, names), why))
  const rows = [...records].reverse()
  const [plan, followed] = converse([...before, question], today)
  if (plan.kind === 'buddy') return byRule(buddyReply(makeBuddies(today)))
  const got = answer(plan, plan.unsupported ? [] : rows.filter((r) => matches(plan, r)), rows, overview)
  const strip = ({ hours, ...r }) => r
  return {
    question, source: 'rule', answer: got?.text ?? '아직 그 질문은 알아듣지 못했어요. 이렇게 물어보면 답할 수 있어요.',
    facts: got?.facts ?? null, sources: (got?.sources ?? []).map(strip), total: got?.total ?? 0, retrieval: 'demo',
    note: got && plan.kind && plan.rest ? `'${plan.rest}'은(는) 알아듣지 못해 빼고 답했어요.` : null,
    understood: plan.labels,
    conditions: got ? groups(plan) : [],
    followed,
    suggestions: nexts(got ? plan : null, got?.total ?? 0, rows, today, asked),
  }
}

/** 오늘 날짜(한국) */
export const kstToday = (now = Date.now()) => isoOf(new Date(now + 9 * 3600000))
