// 내 펫에게 묻기의 길잡이: 닉네임 이야기 → 일기(lib/petAsk.js) → 내 통계 순서로 답을 고른다.
// 통계 답은 내 통계 화면이 쓰는 것과 같은 응답(GET /api/me/overview/)의 값을 그대로 읽는다. 모델이 배우거나 새로 계산하는 것이 아니다.
// 비교할 값이 없으면(null) 0이라고 하지 않고 "아직 비교할 만큼 기록이 없어"라고 한다. 통계를 못 불러와도 일기 답은 그대로 된다.
// 이 답은 AI에 보낼 초안이자 AI가 안 될 때의 답이다(views/WalkDiaryView.vue). local: 근거 날짜가 없어도 되는 답.
import { awardAnswer } from './awards.js'
import { findMonth, findMonthDay, findYear } from './dateText.js'
import { MOCHI_HERO, SPIKE_STEPS, addDays, amountText, countable, iya, kstToday, neun, rang, wa, weekStart, ya } from './diary.js'
import { formatTopPercent } from './format.js'
import { PARTS, hourName, partOf, partSteps } from './hours.js'
import { shortWeekday } from './labels.js'
import { DUNNO, NO_RECORD, askPet, diaryWords, dunno, petInText, placeAsked, strangerIn } from './petAsk.js'

