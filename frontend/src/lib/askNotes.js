// 내 펫에게 묻기 · 일기 글의 AI에 보낼 "기록 쪽지"([{ id, text }])를 만든다. 숫자는 모두 여기(브라우저)에서 계산한 값이고,
// AI는 이 쪽지에서 골라 말만 한다(서버가 쪽지에 없는 숫자가 든 답은 버린다: backend/insight/services/diary_numbers.py).
// 모르는 값은 0으로 쓰지 않고 뺀다. 날짜는 {d1}, 달은 {m1}, 이름은 {nick} · {mate} 이름표로만 쓰고 답을 받으면 되돌린다(lib/nameTags.js).
// scope 'app': 앱 기록만. 'place': 파일을 고를 때 선택 동의를 켠 사람만 장소(도시 수준) · 여행 · km 쪽지를 더한다.
// 쪽지 종류(id의 앞부분)는 서버 diary_ai.py의 APP_NOTES · PLACE_NOTES와 같게 유지한다.
import { monthsAsked, scanDates } from './dateText.js'
import { addDays, amountText, countable, kstToday, petTotals, rang, wa } from './diary.js'
import { formatTopPercent } from './format.js'
import { cityName, safeName, shopNames } from './diaryAi.js'
import { hourName } from './hours.js'
import { normalizeExpression } from './mochi.js'
import { fillTags, hideName } from './nameTags.js'
import { DUNNO, NO_RECORD, daysAsked } from './petAsk.js'
import { citiesInText, toCities } from './places.js'
import { mixedPeer, statAnswer } from './statAsk.js'

