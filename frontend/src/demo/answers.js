// 질문에 예시 기록으로 답한다. backend/insight/services/answers.py와 같은 문장·숫자를 만든다
// (docs/contract/answer-cases.json 으로 두 쪽을 함께 시험한다).
import { comma, DAY_PARTS, dayNames, follow, groups, isFiltered, matches, plusDays, WEEKDAY_KO } from './understand.js'

export const EXAMPLES = [
  '가장 많이 걸은 날은?', '주말에 얼마나 걸었어?', '나랑 제일 비슷한 사람은?', '요즘 걸음이 늘었어?', '무슨 요일에 제일 많이 걸어?',
  '만 보 넘게 걸은 날 며칠이야?', '나는 또래보다 많이 걷는 편이야?', '주로 언제 걸어?',
]
const LEVEL_ADV = { '적게 걸은 날': '적게', '가벼운 날': '가볍게', 보통: '보통으로', 활발: '활발하게', '아주 활발': '아주 활발하게' }
const sum = (list) => list.reduce((a, b) => a + b, 0)
const avg = (rows) => {
  const steps = rows.map((r) => r.steps).filter((v) => v > 0)
  return steps.length ? Math.floor(sum(steps) / steps.length + 0.5) : null
}
const pct = (a, b) => Math.round(((a - b) / b) * 100)
const signed = (n) => (n >= 0 ? `+${n}` : String(n))
const dayText = (r) => `${Number(r.date.slice(5, 7))}월 ${Number(r.date.slice(8))}일 ${r.weekday}요일`
const shortDay = (r) => `${Number(r.date.slice(5, 7))}/${Number(r.date.slice(8))}`
const hourText = (h) => (h === 0 ? '밤 12시' : h === 12 ? '낮 12시' : h < 12 ? `오전 ${h}시` : `오후 ${h - 12}시`)
const bar = (label, value, strong = false) => ({ label, value: value || 0, strong })
const facts = (label, value, unit, bars = [], barUnit = unit) => ({ label, value, unit, bars, bar_unit: barUnit })
const more = (diff) => (diff > 0 ? '많아요' : '적어요')
const say = (text, extra = {}) => ({ text, facts: null, sources: [], total: 0, ...extra })
const who = (p) => dayNames(p).join('·')
// 요일과 기간 말고 더 걸린 조건이 있는가
const extra = (p) => Boolean(p.day_part || p.level || p.min_steps || p.max_steps)
// '지난달 주말', '지난달 중 주로 저녁에 걸은 날'
const labelOf = (p, name) => {
  if (!extra(p)) return [name, who(p)].filter(Boolean).join(' ')
  return name ? `${name}${who(p) ? ' ' : ' 중 '}${kindOfDay(p)}` : kindOfDay(p)
}
// 끝 글자에 받침이 있는가(숫자·기호로 끝나면 없다고 본다)
const final = (word) => /[가-힣]$/.test(word) && (word.charCodeAt(word.length - 1) - 0xac00) % 28 > 0
const josa = (word, yes, no) => word + (final(word) ? yes : no)
const topKey = (obj) => Object.keys(obj).reduce((a, k) => (obj[k] > obj[a] ? k : a))
const between = (rows, a, b) => rows.filter((r) => r.date >= a && r.date <= b)
const windowOf = (p, ov) => (p.from ? [p.from, p.to, p.period] : [ov.me.window_start, ov.me.window_end, '최근 4주'])

function kindOfDay(p) {
  const adj = []
  if (p.day_part) adj.push(`주로 ${p.day_part}에`)
  if (LEVEL_ADV[p.level]) adj.push(LEVEL_ADV[p.level])
  if (p.min_steps) adj.push(`${comma(p.min_steps)}걸음 이상`)
  if (p.max_steps) adj.push(`${comma(p.max_steps)}걸음 이하로`)
  if (adj.length || p.level) adj.push(p.level === '쉬는 날' ? '쉰' : '걸은')
  const w = who(p)
  if (!adj.length) return !w ? '걸은 날' : w.endsWith('날') ? `${w} 중 걸은 날` : `걸은 ${w}`
  return `${w ? `${w} 중 ` : ''}${adj.join(' ')} 날`
}

