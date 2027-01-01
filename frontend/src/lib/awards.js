// 상장: 일기 장 목록(lib/diary.js buildDiary)에서 받은 날짜 · 지금 값 · 목표를 계산한다. 서버로 보내는 것은 없다.
// 앱 기록 상장은 걸음 · 시간대 · 펫에서, 나들이상 · 길 탐험상은 구글 지도 파일이 있을 때만 나온다.
// 하루 8만 보를 넘은 날(d.spike)은 넣지 않는다. 단, 이어 걷기(개근상)에는 걸은 날로 센다.
import { countable, isNextDay, kstToday, neun, petTotals, rang, walkRuns } from './diary.js'
import { PARTS, partSteps } from './hours.js'

const num = (n) => Math.round(n).toLocaleString('ko-KR')
const one = (n) => Math.round(n * 10) / 10
const md = (iso) => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`
const [, MORNING, , , NIGHT] = PARTS // 6~10시대 · 21~23시대

export const MORNING_STEPS = 1500
export const NIGHT_STEPS = 1200

/** 날짜 순서로 더하다가 목표를 처음 넘은 날 */
function crossed(days, value, goal) {
  let sum = 0
  for (const d of days) if ((sum += value(d)) >= goal) return d.date
  return null
}
const nth = (days, n) => days[n - 1]?.date ?? null
const total = (days, value) => days.reduce((n, d) => n + value(d), 0)

/**
 * → { list(정해진 순서), got(받은 상장, 같은 순서), wait(곧 받을 상장, 많이 모은 순), latest(가장 최근에 받은 상장) }
 * 상장 하나: { id, name, art(도트 그림 이름), tier(gold | silver | bronze), at(받은 날짜, 아직이면 null), now(지금 값), goal(목표), unit,
 *   short(사진 아래 한 줄), body(상장 글), pet(사진에 설 펫 { id, name, portrait }, 받은 날의 펫), no(받은 순서) }
 */
export function buildAwards(days, { today = kstToday() } = {}) {
  const app = days.filter(countable)
  const walked = days.filter((d) => d.steps > 0)
  const google = days.filter((d) => d.google !== false)
  const list = []
  const add = (id, name, art, tier, at, now, goal, unit, short, body) => list.push({ id, name, art, tier, at: at ?? null, now, goal, unit, short, body })

  const steps = total(app, (d) => d.steps)
  add('t300', '삼십만 걸음상', 'cup', 'gold', crossed(app, (d) => d.steps, 3e5), steps, 3e5, '걸음', `모두 ${num(steps)}걸음`,
    '위 사람은 한 걸음 한 걸음 쌓아 모두 30만 걸음을 넘겼으므로, 그 끈기를 칭찬하며 이 상장을 드립니다.')

  const top = petTotals(days)[0] ?? null
  const mine = top ? app.filter((d) => d.pet?.id === top.id && !d.pet.assumed) : []
  add('buddy', '단짝상', 'heart', 'gold', crossed(mine, (d) => d.steps, 1e5), top?.steps ?? 0, 1e5, '걸음', top ? `${rang(top.name)} ${top.days}일` : '',
    top ? `위 사람은 ${rang(top.name)} ${top.days}일을 함께하며 ${num(top.steps)}걸음을 나란히 걸었으므로, 둘의 우정을 축하하며 이 상장을 드립니다.` : '')

  const best = app.length ? app.reduce((a, d) => (d.steps > a.steps ? d : a)) : null
  add('best', '최고의 하루상', 'crown', 'gold', app.length >= 7 ? best.date : null, app.length, 7, '일', best ? `하루 ${num(best.steps)}걸음` : '',
    best ? `위 사람은 ${md(best.date)} 하루에 ${num(best.steps)}걸음을 걸어 가장 높은 기록을 세웠으므로 이 상장을 드립니다.` : '')

  const runs = walkRuns(days, today)
  const runDay = (n) => walked.find((d) => runs.at.get(d.date) >= n) ?? null
  const from = (d, n) => walked[walked.indexOf(d) - n + 1].date
  const week = runDay(7)
  add('streak7', '일주일 개근상', 'cal', 'silver', week?.date, week ? runs.best : runs.now, 7, '일', '7일 내내 걷기',
    week ? `위 사람은 ${md(from(week, 7))}부터 ${md(week.date)}까지 하루도 빠짐없이 걸었으므로, 그 성실함을 칭찬하며 이 상장을 드립니다.` : '')

  const man = app.filter((d) => d.steps >= 1e4)
  add('man', '만보상', 'hill', 'silver', nth(man, 1), best?.steps ?? 0, 1e4, '걸음', `만 걸음 ${man.length}번`,
    `위 사람은 하루 만 걸음을 모두 ${man.length}번 넘겼으므로, 튼튼한 두 발을 칭찬하며 이 상장을 드립니다.`)

  if (google.length) {
    const trips = google.filter((d) => d.trip)
    add('trip', '나들이상', 'train', 'silver', nth(trips, 3), trips.length, 3, '일', `멀리 간 날 ${trips.length}일`,
      `위 사람은 ${trips.length}일이나 멀리 나가 새로운 길을 걸었으므로 이 상장을 드립니다.`)
  }

  // 시간대 상장은 시간대 기록이 하나라도 있을 때만 보여 준다(없으면 0일이 아니라 모르는 것)
  const timed = app.filter((d) => d.hours)
  if (timed.length) {
    const morning = timed.filter((d) => partSteps(d.hours, MORNING) >= MORNING_STEPS)
    add('morning', '아침 햇살상', 'sun', 'silver', nth(morning, 10), morning.length, 10, '일', `아침 산책 ${morning.length}일`,
      `위 사람은 아침에 ${num(MORNING_STEPS)}걸음 넘게 걸은 날이 ${morning.length}일이나 되므로, 부지런한 아침을 칭찬하며 이 상장을 드립니다.`)
  }
  if (google.length) {
    const km = total(google, (d) => d.walkMeters) / 1000
    add('road', '길 탐험상', 'road', 'bronze', crossed(google, (d) => d.walkMeters, 5e4), one(km), 50, 'km', `걸은 길 ${one(km)}km`,
      '위 사람은 지도에 남긴 길이 모두 50km를 넘었으므로, 그 모험심을 칭찬하며 이 상장을 드립니다.')
  }
  if (timed.length) {
    const night = timed.filter((d) => partSteps(d.hours, NIGHT) >= NIGHT_STEPS)
    add('night', '달빛 산책상', 'moon', 'bronze', nth(night, 5), night.length, 5, '일', `밤 산책 ${night.length}일`,
      `위 사람은 밤 9시가 넘어서도 ${num(NIGHT_STEPS)}걸음 넘게 걸은 날이 ${night.length}일이나 되므로, 달님을 대신해 이 상장을 드립니다.`)
  }

  // 토 · 일을 모두 걸은 주말: 일요일이고 바로 앞 기록이 전날(토요일)
  const weekends = app.filter((d, i) => d.weekday === '일' && i > 0 && isNextDay(app[i - 1].date, d.date))
  add('weekend', '주말 산책상', 'tree', 'bronze', nth(weekends, 3), weekends.length, 3, '번', `꽉 찬 주말 ${weekends.length}번`,
    `위 사람은 토요일과 일요일을 모두 걸은 주말이 ${weekends.length}번이나 되므로, 알찬 주말을 칭찬하며 이 상장을 드립니다.`)

  const kinds = []
  for (const d of app) if (d.pet && !d.pet.assumed && !kinds.some((k) => k.pet.id === d.pet.id)) kinds.push(d)
  add('all', '골고루상', 'rain', 'bronze', nth(kinds, 5), kinds.length, 5, '마리', `펫 ${kinds.length}마리와 산책`,
    `위 사람은 펫 ${kinds.length}마리와 골고루 산책하며 누구도 서운하지 않게 하였으므로 이 상장을 드립니다.`)

  const first = app[0] ?? null
  const mate = first?.pet && !first.pet.assumed ? `${rang(first.pet.name)} ` : ''
  add('first', '첫걸음상', 'paw', 'bronze', first?.date, first ? 1 : 0, 1, '일', '첫 산책',
    `위 사람은 ${mate}첫걸음을 내디뎠으므로, 그 설레는 시작을 축하하며 이 상장을 드립니다.`)

  const month = runDay(30)
  add('streak30', '한 달 개근상', 'calstar', 'gold', month?.date, month ? runs.best : runs.now, 30, '일', '30일 내내 걷기',
    month ? `위 사람은 ${md(from(month, 30))}부터 ${md(month.date)}까지 30일을 하루도 빠짐없이 걸었으므로, 그 한결같음을 칭찬하며 이 상장을 드립니다.` : '')
  add('t500', '오십만 걸음상', 'gem', 'gold', crossed(app, (d) => d.steps, 5e5), steps, 5e5, '걸음', `모두 ${num(steps)}걸음`,
    '위 사람은 모두 50만 걸음이라는 먼 길을 걸어왔으므로, 그 튼튼한 마음을 칭찬하며 이 상장을 드립니다.')

  const byDate = new Map(days.map((d) => [d.date, d]))
  for (const a of list) a.pet = byDate.get(a.at)?.pet ?? null
  const got = list.filter((a) => a.at)
  const dated = [...got].sort((a, b) => a.at.localeCompare(b.at))
  dated.forEach((a, i) => (a.no = i + 1))
  const wait = list.filter((a) => !a.at).sort((a, b) => b.now / b.goal - a.now / a.goal)
  return { list, got, wait, latest: dated.at(-1) ?? null }
}

/** 남은 양: "12,300걸음", "3일" */
export const leftText = (a) => `${num(Math.max(0, a.goal - a.now))}${a.unit}`
/** 지금 / 목표: "87,700 / 100,000걸음" */
export const progressText = (a) => `${a.unit === 'km' ? a.now : num(a.now)} / ${num(a.goal)}${a.unit}`
/** 막대 길이(%) */
export const progressPct = (a) => Math.min(100, Math.max(0, (a.now / a.goal) * 100))

/** 아직 못 받은 상장의 지금 값을 펫의 말로 */
function soFar(a) {
  if (a.id.startsWith('streak')) return a.now ? `지금 ${a.now}일째 이어서 걷는 중이야!` : '오늘부터 다시 이어 볼까?'
  if (a.id === 'man') return a.now ? `제일 많이 걸은 하루가 ${num(a.now)}걸음이거든.` : '같이 도전하자!'
  return `지금까지 ${a.unit === 'km' ? a.now : num(a.now)}${a.unit} 모았어!`
}

const squeeze = (s) => String(s).replace(/\s+/g, '')
/** 질문 속 상장 이름 찾기("한달개근상", "한 달 개근" 모두). 없으면 null */
export function awardAsked(q, awards) {
  const t = squeeze(q)
  return awards?.list.find((a) => t.includes(squeeze(a.name).replace(/상$/, ''))) ?? null
}

/** 묻기: 상장 질문의 답 { answer, expression, date(근거로 쓸 날짜) }. 상장 이야기가 아니면 null */
export function awardAnswer(q, awards) {
  if (!awards || !/상장|개근|(?:^|\s)상(?:은|을|이)?\s*(?:몇|뭐|무슨)|[가-힣]상(?:은|을|까지|\s|\?|$)/.test(q)) return null
  const named = awardAsked(q, awards) ?? (/개근/.test(q) ? (awards.wait.find((a) => a.id.startsWith('streak')) ?? awards.list.find((a) => a.id === 'streak30')) : null)
  if (!named && !/상장|(?:^|\s)상(?:은|을|이)?\s*(?:몇|뭐|무슨)/.test(q)) return null
  if (named?.at) return { answer: `${neun(named.name)} 벌써 있어! ${md(named.at)}에 받았지.`, expression: 'happy', date: named.at }
  if (named) return { answer: `${named.name}까지 ${leftText(named)} 남았어. ${soFar(named)}`, expression: 'neutral', date: null }
  if (/남았|곧|다음/.test(q)) {
    const next = awards.wait[0]
    if (!next) return { answer: '받을 수 있는 상장은 벌써 다 모았어!', expression: 'happy', date: awards.latest?.at ?? null }
    return { answer: `다음은 ${next.name}! ${leftText(next)} 남았어.`, expression: 'neutral', date: null }
  }
  if (!awards.got.length) return { answer: `아직 받은 상장은 없어.${awards.wait[0] ? ` ${awards.wait[0].name}까지 ${leftText(awards.wait[0])} 남았어!` : ''}`, expression: 'neutral', date: null }
  return { answer: `${awards.got.length}장 받았어! 제일 최근에 받은 건 ${awards.latest.name}이야.`, expression: 'happy', date: awards.latest.at }
}