const num = (n) => Math.round(n).toLocaleString('ko-KR')
const steps = (n) => `${num(n)}걸음`
const isNum = (v) => typeof v === 'number' && Number.isFinite(v)
const md = (iso) => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`
const WEEK = ['월', '화', '수', '목', '금', '토', '일']
const NOT_ENOUGH = '아직 비교할 만큼 기록이 없어. 조금 더 같이 걷고 다시 물어봐 줘!'

/** "나에 대해" 추천 질문(통계와 닉네임). "우리 일기에서"는 lib/petAsk.js suggestionsFor */
export const ABOUT_ME = ['내가 누구게?', '나는 어떤 산책러야?', '나 잘 걷고 있어?', '요즘 걸음이 늘었어?', '몇 시에 제일 많이 걸어?', '하루에 얼마나 걸어?', '나 저녁에 많이 걸어?', '주말에 더 많이 걸어?', '나랑 비슷한 사람 있어?', '며칠째 이어서 걷고 있어?', '지난주엔 얼마나 걸었어?', '또래보다 많이 걸어?']

// ---- 닉네임 · 인사 ------------------------------------------------------------------------
const WHO_ARE_YOU =
  /(?:너|넌|네|니)(?:는|가)?\s*(?:누구(?!랑|하고|와|를|한테)|이름)|^(?:너|넌|너는)\s*(?:어떤|무슨)\s*(?:펫|애|아이|친구|동물|강아지|고양이)|너(?:에\s*대해|를\s*소개)|^(?:자기|네|니)\s*소개/
const WHO_AM_I =
  /(?:^|\s)(?:내가|나는|난|나|제가|저는)\s*누구(?!랑|하고|와|를|한테)|내\s*(?:이름|닉네임|별명)|^누구게|누군지\s*(?:알|맞)|^(?:너\s*)?(?:나|날|나를|내가\s*누군지)\s*(?:기억|알아)|뭐라고\s*(?:불러|부르|부를)/

function talkAnswer(q, { days, review, hero, nick, pets }) {
  const hey = nick ? `${ya(nick)}, ` : ''
  const mine = review?.pets?.find((p) => p.id === hero.id) ?? null
  const withHero = days.filter((d) => d.pet?.id === hero.id && !d.pet.assumed)
  const reply = (answer, evidence = [], expression = 'happy') => ({ answer, expression, evidence, local: true })
  const ev = (d, note) => ({ date: d.date, label: md(d.date), note })
  if (WHO_ARE_YOU.test(q)) {
    const first = withHero[0]
    return reply(`나는 ${iya(hero.name)}!${first ? ` ${md(first.date)}에 ${nick ? `${rang(nick)} ` : ''}처음 같이 걸었지.` : ' 이 일기장을 지키고 있어.'}`, first ? [ev(first, '처음 같이 걸은 날')] : [])
  }
  if (WHO_AM_I.test(q)) {
    const hello = nick ? `${ya(nick)}, 안녕! 내가 모를 리 없지.` : '이름은 아직 못 들었지만 발소리로 알지!'
    const best = [...withHero].filter(countable).sort((a, b) => b.steps - a.steps)[0]
    if (mine?.steps > 0) return reply(`${hello} 우리 ${mine.days}일 동안 ${steps(mine.steps)}이나 같이 걸었잖아.`, [ev(withHero[0], '처음 같이 걸은 날'), ...(best && best !== withHero[0] ? [ev(best, steps(best.steps))] : [])])
    if (review?.stepDays) return reply(`${hello} 일기에 ${review.appDays}일, ${steps(review.totalSteps)}이 차곡차곡 쌓여 있어.`)
    return reply(`${hello} 우리 일기가 벌써 ${review?.days ?? 0}일치야.`)
  }
  if (petInText(q, days, pets)) return null // "요피야 고마워"처럼 펫 이름이 있으면 일기에서 찾는다
  if (/고마워|고맙/.test(q)) return { ...reply(`나야말로 고마워${nick ? `, ${ya(nick)}` : ''}! 내일도 같이 걷자.`), light: true }
  if (/^(?:나도?\s*)?(?:너(?:를|가)?\s*)?(?:좋아해|사랑해)[!~.\s]*$/.test(q)) return { ...reply(`나도 ${nick ? `${rang(nick)} ` : '같이 '}걷는 게 제일 좋아!`), light: true }
  if (/힘들|지쳤|위로|칭찬/.test(q)) {
    const run = review?.runs?.now ?? 0
    return reply(run > 1 ? `${hey}${run}일째 하루도 안 빠졌어. 진짜 대단해! 내가 제일 잘 알아.` : `${hey}오늘은 푹 쉬어도 괜찮아. 걷고 싶을 때 내가 옆에 있을게!`)
  }
  return null
}

// ---- 내 통계 ----------------------------------------------------------------------------
// 띄어쓰기를 없앤 글에서 찾는다("나는 무슨 유형이야?" = "나는무슨유형이야"). 앞에 있는 것이 먼저다.
// "몇 시에 제일 많이" · "무슨 요일에 제일 많이"는 날짜가 아니라 평소를 묻는 말이다
const KINDS = [
  ['mate', /소울메이트|(?:나|저)(?:랑|와|하고)(?:비슷|닮)|비슷한(?:사람|산책러|친구|유저)|닮은/],
  ['type', /(?:어떤|무슨)(?:산책러|사람|유형|타입|스타일)|(?:^|나|내|나의|산책)(?:유형|타입|스타일)|(?:^|[^하])(?:나는|난|나|내가)어때|내통계|통계(?:알려|보여|말해|요약)|한줄|나(?:에대해|에관해|를소개|를설명)|기록(?:을|좀)?(?:요약|정리)|요약(?:해|좀)/],
  ['peer', /또래|남들|다른(?:사람|산책러)|상위|등수|몇등|사람들?보다|잘걷|잘걸|(?:많이|적게|조금)걷(?:는편|는거|는건|는축|고있|나\??$|니\??$|지\??$)|(?:^|나|난|나는|내가)많이걸어\??$/],
  ['weekend', /주말|평일/],
  ['weekday', /요일/],
  ['week', /(?:지난|저번|이번)주/],
  ['change', /늘었|줄었|늘고|줄고|추세|예전보다|전보다|게을러|부지런|뜸해/],
  ['tenk', /만(?:보|걸음)|10,?000/],
  ['streak', /이어서|이어걷|연속|며칠째|안쉬/],
  ['hour', /몇시|시간대|아침형|저녁형|언제(?!부터)[^?]*(?:걸어|걷)/],
  ['average', /하루에|하루평균|평균|보통|평소|최근에?얼마나/],
  ['change', /요즘|요새|최근에?어때/],
]
const squeeze = (q) => String(q ?? '').replace(/\s+/g, '')
// 물어본 시간대. 오전 · 오후처럼 넓은 말은 시각 범위로 센다
const PART_WORDS = [...PARTS, { name: '점심', from: 11, to: 14 }, { name: '오전', from: 0, to: 12 }, { name: '오후', from: 12, to: 24 }]
/** "나 저녁에 많이 걸어?" · "밤에도 걸어?" · "저녁형이야?" → 그 시간대 하나. 둘 이상 말했거나 시각을 물으면 null */
export function partAsked(q) {
  const t = squeeze(q)
  if (/몇시|시간대|언제/.test(t) || !/걸|걷|산책|형|비율|(?:은|는|엔|에는|에도)\??$/.test(t)) return null
  const hits = PART_WORDS.filter((p) => (p.name === '낮' || p.name === '밤' ? new RegExp(`${p.name}(?:에|엔|형|산책|은|시간)`) : new RegExp(p.name)).test(t))
  return hits.length === 1 ? hits[0] : null
}
export const statKind = (q) => {
  const t = squeeze(q)
  const kind = KINDS.find(([, re]) => re.test(t))?.[0] ?? null
  return partAsked(q) && !['mate', 'type', 'weekend', 'weekday', 'week', 'change', 'tenk'].includes(kind) ? 'part' : kind
}

/** 값 비교를 말로: 12 → "또래 평균보다 12% 더 걸어", 0 → "또래 평균과 비슷하게 걸어" */
const versus = (base, p) => (p === 0 ? `${wa(base)} 비슷하게 걸어` : `${base}보다 ${Math.abs(p)}% ${p > 0 ? '더' : '덜'} 걸어`)
/**
 * 또래 중 등수와 평균과의 차이가 엇갈리는 까닭. gap: 또래 평균과의 차이(걸음이나 %, 음수면 덜 걸음)
 * → { place: 등수가 가운데의 어느 쪽인지, pull: 평균이 왜 거기 있는지, than: 평균과 견준 말 } | null(엇갈리지 않음)
 */
export function mixedPeer(percentile, gap) {
  if (!isNum(percentile) || !isNum(gap)) return null
  const top = Math.round(100 - percentile) // 화면의 "상위 N%"와 같은 반올림
  if (top <= 50 && gap < 0) return { place: top === 50 ? '가운데쯤' : '가운데보다 위', pull: '많이 걷는 몇 사람이 평균을 끌어올려서', than: '적다' }
  if (top > 50 && gap > 0) return { place: '가운데보다 아래', pull: '적게 걷는 몇 사람이 평균을 끌어내려서', than: '많다' }
  return null
}
/** 엇갈리면 "등수는 가운데보다 위인데, 많이 걷는 몇 사람이 평균을 끌어올려서 또래 평균보다는 …", 아니면 "또래 평균보다 …" */
const peerLine = (percentile, gap, rest) => {
  const why = mixedPeer(percentile, gap)
  return why ? `등수는 ${why.place}인데, ${why.pull} 또래 평균보다는 ${rest}` : `또래 평균보다 ${rest}`
}
const topBar = (bars) => {
  const max = Math.max(...bars.map((b) => b.value))
  return bars.map((b) => ({ ...b, on: b.on ?? b.value === max }))
}

/** 물어본 시간대의 비율로 답하기. avg: 0~23시 평균 걸음 */
function partAnswer(part, avg, reply, none) {
  const all = avg.reduce((n, v) => n + v, 0)
  if (!all) return none('걷는 시각은 아직 비교할 만큼 기록이 없어.')
  const share = (p) => Math.round((partSteps(avg, p) / all) * 100)
  const mine = share(part)
  const best = PARTS.reduce((a, p) => (partSteps(avg, p) > partSteps(avg, a) ? p : a))
  const top = best.name === part.name || (best.from >= part.from && best.to <= part.to)
  const say = top
    ? `응! 하루 걸음의 ${mine}%를 ${part.name}에 걸어. ${best.name === part.name ? '그때 제일 많이 걷더라.' : `그중에서도 ${best.name}에 제일 많이!`}`
    : mine > 0
      ? `${part.name}에는 하루 걸음의 ${mine}%를 걸어. 제일 많이 걷는 건 ${best.name}이고, ${share(best)}%야.`
      : `${part.name}에는 거의 안 걸어. 하루 걸음의 1%도 안 돼! 제일 많이 걷는 건 ${best.name}이고, ${share(best)}%야.`
  const wide = !PARTS.some((p) => p.name === part.name)
  const bars = [...(wide ? [{ label: part.name, value: mine, on: true }] : []), ...PARTS.map((p) => ({ label: p.name, value: share(p), on: p.name === part.name }))]
  return reply(say, { caption: '하루 걸음에서 차지하는 비율', unit: '%', bars })
}

/** "나랑 비슷한 사람 있어?" 다음의 "다음은?": 서버는 한 사람씩 보내지 않는다. 이름을 지어내지 않고 묶음 평균(overview.similar)으로 답한다 */
export function similarGroup(overview, again = false) {
  const g = overview?.similar
  const base = { expression: 'neutral', evidence: [], local: true, stat: true, topic: { kind: 'stat', stat: 'mates', date: null } }
  if (again || !g?.count || !isNum(g.avg_steps)) {
    return { ...base, stat: false, empty: true, answer: again ? '더는 한 사람씩 알 수 없어. 대신 닉네임을 말해 주면 얼마나 닮았는지 알려 줄게!' : '그다음으로 비슷한 사람은 나도 몰라. 아직 묶어 볼 만큼 모이지 않았어.' }
  }
  const part = g.peak_day_part ? ` ${g.peak_day_part}에 제일 많이 걷는대.` : ''
  return {
    ...base,
    expression: 'happy',
    answer: `한 사람씩은 나도 몰라. 대신 너와 비슷한 산책러 ${g.count}명을 묶어 보면 하루 평균 ${steps(g.avg_steps)}쯤이야.${part}`,
    note: { caption: `나와 비슷한 산책러 ${g.count}명`, tiles: [{ label: '하루 평균', value: steps(g.avg_steps) }, ...(g.peak_day_part ? [{ label: '많이 걷는 때', value: g.peak_day_part }] : [])] },
  }
}

/**
 * 통계 질문의 답 | null(통계 질문이 아니거나, 통계를 못 불러왔고 일기에서 답할 수 있는 질문)
 * overview: /api/me/overview/ 응답(못 받았으면 null), overviewState: idle | loading | ok | error | off
 * empty: 답할 값이 없다는 뜻(추천 질문으로 보여 주지 않는다). 가장 바깥의 needsOverview는 askDiary가 붙인다.
 * note: 통계 쪽지 { caption, tiles: [{ label, value }] } 또는 { caption, unit, bars: [{ label, value, on }] }
 */
export function statAnswer(q, { days = [], review = null, nick = null, overview = null, overviewState = 'ok', today = kstToday() } = {}) {
  const kind = statKind(q)
  if (!kind) return null
  const topic = { kind: 'stat', stat: kind, date: null }
  const reply = (answer, note = null, evidence = [], expression = 'happy') => ({ answer, expression, evidence, note, stat: true, local: true, topic })
  const none = (text = NOT_ENOUGH) => ({ ...reply(text, null, [], 'neutral'), empty: true })
  const diaryDays = new Map(days.map((d) => [d.date, d]))
  const app = days.filter(countable)

  if (!overview) {
    // 통계를 못 불러왔을 때: 일기에 있는 값으로 답할 수 있으면 일기로
    const fromDiary = (answer, evidence = []) => ({ answer, expression: 'calm', evidence, local: true, topic })
    // 시간대 합이 하루 합계와 맞는 기록이 있으면 일기로 답한다
    if (kind === 'part' && review?.hourly?.exact) return { ...partAnswer(partAsked(q), review.hourly.avg, reply, none), stat: false, note: null }
    if (kind === 'hour' && review?.hourly) return fromDiary(`일기를 보니 ${hourName(review.hourly.peak)}에 제일 많이 걸어!`)
    if (kind === 'weekend' || kind === 'week') return null
    if (kind === 'type' && review?.stepDays) return fromDiary(`일기로 보면 ${review.appDays}일 동안 ${steps(review.totalSteps)}을 걸었${review.hourly ? `고, ${hourName(review.hourly.peak)}에 제일 많이 걸어` : '어'}! 또래와 비교하는 건 내 통계를 불러와야 알 수 있어.`)
    if (kind === 'streak' && review?.runs?.now) return fromDiary(`일기를 보니 ${review.runs.now}일째 이어서 걷는 중이야!`)
    if (kind === 'average' && review?.avgSteps) return fromDiary(`일기에서는 하루 평균 ${steps(review.avgSteps)}이야.`)
    if (kind === 'tenk' && app.length) return fromDiary(`일기에서 만 보를 넘긴 날은 ${app.filter((d) => d.steps >= 1e4).length}일이야.`)
    return none(overviewState === 'off' ? '로그인하면 내 통계로 답해 줄게. 일기 이야기는 물어봐도 돼!' : '지금은 내 통계를 불러오지 못했어. 일기 이야기는 물어봐도 돼!')
  }
  if (!overview.has_data || !overview.me) return none()

  const m = overview.me
  const resting = overview.resting === true
  const span = resting ? '마지막 기록까지 4주' : '최근 4주'
  const lately = resting ? '마지막 기록까지 4주는' : '요즘 4주는'
  const daily = (overview.daily ?? []).filter((d) => d.steps > 0 && d.steps <= SPIKE_STEPS)
  const shares = () => {
    const avg = Array.from({ length: 24 }, (_, h) => overview.hourly?.find((x) => x.hour === h)?.avg_steps ?? 0)
    const all = avg.reduce((n, v) => n + v, 0)
    return all > 0 ? PARTS.map((p) => ({ label: p.name, value: Math.round((partSteps(avg, p) / all) * 100) })) : null
  }

  if (kind === 'part') return partAnswer(partAsked(q), Array.from({ length: 24 }, (_, h) => overview.hourly?.find((x) => x.hour === h)?.avg_steps ?? 0), reply, none)
  if (kind === 'mate') {
    const mate = overview.soulmate
    if (!mate?.nickname || !isNum(mate.score)) return none('나랑 비슷한 산책러를 찾기엔 아직 비교할 만큼 기록이 없어.')
    const why = (mate.reasons ?? []).map((r) => String(r).replace(/요[.!]?$/, '')).join(', ')
    const parts = mate.match?.parts
    const labels = parts?.labels ?? []
    const max = Math.max(0, ...(parts?.me ?? []))
    const bars = labels.length && parts.me?.length === labels.length ? labels.map((label, i) => ({ label, value: Math.round(parts.me[i]), on: parts.me[i] === max })) : null
    return reply(`${mate.nickname} 님이랑 ${Math.round(mate.score * 100)}%나 닮았어!${why ? ` ${why}.` : ''}`, bars ? { caption: '내가 걷는 때', unit: '%', bars } : { tiles: [{ label: '닮은 정도', value: `${Math.round(mate.score * 100)}%` }] })
  }
  if (kind === 'type') {
    const line = String(overview.latest_summary?.summary?.headline ?? '').trim().replace(/[\s.!~]+$/, '')
    const name = line || (m.peak_day_part ? `${m.peak_day_part}형 산책러` : '')
    const bits = []
    if (name) bits.push(`${neun(nick ?? '너')} ${iya(name)}!`)
    bits.push(isNum(m.vs_peer_pct) ? `${m.vs_peer_pct === 0 ? versus('또래 평균', 0) : peerLine(m.percentile, m.vs_peer_pct, `${Math.abs(m.vs_peer_pct)}% ${m.vs_peer_pct > 0 ? '더' : '덜'} 걸어`)}.` : '또래와는 아직 비교할 만큼 기록이 없어.')
    if (isNum(m.weekend_vs_weekday_pct)) bits.push(`주말에는 ${versus('평일', m.weekend_vs_weekday_pct)}.`)
    if (isNum(m.change_pct)) bits.push(m.change_pct === 0 ? `${lately} 그 전 4주와 비슷해.` : `${lately} 그 전보다 ${Math.abs(m.change_pct)}% ${m.change_pct > 0 ? '늘었더라. 멋져!' : '줄었더라. 내가 더 졸라야겠어!'}`)
    const tiles = [
      isNum(m.avg_steps) && { label: '하루 평균', value: steps(m.avg_steps) },
      isNum(m.percentile) && { label: '또래 중', value: formatTopPercent(m.percentile) },
      isNum(m.peak_hour) && { label: '많이 걷는 때', value: hourName(m.peak_hour) },
      m.streak_days > 0 && { label: '이어 걷기', value: `${m.streak_days}일째` },
    ].filter(Boolean)
    return reply(bits.join(' '), tiles.length ? { caption: span, tiles } : null)
  }
  if (kind === 'peer') {
    const avg = overview.peers?.avg_steps
    if (!isNum(avg) || !isNum(m.avg_steps)) return none()
    const gap = Math.round(m.avg_steps - avg)
    const rank = isNum(m.percentile) ? `또래${isNum(overview.peers.peers) ? ` ${num(overview.peers.peers)}명` : ''} 중에 ${iya(formatTopPercent(m.percentile))}! ` : ''
    const feel = gap === 0 ? '또래 평균과 똑같이 걸어!' : peerLine(m.percentile, gap, `하루에 ${steps(Math.abs(gap))} ${gap > 0 ? '더 걸어. 옆에서 걷는 나도 어깨가 으쓱해.' : '덜 걸어. 나랑 조금만 더 걸을까?'}`)
    return reply(rank + feel, { caption: `${span} 하루 평균`, unit: '걸음', bars: [{ label: '나', value: m.avg_steps, on: true }, { label: '또래 평균', value: avg, on: false }] })
  }
  if (kind === 'change') {
    if (!isNum(m.change_pct) || !isNum(m.prev_avg_steps) || !isNum(m.avg_steps)) return none()
    const p = m.change_pct
    const say = p === 0 ? `${lately} 그 전 4주와 비슷해. 꾸준한 것도 대단한 거야!` : p > 0 ? `${/늘/.test(q) ? '응, ' : /게을|줄/.test(q) ? '아니야! ' : ''}${lately} 그 전 4주보다 ${p}% 늘었어! 이대로 쭉 가자.` : `${lately} 그 전 4주보다 ${-p}% 줄었어. 괜찮아, 내일 조금만 더 걷자.`
    return reply(say, { caption: '하루 평균', unit: '걸음', bars: [{ label: resting ? '마지막 4주' : '최근 4주', value: m.avg_steps, on: true }, { label: '그 전 4주', value: m.prev_avg_steps, on: false }] })
  }
  if (kind === 'weekend') {
    if (!isNum(m.weekday_avg) || !isNum(m.weekend_avg) || !isNum(m.weekend_vs_weekday_pct)) return none('주말과 평일은 아직 비교할 만큼 기록이 없어.')
    const p = m.weekend_vs_weekday_pct
    return reply(`주말에는 ${versus('평일', p)}. ${p < 0 ? '주말에도 나랑 놀자!' : '나는 주말 산책이 제일 좋아!'}`, { caption: `${span} 하루 평균`, unit: '걸음', bars: topBar([{ label: '평일', value: m.weekday_avg }, { label: '주말', value: m.weekend_avg }]) })
  }
  if (kind === 'weekday') {
    const bars = WEEK.map((name) => {
      const list = daily.filter((d) => shortWeekday(d.weekday) === name).map((d) => d.steps)
      return { label: name, value: list.length ? list.reduce((n, v) => n + v, 0) / list.length : 0 }
    }).filter((b) => b.value > 0)
    if (bars.length < 2) return none('요일은 아직 비교할 만큼 기록이 없어.')
    const sorted = [...bars].sort((a, b) => b.value - a.value)
    return reply(`${sorted[0].label}요일에 제일 많이 걸어. 제일 적은 건 ${sorted.at(-1).label}요일이야.`, { caption: `${span} 하루 평균`, unit: '걸음', bars: topBar(bars) })
  }
  if (kind === 'week') {
    const monday = weekStart(today)
    const at = (n) => (overview.weekly ?? []).find((w) => w.week_start === addDays(monday, n) && w.active_days > 0)
    const now = /이번\s*주/.test(q)
    const [a, b] = now ? [at(0), at(-7)] : [at(-7), at(-14)]
    const [la, lb] = now ? ['이번 주', '지난주'] : ['지난주', '그 전 주']
    if (!a) return none(`${la} 걸음은 아직 통계에 없어.`)
    const compare = b ? ` ${lb}에는 ${steps(b.avg_steps)}이었고.` : ''
    return reply(`${la}에는 ${a.active_days}일 걸었고, 하루 평균 ${steps(a.avg_steps)}이야.${compare}`, b ? { caption: '하루 평균', unit: '걸음', bars: [{ label: la, value: a.avg_steps, on: true }, { label: lb, value: b.avg_steps, on: false }] } : { tiles: [{ label: '하루 평균', value: steps(a.avg_steps) }, { label: '걸은 날', value: `${a.active_days}일` }] })
  }
  if (kind === 'tenk') {
    const over = daily.filter((d) => d.steps >= 1e4)
    const all = app.filter((d) => d.steps >= 1e4).length
    const evidence = [...over].sort((a, b) => b.steps - a.steps).filter((d) => diaryDays.has(d.date)).slice(0, 3)
    return reply(`${span}에 만 보를 넘긴 날은 ${over.length ? `${over.length}일이야` : '아직 없어'}.${all > over.length ? ` 일기를 다 합치면 ${all}일!` : ''}`, { caption: span, tiles: [{ label: '만 보 넘긴 날', value: `${over.length}일` }, { label: '걸은 날', value: `${daily.length}일` }] }, evidence.map((d) => ({ date: d.date, label: md(d.date), note: amountText(diaryDays.get(d.date), 'steps') })))
  }
  if (kind === 'streak') {
    if (!isNum(m.streak_days)) return none()
    const n = m.streak_days
    return reply(n > 1 ? `${n}일째 이어서 걷는 중이야! 하루도 안 빠졌어.` : '지금은 이어 걷기를 새로 시작할 때야. 오늘 같이 나갈까?', { tiles: [{ label: '이어 걷기', value: `${n}일째` }, ...(isNum(m.active_days) ? [{ label: span, value: `${m.active_days}일 걸음` }] : [])] })
  }
  if (kind === 'hour') {
    if (!isNum(m.peak_hour)) return none('걷는 시각은 아직 비교할 만큼 기록이 없어.')
    const part = partOf(m.peak_hour).name
    const bars = shares()
    const share = bars?.find((b) => b.label === part)?.value
    return reply(`${hourName(m.peak_hour)}에 제일 많이 걸어.${share ? ` 하루 걸음의 ${share}%가 ${iya(part)}.` : ''} 그때 되면 나도 현관 앞에서 기다려!`, bars ? { caption: `${span} 걷는 때`, unit: '%', bars: topBar(bars) } : { caption: span, tiles: [{ label: '많이 걷는 때', value: hourName(m.peak_hour) }] })
  }
  if (!isNum(m.avg_steps)) return none()
  return reply(`${span} 동안 하루 평균 ${steps(m.avg_steps)}을 걸었어.${isNum(m.total_steps) ? ` 다 더하면 ${steps(m.total_steps)}이야!` : ''}`, {
    caption: '걸은 날만 센 평균',
    tiles: [{ label: '하루 평균', value: steps(m.avg_steps) }, ...(isNum(m.total_steps) ? [{ label: '4주 합계', value: steps(m.total_steps) }] : []), ...(isNum(m.active_days) ? [{ label: '걸은 날', value: `${m.active_days}일` }] : [])],
  })
}

// ---- 고르기 ------------------------------------------------------------------------------
/** 날짜 · 달 · 장소 · 여행 · 펫 · 상장, 그리고 "제일 많이 걸은 날"은 일기에서 먼저 찾는다 */
export function asksDiary(q, { days = [], awards = null, pets = null } = {}) {
  if (findMonthDay(q) || findMonth(q) || findYear(q)) return true
  if (awardAnswer(q, awards) || petInText(q, days, pets) || placeAsked(q, days)) return true
  if (strangerIn(q)) return true
  // "요즘 하루에 얼마나 걸어?"처럼 평소를 묻는 말은 통계로
  if (diaryWords(q)) return true
  return /가장|제일|최고|젤/.test(q) && /날|적게|조금/.test(q) && !/몇\s*시|요일|평일|주말/.test(q)
}

/**
 * 질문 하나 → { answer, expression, evidence, topic?, note?(통계 쪽지), stat?, local?(근거 날짜가 없어도 되는 답), light?(가벼운 말), unclear?, empty?,
 *   needsOverview?(통계를 아직 못 받았다: 화면이 기다렸다가 다시 묻는다) }
 * ctx: { days, review, hero, nick, awards, pets, overview, overviewState, today }. 이어지는 말과 이름 이야기는 lib/askTalk.js converse가 먼저 푼다.
 */
export function askDiary(question, ctx) {
  const q = String(question ?? '').trim()
  const { days = [], review = null, hero = MOCHI_HERO } = ctx
  if (q && days.length && review) {
    const talk = talkAnswer(q, { ...ctx, days, review, hero })
    if (talk) return talk
    if (NO_RECORD.test(q)) return dunno()
    if (statKind(q) && !asksDiary(q, ctx)) {
      const wait = !ctx.overview && !['ok', 'off'].includes(ctx.overviewState) ? { needsOverview: true } : {}
      return { ...(statAnswer(q, ctx) ?? askPet(q, { ...ctx, days, review, hero })), ...wait }
    }
  }
  const rule = askPet(q, { ...ctx, days, review, hero })
  // 인사에 닉네임을 붙인다
  if (ctx.nick && rule.hello) return { ...rule, answer: rule.answer.replace('안녕!', `안녕, ${ya(ctx.nick)}!`), local: true }
  return rule
}
export { DUNNO }