const HANDLERS = {
  peers(p, matched, rows, ov) {
    const { me, peers } = ov
    if (!peers || me.percentile == null) {
      return say(`아직 또래와 비교할 수 없어요. ${me.peer_eligible === false ? '최근 4주에 7일 넘게 걸으면' : '또래가 10명 이상 모이면'} 보여 드려요.`)
    }
    const diff = me.vs_peer_pct
    const top = Math.max(1, Math.round(100 - me.percentile))
    const head = Math.abs(diff) < 3 ? '또래와 비슷하게 걸어요.' : `또래보다 ${Math.abs(diff)}% ${diff > 0 ? '더' : '덜'} 걸어요.`
    return say(`${head} 최근 4주 하루 평균이 또래 ${peers.peers}명 중 상위 ${top}%예요.`, {
      facts: facts('또래 중 내 위치', `상위 ${top}`, '%', [bar('나', me.avg_steps, true), bar('또래 평균', peers.avg_steps)], '걸음'),
    })
  },
  streak(p, matched, rows, ov) {
    const n = ov.me.streak_days || 0
    if (!n) return say('지금은 이어지고 있는 날이 없어요. 오늘 걸으면 1일째가 돼요.', { facts: facts('연속으로 걸은 날', 0, '일') })
    return say(`${n}일 연속으로 걷고 있어요.`, { facts: facts('연속으로 걸은 날', n, '일'), sources: rows.filter((r) => r.steps > 0).slice(0, 5) })
  },
  weekend(p, matched, rows, ov) {
    const [a, b, name] = windowOf(p, ov)
    const inside = between(rows, a, b)
    const wd = avg(inside.filter((r) => !r.weekend))
    const we = avg(inside.filter((r) => r.weekend))
    if (!wd || !we) return say(`${name}에는 평일과 주말을 비교할 기록이 모자라요.`)
    const diff = pct(we, wd)
    const text =
      Math.abs(diff) < 5
        ? `평일과 주말이 비슷해요. ${name} 하루 평균은 평일 ${comma(wd)}걸음, 주말 ${comma(we)}걸음이에요.`
        : `${diff > 0 ? '주말' : '평일'}에 더 많이 걸어요. ${name} 하루 평균은 평일 ${comma(wd)}걸음, 주말 ${comma(we)}걸음으로 주말이 ${Math.abs(diff)}% ${more(diff)}.`
    return say(text, { facts: facts('주말은 평일보다', signed(diff), '%', [bar('평일', wd, wd >= we), bar('주말', we, we > wd)], '걸음') })
  },
  weekday(p, matched, rows, ov) {
    const [a, b, name] = windowOf(p, ov)
    const inside = between(rows, a, b)
    const by = WEEKDAY_KO.map((_, i) => avg(inside.filter((r) => r.weekday_no === i + 1)))
    const known = by.map((v, i) => [v, i]).filter(([v]) => v)
    if (!known.length) return say(`${name}에는 걸은 기록이 없어요.`)
    const [topV, top] = known.reduce((x, y) => (y[0] > x[0] ? y : x))
    const [lowV, low] = known.reduce((x, y) => (y[0] < x[0] ? y : x))
    let text = `${WEEKDAY_KO[top]}요일에 가장 많이 걸어요. ${name} ${WEEKDAY_KO[top]}요일 평균은 ${comma(topV)}걸음이에요.`
    if (low !== top) text += ` 가장 적은 요일은 ${WEEKDAY_KO[low]}요일(${comma(lowV)}걸음)이에요.`
    return say(text, {
      facts: facts(`${WEEKDAY_KO[top]}요일 평균`, topV, '걸음', by.map((v, i) => bar(WEEKDAY_KO[i], v, i === top))),
      sources: inside.filter((r) => r.weekday_no === top + 1 && r.steps > 0).slice(0, 5),
    })
  },
  when(p, matched, rows, ov) {
    const [a, b, name] = windowOf(p, ov)
    if (!isFiltered(p)) {
      const hours = (ov.hourly ?? []).map((h) => h.avg_steps)
      const total = sum(hours)
      if (!total) return say('시간대 기록이 아직 없어요.')
      const cut = [0, 6, 11, 17, 21, 24]
      const share = Object.fromEntries(DAY_PARTS.map((k, i) => [k, Math.round((100 * sum(hours.slice(cut[i], cut[i + 1]))) / total)]))
      const top = topKey(share)
      const hour = hours.indexOf(Math.max(...hours))
      return say(`${top}에 가장 많이 걸어요. 최근 4주 걸음의 ${share[top]}%가 ${top}이고, 한 시간씩 보면 ${hourText(hour)}에 가장 몰려요.`, {
        facts: facts('가장 몰리는 때', hourText(hour), '', DAY_PARTS.map((k) => bar(k, share[k], k === top)), '%'),
      })
    }
    const days = between(rows, a, b).filter((r) => r.peak_day_part && matches(p, r))
    if (!days.length) return say(`${name}에는 맞는 기록이 없어요.`)
    const n = Object.fromEntries(DAY_PARTS.map((k) => [k, days.filter((r) => r.peak_day_part === k).length]))
    const top = topKey(n)
    return say(`${who(p) ? `${who(p)}에는 ` : ''}주로 ${top}에 걸어요. ${name} ${days.length}일 중 ${n[top]}일은 ${top}에 가장 많이 걸었어요.`, {
      facts: facts('주로 걷는 때', top, '', DAY_PARTS.map((k) => bar(k, n[k], k === top)), '일'),
      sources: days.filter((r) => r.peak_day_part === top).slice(0, 5),
      total: days.length,
    })
  },
  trend(p, matched, rows, ov) {
    const [a, b, name] = windowOf(p, ov)
    const length = Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1
    const cond = { ...p, kind: null, level: '', min_steps: null, max_steps: null, from: null, to: null }
    const pick = (x, y) => avg(between(rows, x, y).filter((r) => matches(cond, r)))
    const now = pick(a, b)
    const before = pick(plusDays(a, -length), plusDays(a, -1))
    if (!now || !before) return say('비교할 이전 기록이 아직 모자라요.')
    const diff = pct(now, before)
    const same = Math.abs(diff) < 3
    const prev = name === '최근 4주' ? '그 전 4주' : '그 전'
    const head = same ? '거의 그대로예요.' : diff > 0 ? '네, 늘었어요.' : '아니요, 줄었어요.'
    const tail = same ? `${prev}(${comma(before)}걸음)와 비슷해요.` : `${prev}(${comma(before)}걸음)보다 ${Math.abs(diff)}% ${more(diff)}.`
    return say(`${head} ${name} ${who(p) ? `${who(p)} ` : ''}하루 평균은 ${comma(now)}걸음으로 ${tail}`, {
      facts: facts(`${prev}보다`, signed(diff), '%', [bar(prev, before), bar(name, now, true)], '걸음'),
    })
  },
  /** '내 걸음 분석해줘', '요즘 잘 걷고 있어?': 최근 4주를 통틀어 말한다 */
  report(p, matched, rows, ov) {
    const [a, b, name] = windowOf(p, ov)
    const now = avg(between(rows, a, b))
    const before = avg(between(rows, plusDays(a, -28), plusDays(a, -1)))
    if (!now) return say(`${name}에는 걸은 기록이 없어요.`)
    const strong = (got) => got.facts?.bars.find((x) => x.strong)?.label
    const text = [`${name} 하루 평균은 ${comma(now)}걸음이에요.`]
    const bars = [bar(name, now, true)]
    if (before) {
      const diff = pct(now, before)
      text.push(Math.abs(diff) < 3 ? '그 전 4주와 비슷해요.' : `그 전 4주보다 ${Math.abs(diff)}% ${more(diff)}.`)
      bars.unshift(bar('그 전 4주', before))
    }
    if (ov.peers && ov.me.percentile != null) {
      text.push(`또래 ${ov.peers.peers}명 중 상위 ${Math.max(1, Math.round(100 - ov.me.percentile))}%예요.`)
      bars.push(bar('또래 평균', ov.peers.avg_steps))
    }
    const [part, day] = [HANDLERS.when, HANDLERS.weekday].map((f) => strong(f(p, matched, rows, ov)))
    if (part && day) text.push(`하루 중에는 ${part}, 요일로는 ${day}요일에 가장 많이 걸어요.`)
    return say(text.join(' '), { facts: facts(`${name} 하루 평균`, now, '걸음', bars.length > 1 ? bars : []) })
  },
  versus(p, matched, rows) {
    const cond = { ...p, kind: null, from: null, to: null }
    const [a, b] = [p.versus[2], p.period]
    const [old, days] = [p.versus, [p.from, p.to]].map(([x, y]) => between(rows, x, y).filter((r) => r.steps > 0 && matches(cond, r)))
    const [before, now] = [avg(old), avg(days)]
    if (!before || !now) return say(`${before ? b : a}에는 맞는 기록이 없어서 비교할 수 없어요.`)
    const diff = pct(now, before)
    const what = `${labelOf(p, '')} 하루 평균은`.trim()
    const both = `${what} ${a} ${comma(before)}걸음, ${b} ${comma(now)}걸음`
    const text =
      Math.abs(diff) < 3
        ? `${josa(a, '과', '와')} ${josa(b, '이', '가')} 비슷해요. ${both}이에요.`
        : `${diff > 0 ? b : a}에 더 많이 걸었어요. ${both}으로 ${josa(b, '이', '가')} ${Math.abs(diff)}% ${more(diff)}.`
    return say(text, {
      facts: facts(`${josa(b, '은', '는')} ${a}보다`, signed(diff), '%', [bar(a, before, before >= now), bar(b, now, now > before)], '걸음'),
      sources: [...days].sort((x, y) => y.steps - x.steps).slice(0, 5),
      total: days.length,
    })
  },
  month(p, matched, rows) {
    const cond = { ...p, kind: null }
    const by = {}
    for (const r of rows) if (r.steps > 0 && matches(cond, r)) (by[r.date.slice(0, 7)] ??= []).push(r)
    const known = Object.fromEntries(Object.keys(by).sort().slice(-6).map((k) => [k, avg(by[k])]))
    if (!Object.keys(known).length) return say(`${p.period || '지금까지'} 맞는 기록이 없어요.`)
    const top = topKey(known)
    const low = Object.keys(known).reduce((x, k) => (known[k] < known[x] ? k : x))
    const name = (k) => `${Number(k.slice(5))}월`
    const what = labelOf(p, '')
    let text = `${what ? `${what} 기준으로 ` : ''}${name(top)}에 가장 많이 걸었어요. ${name(top)} 하루 평균은 ${comma(known[top])}걸음이에요.`
    if (low !== top) text += ` 가장 적은 달은 ${name(low)}(${comma(known[low])}걸음)이에요.`
    return say(text, {
      facts: facts(`${name(top)} 하루 평균`, known[top], '걸음', Object.keys(known).map((k) => bar(name(k), known[k], k === top))),
      sources: [...by[top]].sort((x, y) => y.steps - x.steps).slice(0, 5),
      total: by[top].length,
    })
  },
  average(p, matched, rows, ov) {
    const [a, b, name] = windowOf(p, ov)
    const inside = between(rows, a, b)
    if (a === b) {
      const hit = inside[0]
      if (!hit) return say(`${name} 기록이 없어요.`)
      const when = hit.peak_hour != null ? ` ${hourText(hit.peak_hour)}에 가장 많이 걸었어요.` : ''
      const text = p.day_part ? `${p.day_part} 걸음만 따로는 알 수 없어요. ${dayText(hit)} 하루 전체로는 ${comma(hit.steps)}걸음 걸었어요.` : `${dayText(hit)}에는 ${comma(hit.steps)}걸음 걸었어요.`
      return say(`${text}${when}`, { facts: facts(dayText(hit), hit.steps, '걸음'), sources: [hit], total: 1 })
    }
    const days = inside.filter((r) => r.steps > 0 && matches(p, r))
    const mean = avg(days)
    if (!mean) return say(`${name}에는 맞는 기록이 없어요.`)
    const label = labelOf(p, name)
    let text = `${label} 하루 평균은 ${comma(mean)}걸음이에요(${days.length}일).`
    let bars = []
    if (p.weekend !== null && !extra(p)) {
      const other = avg(inside.filter((r) => r.weekend !== p.weekend))
      if (other) {
        const diff = pct(mean, other)
        const o = p.weekend ? '평일' : '주말'
        text += Math.abs(diff) < 5 ? ` ${o}(${comma(other)}걸음)과 비슷해요.` : ` ${o}(${comma(other)}걸음)보다 ${Math.abs(diff)}% ${more(diff)}.`
        bars = [bar(who(p), mean, true), bar(o, other)]
      }
    } else if (p.weekdays.length || extra(p)) {
      bars = [bar(extra(p) ? '맞는 날' : who(p), mean, true), bar('전체', avg(inside))]
    }
    return say(text, { facts: facts(`${label} 하루 평균`, mean, '걸음', bars), sources: days.slice(0, 5), total: days.length })
  },
  total(p, matched, rows, ov) {
    const [a, b, name] = windowOf(p, ov)
    const days = between(rows, a, b).filter((r) => r.steps > 0 && matches(p, r))
    if (!days.length) return say(`${name}에는 맞는 기록이 없어요.`)
    const label = labelOf(p, name)
    const total = sum(days.map((r) => r.steps))
    return say(`${label} 모두 ${comma(total)}걸음 걸었어요. ${days.length}일 걸었고 하루 평균 ${comma(avg(days))}걸음이에요.`, {
      facts: facts(`${label} 합계`, total, '걸음'),
      sources: [...days].sort((x, y) => y.steps - x.steps).slice(0, 5),
      total: days.length,
    })
  },
  extreme(p, matched, rows) {
    const best = p.kind === 'best'
    const days = matched.filter((r) => r.steps > 0).sort((x, y) => (best ? y.steps - x.steps : x.steps - y.steps) || x.date.localeCompare(y.date))
    const name = p.period || '지금까지'
    if (!days.length) return say(`${name} 맞는 기록이 없어요.`)
    const scope = [name, who(p) ? `${who(p)} 중` : '', p.day_part ? `${p.day_part}에 주로 걸은 날 중` : ''].filter(Boolean).join(' ')
    const [top] = days
    const mean = avg(rows)
    let text = `${scope} 가장 ${best ? '많이' : '적게'} 걸은 날은 ${dayText(top)}, ${comma(top.steps)}걸음이에요.`
    if (best && mean && top.steps >= mean * 1.5) text += ` 평소 하루 평균의 ${(top.steps / mean).toFixed(1)}배예요.`
    return say(text, {
      facts: facts(dayText(top), top.steps, '걸음', days.slice(0, 5).map((r, i) => bar(shortDay(r), r.steps, i === 0))),
      sources: days.slice(0, 5),
      total: days.length,
    })
  },
  count(p, matched, rows, ov) {
    if (p.from && p.from === p.to && !p.kind) return HANDLERS.average(p, matched, rows, ov)
    const days = matched.filter((r) => r.steps > 0 || p.level === '쉬는 날' || p.max_steps).sort((a, b) => b.date.localeCompare(a.date))
    const name = p.period || '지금까지'
    const what = kindOfDay(p)
    if (!days.length) return say(`${name} ${what}은 없어요.`, { facts: facts(what, 0, '일') })
    const months = {}
    for (const r of rows) months[r.date.slice(0, 7)] ??= 0
    for (const r of days) months[r.date.slice(0, 7)] += 1
    const recent = Object.keys(months).sort().slice(-5)
    const top = recent.reduce((a, k) => (months[k] > months[a] ? k : a))
    const bars = recent.length > 1 && !p.period ? recent.map((k) => bar(`${Number(k.slice(5))}월`, months[k], k === top)) : []
    return say(`${name} ${what}은 모두 ${days.length}일이에요. 가장 최근은 ${dayText(days[0])}이에요.`, {
      facts: facts(`${name} ${what}`, days.length, '일', bars),
      sources: days.slice(0, 5),
      total: days.length,
    })
  },
}
HANDLERS.best = HANDLERS.extreme
HANDLERS.worst = HANDLERS.extreme