const MAX_NOTES = 120
const MAX_MONTHS = 24
const RANKS = 5
const NOTE_LEN = 500
const TURNS = 12 // 최근 6번 주고받은 말
const num = (n) => Math.round(n).toLocaleString('ko-KR')
const isNum = (v) => typeof v === 'number' && Number.isFinite(v)
const pad2 = (n) => String(Number(n)).padStart(2, '0')
const md = (iso) => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`
const mateOf = (d) => (d.pet && !d.pet.assumed ? safeName(d.pet.name) : null)

// ---- 이름표 ------------------------------------------------------------------------------
/**
 * 날짜 · 달 ↔ 이름표. d('2026-08-29') → '{d1}', m('2026-08') → '{m1}', hide(글) → 날짜 · 이름을 이름표로 바꾼 글, show(글) → 되돌린 글
 * names: { nick: [앱 닉네임, 묻기에서 알려 준 이름들], mate: 소울메이트 닉네임, me: 로그인 이름(닉네임이 없으면 '나'로) }, places: 장소를 보낼 때 파일의 가게 이름 → 도시 이름([[가게, 도시]])
 */
export function makeTags(days, { today = kstToday(), names = {}, places = null } = {}) {
  const tagOf = new Map()
  const valueOf = new Map()
  const count = { d: 0, m: 0 }
  const many = new Set(days.map((d) => d.date.slice(0, 4))).size > 1
  const petNames = new Set(days.map(mateOf).filter(Boolean))
  const nicks = [...new Set([names.nick].flat().filter(Boolean))].filter((n) => !petNames.has(n)).sort((a, b) => b.length - a.length)
  const tag = (kind, value) => {
    if (!tagOf.has(value)) {
      const t = `${kind}${(count[kind] += 1)}`
      tagOf.set(value, t)
      valueOf.set(t, value)
    }
    return `{${tagOf.get(value)}}`
  }
  // 연도 없이 말한 날 · 달: 일기에 있는 가장 최근 것, 없으면 지나간 것 중 가장 최근
  const latest = (tail, now) => {
    const known = days.findLast((d) => d.date.slice(5, 5 + tail.length) === tail)
    if (known) return known.date.slice(0, 5 + tail.length)
    const y = Number(today.slice(0, 4))
    return `${y}-${tail}` <= now ? `${y}-${tail}` : `${y - 1}-${tail}`
  }
  const swap = (t) => {
    if (t.kind === 'coord') return ''
    if (t.kind === 'year') return '그해'
    if (!t.month) return t.kind === 'month' ? '그달' : '그날'
    if (t.kind === 'month' || t.kind === 'ym') return tag('m', t.year ? `${t.year}-${pad2(t.month)}` : latest(pad2(t.month), today.slice(0, 7)))
    const mmdd = `${pad2(t.month)}-${pad2(t.day)}`
    return tag('d', t.year ? `${t.year}-${mmdd}` : latest(mmdd, today))
  }
  const word = (t) => {
    const v = valueOf.get(t)
    if (!v) return null
    return t[0] === 'd' ? md(v) : `${many ? `${v.slice(0, 4)}년 ` : ''}${Number(v.slice(5))}월`
  }
  return {
    d: (iso) => tag('d', iso),
    m: (ym) => tag('m', ym),
    value: (t) => valueOf.get(t) ?? null,
    hide(text, max = NOTE_LEN) {
      let s = String(text ?? '')
      for (const n of nicks) s = hideName(s, n, 'nick')
      if (names.me && !petNames.has(names.me)) {
        s = hideName(s, names.me, 'nick')
        if (!nicks.length) s = s.replaceAll('{nick}', '나')
      }
      if (names.mate) s = hideName(s, names.mate, 'mate')
      if (places) s = toCities(places.reduce((t, [shop, city]) => t.split(shop).join(city), s))
      let out = ''
      let at = 0
      for (const t of scanDates(s)) {
        out += s.slice(at, t.at) + swap(t)
        at = t.at + t.len
      }
      return (out + s.slice(at)).replace(/\(\s*[월화수목금토일]\s*\)/g, '').replace(/\s+/g, ' ').trim().slice(0, max)
    },
    show: (text) => fillTags(text, word, { nick: [names.nick].flat()[0] ?? null, mate: names.mate ?? null }),
  }
}

// ---- 내 통계 쪽지 --------------------------------------------------------------------------
const noteText = (note) =>
  !note ? '' : `${note.caption ? `${note.caption}: ` : ''}${(note.tiles?.map((t) => `${t.label} ${t.value}`) ?? note.bars.map((b) => `${b.label} ${num(b.value)}${note.unit}`)).join(', ')}`
const moreLess = (base, p, [up, down] = ['더 걸음', '덜 걸음']) => (p === 0 ? `${wa(base)} 비슷함` : `${base}보다 ${Math.abs(p)}% ${p > 0 ? up : down}`)
// [id, 이름, lib/statAsk.js에 물어볼 말, 덧붙일 사실(overview, 이름표)]
const STATS = [
  ['type', '어떤 산책러인지', '나는 어떤 산책러야?', (o, t) => {
    const line = String(o.latest_summary?.summary?.headline ?? '').trim()
    return line ? t.hide(line) : o.me.peak_day_part ? `${o.me.peak_day_part}형 산책러` : ''
  }],
  ['average', '요즘 하루 평균', '하루에 얼마나 걸어?', () => ''],
  ['peer', '또래와 비교', '또래보다 많이 걸어?', ({ me, peers }) => {
    const why = mixedPeer(me.percentile, Math.round(me.avg_steps - peers.avg_steps))
    const facts = [isNum(me.percentile) && `또래${isNum(peers.peers) ? ` ${num(peers.peers)}명` : ''} 중 ${formatTopPercent(me.percentile)}`,
      `또래 평균보다 하루 ${num(Math.abs(Math.round(me.avg_steps - peers.avg_steps)))}걸음 ${me.avg_steps >= peers.avg_steps ? '더' : '덜'} 걸음`,
      isNum(me.vs_peer_pct) && moreLess('또래 평균', me.vs_peer_pct)].filter(Boolean).join(', ')
    // 등수와 평균이 엇갈리면 까닭을 적어 답이 자연스럽게 이어지게 한다
    return why ? `${facts}. ${why.pull}, 등수는 ${why.place}인데 평균보다는 ${why.than}` : facts
  }],
  ['change', '걸음이 늘었는지', '요즘 걸음이 늘었어?', ({ me }) => moreLess('그 전 4주', me.change_pct, ['늘었음', '줄었음'])],
  ['weekend', '주말과 평일', '주말에 더 많이 걸어?', ({ me }) => moreLess('주말에는 평일', me.weekend_vs_weekday_pct)],
  ['weekday', '요일마다', '무슨 요일에 제일 많이 걸어?', () => ''],
  ['week', '지난주', '지난주엔 얼마나 걸었어?', () => ''],
  ['week-2', '이번 주', '이번 주엔 얼마나 걸었어?', () => ''],
  ['hour', '걷는 시간대', '몇 시에 제일 많이 걸어?', ({ me }) => `가장 많이 걷는 시간은 ${hourName(me.peak_hour)}`],
  ['streak', '이어 걷기', '며칠째 이어서 걷고 있어?', () => ''],
  ['tenk', '만 보', '만 보 넘긴 날은 며칠이야?', () => ''],
]

function statNotes(ctx, tags) {
  const { overview, review, days } = ctx
  const out = []
  const over = days.filter((d) => countable(d) && d.steps >= 1e4).length
  if (overview?.has_data && overview.me) {
    for (const [id, name, q, more] of STATS) {
      const r = statAnswer(q, { ...ctx, nick: null, overviewState: 'ok' })
      if (!r?.note || r.empty) continue
      const extra = more(overview, tags)
      out.push({ id, stat: r.note, text: `${name}: ${[extra, noteText(r.note)].filter(Boolean).join('. ')}.` })
    }
    const g = overview.similar
    if (g?.count && isNum(g.avg_steps)) {
      const r = { caption: `나와 비슷한 산책러 ${g.count}명`, tiles: [{ label: '하루 평균', value: `${num(g.avg_steps)}걸음` }, ...(g.peak_day_part ? [{ label: '많이 걷는 때', value: g.peak_day_part }] : [])] }
      out.push({ id: 'similar', stat: r, text: `나와 비슷한 산책러 ${g.count}명 묶음 평균(한 사람씩의 걸음은 알 수 없음, 닉네임을 말해 주면 닮은 정도는 알려 줄 수 있음): ${noteText({ ...r, caption: null })}.` })
    }
    const mate = statAnswer('나랑 비슷한 사람 있어?', { ...ctx, nick: null, overviewState: 'ok' })
    if (mate && !mate.empty) {
      const why = (overview.soulmate.reasons ?? []).map((x) => tags.hide(x)).join(' ')
      out.push({ id: 'mate', stat: mate.note, text: `나와 가장 닮은 산책러는 {mate}: ${Math.round(overview.soulmate.score * 100)}% 닮음.${why ? ` ${why}` : ''}` })
    }
  } else if (review?.stepDays) {
    // 통계를 못 받았으면 일기에서 센 값으로
    out.push({ id: 'average', text: `일기 전체의 하루 평균: ${num(review.avgSteps)}걸음.` })
    if (review.hourly?.peak != null) out.push({ id: 'hour', text: `걷는 시간대: 가장 많이 걷는 시간은 ${hourName(review.hourly.peak)}.` })
    const week = review.weekdays.filter((w) => w.stepDays)
    if (week.length > 1) out.push({ id: 'weekday', text: `요일마다 하루 평균: ${week.map((w) => `${w.name}요일 ${num(w.avgSteps)}걸음`).join(', ')}.` })
    if (review.runs?.now) out.push({ id: 'streak', text: `이어 걷기: 지금 ${review.runs.now}일째.` })
  }
  if (review?.stepDays && over) out.push({ id: 'tenk-2', text: `일기 전체에서 만 보(10,000걸음)를 넘긴 날: ${over}일.` })
  if (review?.runs?.best > 1) out.push({ id: 'streak-2', text: `가장 길게 이어서 걸은 기록: ${review.runs.best}일.` })
  return out
}

// ---- 일기 쪽지 -----------------------------------------------------------------------------
/** 하루의 앱 기록을 사실만 한 줄로 */
export function dayFacts(d, awards = null) {
  const got = (awards?.got ?? []).filter((a) => a.at === d.date).map((a) => a.name)
  const mate = mateOf(d)
  return [
    d.steps > 0 ? `${num(d.steps)}걸음` : '앱 걸음은 기록 없음',
    d.spike && '너무 많이 찍힌 날이라 합계에서는 뺌',
    d.peakHour != null && `${hourName(d.peakHour)}에 제일 많이 걸음`,
    mate ? `${rang(mate)} 같이 걸음` : '누구랑 걸었는지는 기록 없음',
    d.run > 1 && `${d.run}일째 이어서 걸은 날`,
    d.diff && `전날보다 ${num(Math.abs(d.diff))}걸음 ${d.diff > 0 ? '더' : '덜'} 걸음`,
    got.length && `이날 받은 상장: ${got.join(', ')}`,
  ].filter(Boolean).join(', ')
}

/** 하루의 지도 기록(도시 수준 이름 · 거리 · 들른 곳 수). 가게 이름과 집에서 거리는 넣지 않는다 */
export function placeFacts(d) {
  if (d.google === false) return ''
  const city = safeName(cityName(d))
  return [
    d.trip && city ? `${city} 여행` : d.trip ? '먼 곳 여행' : '동네',
    d.flying && '비행기를 탐',
    d.walkKm > 0 && `지도에 남은 걷기 ${d.walkKm}km`,
    d.places > 0 && `들른 곳 ${d.places}곳`,
  ].filter(Boolean).join(', ')
}

function diaryNotes(ctx, tags, asked) {
  const { days, review, awards, pets, hero, today } = ctx
  if (!review) return []
  const out = []
  const app = days.filter(countable)
  const push = (id, text) => out.push({ id, text })
  if (app.length) {
    push('total', `모두 합치면: ${num(review.appDays)}일 걸었고 ${num(review.totalSteps)}걸음. 걸은 날 하루 평균 ${num(review.avgSteps)}걸음.`)
    push('first', `첫 기록은 ${tags.d(app[0].date)}, 가장 최근 기록은 ${tags.d(app.at(-1).date)}.`)
    const sorted = [...app].sort((a, b) => b.steps - a.steps || a.date.localeCompare(b.date))
    const rank = (id, name, list) => list.slice(0, RANKS).forEach((d, i) => push(`${id}-${i + 1}`, `${name} ${i + 1}위: ${tags.d(d.date)}, ${num(d.steps)}걸음${mateOf(d) ? `, ${rang(mateOf(d))}` : ''}.`))
    rank('most', '많이 걸은 날', sorted)
    rank('least', '적게 걸은 날', [...app].sort((a, b) => a.steps - b.steps || a.date.localeCompare(b.date)))
  }
  // 달마다: 최근 24달과 물어본 달. 이번 달 · 지난달은 기록이 없어도 "기록 없음"으로 넣는다
  const thisMonth = today.slice(0, 7)
  const lastMonth = addDays(`${thisMonth}-01`, -1).slice(0, 7)
  const have = new Map(review.months.map((m) => [m.month, m]))
  const months = new Set([...asked.months, thisMonth, lastMonth, ...review.months.map((m) => m.month).slice(-MAX_MONTHS)])
  ;[...months].forEach((key, i) => {
    const m = have.get(key)
    const mark = [asked.months.includes(key) && '물어본 달', key === thisMonth && '이번 달', key === lastMonth && '지난달'].filter(Boolean).join(', ')
    push(`month-${i + 1}`, `${tags.m(key)}${mark ? `(${mark})` : ''}: ${m?.stepDays ? `${m.stepDays}일 걸었고 ${num(m.steps)}걸음, 하루 평균 ${num(m.steps / m.stepDays)}걸음` : '걸음 기록 없음'}.`)
  })
  // 달을 두 개 이상 물었으면 더한 값도(AI는 더하지 않는다)
  if (asked.sum?.length > 1) {
    const got = asked.sum.map((key) => have.get(key)).filter((m) => m?.stepDays)
    push('total-1', `물어본 달을 모두 합치면: ${got.length ? `${num(got.reduce((n, m) => n + m.stepDays, 0))}일, ${num(got.reduce((n, m) => n + m.steps, 0))}걸음` : '걸음 기록 없음'}.`)
  }
  for (const year of asked.years) {
    const list = app.filter((d) => d.date.startsWith(year))
    push(`total-${year.slice(2)}`, `물어본 해(그해): ${list.length ? `${list.length}일 걸었고 ${num(list.reduce((n, d) => n + d.steps, 0))}걸음` : '걸음 기록 없음'}.`)
  }
  const totals = petTotals(days)
  totals.slice(0, 20).forEach((p, i) => {
    const name = safeName(p.name)
    if (!name) return
    const mine = days.filter((d) => d.pet?.id === p.id && !d.pet.assumed)
    push(`pet-${i + 1}`, `같이 걸은 펫 ${i + 1}위 ${name}${p.id === hero.id ? '(너)' : ''}: ${p.days}일 같이 걸음${p.steps ? `, ${num(p.steps)}걸음` : ''}, 처음 만난 날 ${tags.d(mine[0].date)}, 마지막으로 같이 걸은 날 ${tags.d(mine.at(-1).date)}.`)
  })
  const owned = (pets?.list ?? []).filter((p) => p.owned && safeName(p.name)).map((p) => p.name)
  if (owned.length) push('pets', `가진 펫 ${owned.length}마리: ${owned.join(', ')}.`)
  if (awards?.got.length) push('awards', `받은 상장 ${awards.got.length}장: ${[...awards.got].sort((a, b) => a.no - b.no).map((a) => `${a.name} ${tags.d(a.at)}`).join(', ')}.`)
  else if (awards) push('awards', '받은 상장: 아직 없음.')
  awards?.wait.slice(0, 3).forEach((a, i) =>
    push(`next-${i + 1}`, `${i ? '그다음' : '다음'} 상장 ${a.name}: 목표 ${num(a.goal)}${a.unit}(지금 ${num(a.now)}${a.unit}), 앞으로 ${num(Math.max(0, a.goal - a.now))}${a.unit} 남음.`),
  )
  return out
}

function placeNotes(ctx, tags, focus) {
  const { days, review } = ctx
  if (!review?.googleDays) return []
  const out = []
  const push = (id, text) => out.push({ id, text })
  push('km', `지도에 남은 걸은 거리: 모두 ${review.totalKm}km, 하루 평균 ${review.avgKm}km.`)
  review.months.filter((m) => m.googleDays && m.km > 0).slice(-12).forEach((m, i) => push(`km-${i + 1}`, `${tags.m(m.month)}에 지도에 남은 걸은 거리: ${m.km}km.`))
  review.topDays.forEach((d, i) => push(`kmtop-${i + 1}`, `지도에서 많이 걸은 날 ${i + 1}위: ${tags.d(d.date)}, ${d.walkKm}km.`))
  if (review.trips.length) {
    const list = review.trips.slice(-14).map((d) => `${tags.d(d.date)} ${safeName(cityName(d)) ?? '먼 곳'}`)
    push('trips', `여행한 날 ${review.trips.length}일${review.trips.length > list.length ? ' 중 최근' : ''}: ${list.join(', ')}.`)
    const visits = new Map()
    for (const d of review.trips) {
      const city = safeName(cityName(d))
      if (city) visits.set(city, (visits.get(city) ?? 0) + 1)
    }
    if (visits.size) push('places', `여행 간 곳: ${[...visits].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([name, n]) => `${name} ${n}일`).join(', ')}.`)
    const far = review.farthest && safeName(cityName(review.farthest))
    if (far) push('far', `가장 멀리 간 곳: ${far}, ${tags.d(review.farthest.date)}.`)
  }
  focus.filter((d) => d.google !== false).slice(0, 10).forEach((d, i) => push(`route-${i + 1}`, `${tags.d(d.date)}에 간 곳: ${placeFacts(d)}.`))
  return out
}

// 한 해 정리에 쓰는 쪽지: 내 통계(최근 4주)는 빼고 일기 전체에서 센 것만
const YEAR_NOTES = /^(?:total|first|most-1|month|hour|weekday|tenk-2|streak|streak-2|pets|pet-[1-3]|awards|next-1|km|kmtop-1|trips|places|far)$/
const NOTHING_ASKED = { dates: [], months: [], years: [] }
/** 한 해 정리 쪽지(lib/diaryWrite.js). ctx는 askRequest와 같다 */
export function yearNotes(ctx, tags, place = false) {
  const mine = { ...ctx, overview: null }
  return [...statNotes(mine, tags), ...diaryNotes(mine, tags, NOTHING_ASKED), ...(place ? placeNotes(mine, tags, []) : [])]
    .filter((n) => YEAR_NOTES.test(n.id) && n.text.length <= NOTE_LEN)
    .map(({ id, text }) => ({ id, text }))
}

/** 물어본 장소 · 여행의 날이 많으면 많이 걸은 날부터 8일 */
const few = (list, n = 8) => [...list].sort((a, b) => b.walkMeters - a.walkMeters || (b.steps ?? 0) - (a.steps ?? 0)).slice(0, n)

// ---- 묻기 요청 -----------------------------------------------------------------------------
/** 앱 기록만 보내는 사람에게는 보내지 않을 말: 여행 · 비행기 · 몇 km(서버 PLACE_WORDS_RE와 같게) */
export const PLACE_WORDS = /여행|비행기|(?:\d|몇)\s*(?:km|㎞|킬로|키로)/i
const WHERE = /어디(?!\s*(?:아파|아픈))|가\s*본\s*곳|들른\s*곳|다녀온|간\s*곳|갔던\s*곳|제일\s*먼|가장\s*먼|멀리|거리(?:는|가|를)?\s*(?:얼마|알려)|킬로미터/
const PLACE_TOPICS = ['place', 'places', 'trips', 'far', 'km']
const hasPlace = (s, days) => PLACE_WORDS.test(s) || citiesInText(s).some((c) => !c.ambiguous) || shopNames(days).some(([name]) => s.includes(name))
/**
 * 장소 · 여행 · km를 묻는 말인지. 선택 동의가 없으면 이런 질문은 규칙으로만 답한다. 앞 이야기가 장소 · 여행이던 이어 묻기도 같다.
 * rule: 규칙으로 찾은 답(lib/askTalk.js converse), before: 그 앞 대화(memory)
 */
export function asksPlace(q, rule, days, before = null) {
  if (WHERE.test(q) || hasPlace(`${q} ${rule?.asked ?? ''}`, days)) return true
  return PLACE_TOPICS.includes(rule?.topic?.kind) || Boolean(rule?.follow && PLACE_TOPICS.includes(before?.kind))
}
/** 질문이나 규칙 답에 장소 · 여행 · km가 들어 있는지. 이런 말은 동의하지 않은 요청의 앞 대화(history)에 넣지 않는다 */
export function isPlaceTalk(q, rule, days, before = null) {
  const said = [rule?.answer ?? '', ...(rule?.evidence ?? []).map((e) => e.note ?? '')].join(' ')
  return asksPlace(q, rule, days, before) || hasPlace(said, days) || /들렀|들른\s*곳|타임라인|지도/.test(said)
}

/**
 * 질문 → { body: 서버(/api/diary/ask/)에 보낼 본문, tags, stats: Map(쪽지 id → 통계 막대 · 숫자 칸) }
 * ctx: lib/askTalk.js converse의 ctx(scope가 app이면 앱 기록만으로 만든 일기), rule: 규칙으로 찾은 답, messages: 이번 질문 앞의 대화
 * names: { nick: [부르는 이름, 다른 이름들], mate, me: 로그인 이름 }
 */
export function askRequest(q, { ctx, rule = null, memory = null, messages = [], scope = 'app', names = {} }) {
  const { days = [], today = kstToday(), hero } = ctx
  const place = scope === 'place'
  const tags = makeTags(days, { today, names, places: place ? shopNames(days) : null })
  const byDate = new Map(days.map((d) => [d.date, d]))
  const ask = (text, max) => tags.hide(text, max)
  const question = ask(q, 200) || '궁금해'
  // 물어본 날 · 달 · 해: 질문에 적힌 것과, "오늘 · 어제 · 이번 달 · 그날"을 실제 날짜로 바꾼 것(rule.asked)
  const asked = { dates: [], months: [], years: [] }
  for (const text of [question, rule?.asked ? ask(rule.asked, 400) : '']) {
    for (const [, t] of text.matchAll(/\{([dm]\d+)\}/g)) {
      const list = t[0] === 'd' ? asked.dates : asked.months
      if (!list.includes(tags.value(t))) list.push(tags.value(t))
    }
  }
  asked.sum = monthsAsked(rule?.follow && rule.asked ? rule.asked : q, days, today)
  if (asked.sum.length > 1) for (const key of asked.sum) if (!asked.months.includes(key)) asked.months.push(key)
  for (const t of scanDates(`${q} ${rule?.asked ?? ''}`)) if (t.kind === 'year' && !asked.years.includes(t.year)) asked.years.push(t.year)

  // 하루 쪽지: 물어본 날 · 오늘 · 어제 · 규칙 답의 근거 · 방금 이야기한 날. 기록이 없으면 "기록 없음"
  const turns = messages.filter((m) => !m.waiting && !m.secret && m.text && (place || !m.place)).slice(-TURNS)
  const told = [memory?.date, ...(turns.findLast((m) => m.role === 'pet')?.evidence ?? []).map((e) => e.date)].filter(Boolean).slice(0, 4)
  const focus = [...new Set([...asked.dates.slice(0, 4), today, addDays(today, -1), ...(rule?.evidence ?? []).slice(0, 6).map((e) => e.date), ...told])]
  const marks = (date) => [asked.dates.includes(date) && '물어본 날', date === today && '오늘', date === addDays(today, -1) && '어제', date === told[0] && '방금 이야기한 날'].filter(Boolean).join(', ')
  const dayNotes = focus.map((date, i) => {
    const d = byDate.get(date)
    const mark = marks(date)
    return { id: `day-${i + 1}`, text: `${tags.d(date)}${mark ? `(${mark})` : ''}: ${d ? dayFacts(d, ctx.awards) : '기록 없음'}.` }
  })
  const near = place ? [...new Set([...focus.map((x) => byDate.get(x)).filter(Boolean), ...few(daysAsked(q, days) ?? [])])] : []

  const all = [...dayNotes, ...statNotes({ ...ctx, today }, tags), ...diaryNotes({ ...ctx, days, today, hero }, tags, asked), ...(place ? placeNotes(ctx, tags, near) : [])]
  const notes = all.filter((n) => n.text.length <= NOTE_LEN).slice(0, MAX_NOTES)
  // 규칙이 못 알아들었거나 가볍게 받아 준 말이면 초안을 보내지 않는다(기록에 없는 것을 물었을 때의 "모르겠어"는 보낸다)
  const draft = !rule || rule.unclear || rule.back || rule.light || (rule.answer.includes(DUNNO) && !NO_RECORD.test(q)) ? null : ask(rule.answer, 600)
  return {
    body: {
      scope,
      ...(place ? { consent: true } : {}),
      question,
      draft,
      notes: notes.map(({ id, text }) => ({ id, text })),
      history: turns.map((m) => ({ role: m.role, text: ask(m.text, 400) })).filter((m) => m.text),
      speaker: hero?.name ? safeName(String(hero.name)) : null,
      nick: Boolean([names.nick].flat()[0]),
      mate: notes.some((n) => n.id === 'mate'),
    },
    tags,
    stats: new Map(notes.filter((n) => n.stat).map((n) => [n.id, n.stat])),
  }
}

/**
 * 서버 답 → 대화창에 넣을 { text, expression, evidence, note, stat, local, next, place } | null(규칙 답을 쓴다)
 * 근거는 AI가 고른 날과 답에 나온 날 중 일기에 있는 날. 옆에 적는 값은 모두 그날 걸음 수로 맞춘다(앱 걸음이 없는 날만 km).
 */
export function aiAnswer(res, { tags, stats, body }, { days = [] } = {}) {
  if (res?.source !== 'ai' || typeof res.answer !== 'string') return null
  const text = tags.show(res.answer)
  if (!text) return null
  const byDate = new Map(days.map((d) => [d.date, d]))
  const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [])
  const dates = [...new Set([...list(res.sources), ...[...res.answer.matchAll(/\{(d\d+)\}/g)].map((m) => m[1])].map((t) => tags.value(t)))]
  const evidence = dates.filter((x) => byDate.has(x)).slice(0, 8).map((x) => ({ date: x, label: md(x), note: amountText(byDate.get(x), 'steps') }))
  const note = list(res.used).map((id) => stats.get(id)).find(Boolean) ?? null
  const next = [...new Set(list(res.next).map((x) => tags.show(x)))].filter((x) => x && !NO_RECORD.test(x) && (body.scope === 'place' || !(PLACE_WORDS.test(x) || WHERE.test(x)))).slice(0, 2)
  return { text, expression: normalizeExpression(res.expression), evidence, note, stat: Boolean(note), local: !evidence.length, next, place: body.scope === 'place' }
}

/** AI가 답한 뒤 이어지는 말을 규칙으로 풀 때 쓸 앞 대화: 규칙과 다른 날을 말했으면 그날로 */
export function memoryAfter(answer, rule) {
  const told = answer.evidence.map((e) => e.date)
  if (!told.length || (rule.memory?.date && told.includes(rule.memory.date) && !rule.unclear)) return rule.memory
  if (!rule.unclear && (rule.evidence ?? []).some((e) => told.includes(e.date))) return rule.memory
  return { kind: 'day', date: told[0] }
}