/** { text, facts, sources, total } 또는 못 알아들었으면 null. rows는 최근 날이 앞. */
export function answer(plan, matched, rows, ov) {
  if (plan.unsupported) return say(`${plan.unsupported}는 기록에 없어서 답할 수 없어요. 걸음 수, 날짜, 시간대는 물어볼 수 있어요.`)
  if (!plan.kind && !isFiltered(plan)) return null
  return (HANDLERS[plan.kind] ?? HANDLERS.count)(plan, matched, rows, ov)
}

/** '누구랑 제일 많이 걸었어?' got: 서버의 GET /me/buddies/ 와 같은 모양 */
export function buddyReply(got) {
  const list = got.buddies ?? []
  if (!list.length) return say(got.status === 'unavailable' ? '지금은 함께 걸은 친구를 불러오지 못했어요. 잠시 뒤 다시 물어봐 주세요.' : '아직 함께 걸은 친구의 기록이 없어요.')
  const [top, ...others] = list
  const next = others.slice(0, 2).map((b) => b.name).join(', ')
  return say(`가장 많이 함께 걸은 친구는 ${josa(top.name, '이에요', '예요')}.${next ? ` 다음은 ${next} 순서예요.` : ''}`, {
    facts: facts('함께 걸은 걸음', top.steps, '걸음', list.slice(0, 5).map((b, i) => bar(b.name, b.steps, i === 0))),
  })
}

/** '모찌랑 얼마나 걸었어?' got: 앱의 함께 걸은 기록(GET /me/favorite-buddies/) */
export function partnerReply(got, name) {
  const list = got.buddies ?? []
  if (!list.length) return buddyReply(got)
  const at = list.findIndex((b) => b.name === name)
  if (at < 0) return say('함께 걸은 친구 중에 그 이름이 없어요. 앱에서 함께 걸은 친구만 답할 수 있어요.')
  const { steps } = list[at]
  const place = at === 0 ? '가장 많이 함께 걸은 친구예요.' : `함께 걸은 친구 ${list.length}마리 중 ${at + 1}번째로 많아요.`
  const bars = list.slice(0, 5).map((b) => bar(b.name, b.steps, b.name === name))
  return say(`${josa(name, '과', '와')} 함께 ${comma(steps)}걸음 걸었어요. ${place}`, { facts: facts(`${josa(name, '과', '와')} 함께 걸은 걸음`, steps, '걸음', bars.length > 1 ? bars : []) })
}

// ── 이어서 물을 것(answers.py의 nexts와 같다) ──────────────────────────
const LIST = ['그중 가장 많이 걸은 날은?', '그중 주말만', '그중 저녁만', '평균은?', '지난달은?']
const EXTREME = ['그중 주말만', '지난달은?', '이번 달은?', '그중 저녁만', '그중 가장 적게 걸은 날은?']
const AVERAGE = ['그중 가장 많이 걸은 날은?', '지난달은?', '그중 주말만', '그중 저녁만', '이번 달은?']
const COMPARE = ['그중 주말만', '그중 평일만', '그중 저녁만']
const HABIT = ['지난달은?', '이번 달은?', '몇 월에 제일 많이 걸었어?', '주로 언제 걸어?']
const NEXTS = {
  list: LIST, count: LIST, best: EXTREME, worst: EXTREME, average: AVERAGE, total: AVERAGE, versus: COMPARE, trend: COMPARE,
  weekday: HABIT, weekend: HABIT, when: HABIT, month: HABIT,
}

/** 조건을 좁히거나 바꿔 이어 물을 말. 눌렀을 때 맞는 날이 하나도 없는 것과 지금과 같은 것은 빼고, 맞는 날이 없었으면 조건을 빼는 말을 준다. */
export function nexts(plan, total, rows, today, asked = '') {
  const out = []
  if (plan && !plan.unsupported && (plan.kind || isFiltered(plan)) && !['peers', 'streak', 'buddy', 'report'].includes(plan.kind)) {
    if (!total && [null, 'count', 'best', 'worst', 'average', 'total'].includes(plan.kind)) out.push(...groups(plan).map((g) => g.drop))
    else {
      const daysOf = (p) => rows.filter((r) => r.steps > 0 && matches(p, r)).map((r) => r.date).join()
      const seen = new Set([`${daysOf(plan)}|${plan.kind}`])
      for (const text of NEXTS[plan.kind ?? 'list'] ?? []) {
        const [then] = follow(plan, text, today)
        const days = daysOf(then)
        const key = `${days}|${then.kind}`
        if (!days || seen.has(key) || then.labels.join() === plan.labels.join()) continue
        seen.add(key)
        out.push(text)
      }
    }
  }
  for (const text of EXAMPLES) if (text.replace(/\?$/, '') !== asked && out.length < 4) out.push(text)
  return out.slice(0, 4)
}
