// 내 펫에게 묻기(프로토타입): 질문을 브라우저 안의 일기(lib/diary.js)에서만 찾아 일기 주인공 펫의 말투로 답한다.
// 근거로 쓴 날짜를 함께 돌려주고, 일기에서 찾지 못하면 지어내지 않고 "모르겠어"라고 한다.
// 답하는 쪽은 일기 주인공(hero, 없으면 모찌)이다. 이 파일은 아무것도 보내지 않는다(AI로 보낼 것은 lib/askNotes.js가 가려서 만든다).
// 파일 없이 볼 때(구글 기록이 없는 날)는 km나 여행 대신 앱 걸음으로 답한다. 닉네임 · 통계 답은 lib/statAsk.js가 먼저 고른다.
// 질문에 달·연도가 있으면 그 범위 안에서만 찾고, 근거 쪽지도 그 범위의 날만 보여 준다.
// 답에는 topic(무엇을 답했는지: 주제 · 순위 · 날짜 · 펫 · 달)을 붙인다. 이어지는 말("다음은?" · "그날은?")은 lib/askTalk.js가 이걸 보고 푼다.
// 못 알아들은 질문은 unclear, 일기에 정말 없는 것은 DUNNO로 나눠 말한다.
import { findMonth, findMonthDay, findYear, monthsAsked } from './dateText.js'
import { awardAnswer } from './awards.js'
import { MOCHI_HERO, amountText, countable, iya, kstToday, petTotals, placeKey, rang, stepsBeyond, tripCity, tripLabel, wa, yearReview } from './diary.js'
import { hourName } from './hours.js'
import { citiesInText, nearestStay, stayedAt } from './places.js'

const num = (n) => Math.round(n).toLocaleString('ko-KR')
const md = (iso) => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`
const ev = (d, note) => ({ date: d.date, label: md(d.date), note })
const sum = (list, f) => list.reduce((n, x) => n + f(x), 0)
const km1 = (m) => Math.round(m / 100) / 10
const yearsOf = (list) => [...new Set(list.map((d) => d.date.slice(0, 4)))]
/** 이만큼 못 걸었으면 "제일 많이 걸었어! 신났어"라고 하지 않는다 */
const SHORT_KM = 2
const LIST_MAX = 6 // 한 번에 보여 주는 근거 쪽지 수

/** 예시 질문("우리 일기에서"). 달·날짜는 올린 일기에 실제로 있는 것으로 고른다(여러 해에 걸친 일기면 연도까지 붙인다). */
export function suggestionsFor({ days, review, awards = null } = {}) {
  const out = ['제일 많이 걸은 날은?']
  const many = (review?.years?.length ?? 0) > 1
  if (review?.trips?.length) out.push('여행 간 날 알려 줘', '어디 어디 갔었어?')
  if (review?.topMonth) {
    const [y, m] = review.topMonth.month.split('-')
    out.push(`${many ? `${y}년 ` : ''}${Number(m)}월엔 얼마나 걸었어?`)
  }
  // 물어보면 간 날이 나오는 곳만(이름을 붙인 도시가 20km 넘게 떨어진 곳은 뺀다)
  const been = (review?.tripPlaces ?? []).filter((name) => placeAsked(name, days ?? [])?.hits.length)
  for (const name of been.slice(0, 2)) out.push(`${name}에 간 날은?`)
  const mates = review?.pets ?? []
  if (mates.length) out.push('누구랑 제일 많이 걸었어?')
  if (mates.length > 1) out.push(`${rang(mates[1].name)} 며칠 걸었어?`)
  if (awards?.got.length) out.push('상장 몇 장 받았어?')
  if (awards?.wait.length) out.push(`${awards.wait[0].name}까지 얼마나 남았어?`)
  out.push('주말이랑 평일 중 언제 더 걸어?', '다 합치면 얼마나 걸었어?', '제일 적게 걸은 날은?')
  if (days?.some((d) => d.mood === 'happy')) out.push('기분 좋았던 날은?')
  const last = days?.at(-1)
  if (last) out.push(`${many ? `${last.date.slice(0, 4)}년 ` : ''}${md(last.date)}엔 뭐 했어?`, '마지막으로 걸은 날은?', '언제부터 걸었어?')
  if (mates.length) out.push('우리 언제 처음 만났어?', '내 펫 누구누구 있어?')
  return out
}

/** 일기에 나오는 외국 이름(한국 제외) */
function countriesOf(days) {
  return [...new Set(days.map((d) => d.place?.country).filter((c) => c && c !== '한국'))]
}

/**
 * 질문 속 장소 → { name, city?, hits(그날들), names: Map(날짜 → 그날 머문 곳의 이름), nearest? } | null
 * 표의 곳은 머문 곳의 이름이 그 이름이거나 그 도시에 속한 날(places.js stayedAt), 나라 이름은 그 나라에 있었던 날,
 * 파일에 적힌 이름·AI가 붙인 이름은 그 이름이 있는 날을 찾는다.
 * 간 날이 하루도 없으면 nearest: 30km 안에 머문 날 중 가장 가까운 날 { day, name(그곳 이름을 모르면 null) }(없으면 null).
 */
export function placeAsked(q, days) {
  let missed = null
  for (const city of citiesInText(q)) {
    const names = new Map()
    for (const d of days) {
      const name = stayedAt(d, city.name)
      if (name) names.set(d.date, name)
    }
    if (names.size) return { name: city.name, city, hits: days.filter((d) => names.has(d.date)), names }
    // "다른 나라", "파리 잡기"처럼 흔한 낱말과 같은 이름은 간 날이 있을 때만 장소로 본다
    if (!city.ambiguous) missed ??= city
  }
  if (missed) {
    let nearest = null
    for (const d of days) {
      const near = nearestStay(d, missed)
      if (near && (!nearest || near.km < nearest.km)) nearest = { day: d, name: near.name, km: near.km }
    }
    return { name: missed.name, city: missed, hits: [], names: new Map(), nearest }
  }
  const country = countriesOf(days).find((c) => q.includes(c))
  if (country) return { name: country, hits: days.filter((d) => d.place?.country === country), names: new Map() }
  const named = days.find((d) => (d.place?.fromFile || d.place?.fromAi) && d.place.name.length >= 2 && q.includes(d.place.name))
  if (named?.place.fromAi) return { name: named.place.name, hits: days.filter((d) => d.place?.name === named.place.name), names: new Map() }
  if (named) return { name: named.place.name, hits: days.filter((d) => d.visits?.some((v) => v.name === named.place.name)), names: new Map() }
  return null
}

/** 근거 쪽지의 장소 이름: 물어본 도시에 속한 곳이면 "서울 잠실"처럼 실제로 머문 곳까지 밝힌다 */
function placeNote(d, asked) {
  const at = asked.names.get(d.date)
  const name = !at || at.startsWith(asked.name) ? (at ?? asked.name) : `${asked.name} ${at}`
  return `${name} · ${d.walkKm}km`
}

// 평범한 낱말과 같은 펫 이름: 뒤에 조사가 붙었을 때만 펫으로 본다("하루에 얼마나 걸어?"의 하루는 펫이 아니다)
export const COMMON_NAME = ['하루', '오늘', '내일', '모두', '우리', '산책', '가을', '여름', '겨울', '보통', '최고', '걸음', '기록', '일기', '주말', '아침', '저녁', '처음']
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** 질문에 이 펫 이름이 있는지 */
export function namesPet(q, name) {
  if (!name || !q.includes(name)) return false
  if (name.length > 1 && !COMMON_NAME.includes(name)) return true
  const after = wa(name).endsWith('과') ? '이랑|하고|과|은|이가|아|이도|이는|이야' : '이?랑|하고|와|는|가|야|도'
  return new RegExp(`${escapeRe(name)}(?:${after})`).test(q)
}
/** 질문 속 펫 { id, name } | null: 가진 펫과 일기에 나온 펫에서 찾는다 */
export function petInText(q, days, pets = null) {
  const known = new Map()
  for (const p of pets?.list ?? []) if (p.owned && p.name) known.set(p.id, p.name)
  for (const d of days ?? []) if (d.pet && !d.pet.assumed) known.set(d.pet.id, d.pet.name)
  const hits = [...known].filter(([, name]) => namesPet(q, name)).sort((a, b) => b[1].length - a[1].length)
  return hits.length ? { id: hits[0][0], name: hits[0][1] } : null
}

const TRIP_Q = /여행|멀리|비행기|놀러/
// "집에서 제일 먼 곳은?" · "가장 멀리 간 날은?"("제일 멀리 걸은 날"은 걸은 거리를 묻는 말이라 뺀다)
const FAR_Q = /(?:제일|가장|젤|최고로)\s*(?:먼\s|멀리(?!\s*걸))/

const PLACE_Q = /어디|가\s*본\s*곳|들른\s*곳|다녀온/
const STEPS_Q = /몇\s*걸음|걸음\s*수|몇\s*보(?![다고])/
const KM_Q = /몇\s*(?:km|㎞|키로|킬로)|킬로미터|거리/i
const MOST_Q = /가장|제일|최고|젤/
const CLOSE_Q = /친한|친해|단짝/
const MY_PETS_Q = /몇\s*마리|누구누구|(?:내|우리|나의)\s*펫(?:은|들|들은)?\s*(?:누구|이름|알려|있|뭐|목록|보여|$|\?)|펫\s*(?:이름|목록)|(?:어떤|무슨)\s*펫(?:이|들이)?\s*있/
// 지금 이야기하는 펫(일기 주인공)과의 기록: "너랑 얼마나 걸었어?" · "우리 언제 처음 만났어?"
const YOU_Q = /(?:^|\s|나랑)너(?:랑|하고|와)|우리[^?]*(?:처음|첫)|처음\s*(?:만|봤|본)/
const FIRST_Q = /언제\s*부터|언제\s*시작|(?:처음|첫)\s*(?:으로\s*)?(?:걸|걷|산책|기록|일기|날)/
const RECENT_Q = /마지막|(?:최근|요즘|요새)(?:에|엔|에는)?\s*(?:뭐|뭘|무엇|걸은\s*날|산책|일기|기록은|기록이)|제일\s*최근|가장\s*최근/
// 앱에도 타임라인에도 남지 않는 것. 비슷한 낱말로 엉뚱한 답을 하지 않게 먼저 모른다고 한다
export const NO_RECORD =
  /몸무게|체중|살\s*(?:이|을)?\s*(?:빠|쪘|뺐)|날씨|기온|비가?\s*(?:왔|와|올)|칼로리|심박|맥박|혈압|수면|잠을?\s*잤|내\s*키|키가\s*몇|먹었|마셨|몇\s*살|나이가|생일|집이?\s*어디|주소|전화번호/

// 이름이 아닌 말("주말이랑", "산책하고"). 한 글자는 그 말만 있을 때, 긴 말은 띄어 쓰지 않아 앞에 다른 말이 붙어도 거른다
const NOT_NAME_1 = /^(?:나|저|너|널|날|얘|걔|쟤|다|둘|셋|그|이|뭐|또|더|주|달|전)$/
const NOT_NAME_2 =
  /(?:누구|우리|모두|다들|혼자|같이|함께|언제|오늘|어제|그저께|내일|주말|평일|요일|지난주|이번주|저번주|지난달|이번달|저번달|작년|올해|\d+[월일년]|또래|남들|평균|통계|새벽|아침|점심|저녁|오전|오후|펫|펫들|산책|운동|걷기|상장|처음|제일|가장|진짜|정말)$/
const NAME_AND = /(?:^|\s)([^\s?!.,]{1,14}?)(?:이랑|랑|하고|와|과)(?:은|는|도)?(?=\s*(?:며칠|얼마나|언제|몇|같이|제일|가장|처음|걸|걷|산책|놀|만났))/
const NAME_MET = /(?:^|\s)([^\s?!.,]{1,14}?)(?:이랑|랑|이|은|는|을|를)?\s*(?:언제\s*)?처음\s*(?:만|봤|본)/
/** "디노랑 며칠 걸었어?"처럼 우리 일기에 없는 이름을 물었는지(내 펫 이름은 petInText가 먼저 찾는다) */
export function strangerIn(q) {
  const name = (NAME_AND.exec(q) ?? NAME_MET.exec(q))?.[1]
  return Boolean(name && !NOT_NAME_1.test(name) && !NOT_NAME_2.test(name))
}
export const STRANGER = { answer: '그 이름은 우리 일기에 없어. 나는 같이 걸은 펫만 적어 두거든.', expression: 'neutral', evidence: [], local: true }

/** 통계보다 일기에서 먼저 찾을 질문인지(장소 · 펫 이름 · 상장 · 날짜는 lib/statAsk.js asksDiary가 따로 본다) */
export const diaryWords = (q) =>
  TRIP_Q.test(q) || PLACE_Q.test(q) || KM_Q.test(q) || CLOSE_Q.test(q) || MY_PETS_Q.test(q) || YOU_Q.test(q) || FIRST_Q.test(q) || RECENT_Q.test(q) || /누구랑|(?:어떤|무슨)\s*펫/.test(q)

/**
 * AI에 장소 쪽지로 보낼 날(선택 동의를 켠 경우만): 질문에 나온 장소(나라 포함)에 있었던 날 전부, 여행을 물으면 여행한 날 전부.
 * 해당하는 날이 없으면 null(규칙 답의 근거를 쓴다).
 */
export function daysAsked(question, days) {
  const q = String(question ?? '')
  const list = days ?? []
  const asked = placeAsked(q, list)
  if (asked?.hits.length) return asked.hits
  if (TRIP_Q.test(q) && !FAR_Q.test(q)) {
    const trips = list.filter((d) => d.trip)
    if (trips.length) return trips
  }
  return null
}

export const DUNNO = '음… 그건 내 일기에 없어서 모르겠어. 없는 걸 지어내진 않을게!'

export function dunno(extra) {
  return { answer: extra ? `${extra} ${DUNNO}` : DUNNO, expression: 'sad', evidence: [] }
}

/** 못 알아들었을 때(기록에 없는 것과 다르다). 화면이 비슷한 질문 버튼을 같이 보여 준다 */
export const UNCLEAR = '그건 잘 못 알아들었어. 이런 건 알려 줄 수 있어!'
const unclear = () => ({ answer: UNCLEAR, expression: 'neutral', evidence: [], unclear: true })

/** 구글 기록이 없어서 장소 · 여행을 모를 때 */
const NO_MAP = { answer: '어디를 다녔는지는 앱 기록에 없어서 몰라. 구글 지도 파일을 같이 열면 알려 줄 수 있어!', expression: 'neutral', evidence: [], empty: true }
// 파일은 열었는데 물어본 때의 지도 기록이 없을 때
const NO_MAP_THEN = { ...NO_MAP, answer: '그때는 구글 지도 기록이 없어서 어디를 다녔는지 몰라.' }
const noMap = (review) => (review.googleDays ? NO_MAP_THEN : NO_MAP)
const noKm = (review) => (review.googleDays ? '그때는 구글 지도 기록이 없어서 거리는 몰라.' : '거리는 구글 지도 파일을 같이 열면 알려 줄 수 있어.')

/** 앱 기록만 있는 날의 답: 걸음 · 많이 걸은 때 · 같이 걸은 펫 */
function appDayAnswer(d) {
  const mate = d.pet && !d.pet.assumed ? ` ${rang(d.pet.name)} 같이 걸었지.` : ''
  const peak = d.peakHour != null ? ` ${hourName(d.peakHour)}에 제일 많이 걸었고,` : ''
  const spike = d.spike ? ' 너무 많이 찍힌 날이라 합계에서는 빼 뒀어.' : ''
  return `${md(d.date)}(${d.weekday})에는 ${num(d.steps)}걸음 걸었어.${mate ? peak + mate : peak.replace(/걸었고,$/, '걸었어.')}${spike}`
}

/** 비행기를 탄 날의 답: 간 날 · 돌아온 날 · 다녀온 날. 방향을 모르면 비행기를 탔다고만 한다 */
function flyAnswer(d, where) {
  if (d.flyDir === 'out') return `비행기를 타고 ${d.flyCity}에 갔었어!`
  if (d.flyDir === 'back') return `${d.flyCity}에서 비행기를 타고 돌아왔어!`
  if (d.flyDir === 'round') return `비행기를 타고 ${d.flyCity}에 다녀왔어!`
  return where ? `비행기를 탔고, ${where}에 있었어!` : '비행기를 탔어!'
}

/** 구글 지도 기록이 있는 날의 답: 어디에 갔는지 · 걸은 거리 · 들른 곳 · 앱 걸음 */
function mapDayAnswer(d, stepsFirst = false) {
  const parts = []
  const where = d.place?.name && (d.trip || d.place.fromFile) ? d.place.name : null
  // "몇 걸음"을 물었으면 걸음을 먼저 말하고 지도 이야기는 뒤에 붙인다
  if (stepsFirst && d.steps > 0) {
    const map = [d.walkKm > 0 && `걷기 ${d.walkKm}km`, d.places > 0 && `들른 곳 ${d.places}곳`].filter(Boolean).join(', ')
    return `${md(d.date)}(${d.weekday})에는 ${num(d.steps)}걸음 걸었어!${map ? ` 지도에는 ${map}이 남아 있어.` : ''}`
  }
  if (d.flying) parts.push(flyAnswer(d, where))
  else if (d.trip) parts.push(where ? `${where}에 갔었어!` : '평소와 다른 먼 곳에 갔었어!')
  else if (where) parts.push(`${where}에 들렀어.`)
  const stops = d.places > 0 ? `${d.places === 1 ? '한 ' : d.places}곳에 들렀어.` : ''
  // "…에는 타임라인에는" · "…에는 걷기는"처럼 겹치지 않게, 갔던 곳 없이 바로 시작하면 "12월 12일(토)은 타임라인에 …"
  const plain = !parts.length && (stepsBeyond(d) || d.walkKm <= 0)
  if (stepsBeyond(d)) {
    parts.push(`타임라인에${plain ? '' : '는'} ${d.walkKm >= 0.5 ? `걷기가 ${d.walkKm}km만` : '걷기가 거의 안'} 남았지만, 앱에는 ${num(d.steps)}걸음이 남았어.`)
    if (stops) parts.push(stops)
  } else if (d.walkKm > 0) parts.push(stops ? `${d.walkKm}km 걸었고, ${stops}` : `${d.walkKm}km 걸었어.`)
  else parts.push(stops ? `걷기${plain ? '가' : '는'} 거의 없었고 ${stops}` : `걷기 기록${plain ? '이' : '은'} 거의 없었어.`)
  if (Number.isFinite(d.steps) && !stepsBeyond(d)) parts.push(`앱 걸음은 ${num(d.steps)}걸음이야.`)
  return `${md(d.date)}(${d.weekday})${plain ? '은' : '에는'} ${parts.join(' ')}`
}

/** 지도에서 가장 길게 걸은 이동을 시작한 시각(0~23, 한국 시간). 없으면 null */
function mapWalkHour(d) {
  const walks = (d.moves ?? []).filter((m) => m.mode === 'walking' && m.end > m.start)
  if (!walks.length) return null
  const long = walks.reduce((a, m) => (m.end - m.start > a.end - a.start ? m : a))
  return new Date(long.start + 9 * 3600000).getUTCHours()
}

/** 하루에 대한 질문: 누구랑 · 몇 시에 · 어디 · 몇 km · 몇 걸음을 물었으면 그것만, 아니면 그날 일기 */
function dayAnswer(d, q, { days, review, pets, hero }) {
  const at = `${md(d.date)}(${d.weekday})에는`
  const topic = { kind: 'day', date: d.date }
  const only = (answer, note = '그날 일기') => ({ answer, expression: d.mood, evidence: [ev(d, note)], topic, local: true })
  const asked = /걸었|걸어|걸은|산책|같이/.test(q) && !/뭐|뭘/.test(q) ? petInText(q, days, pets) : null
  if (asked || /누구|(?:어떤|무슨)\s*펫/.test(q)) {
    if (!d.pet || d.pet.assumed) return only(`${at} 누구랑 걸었는지 기록이 없어.`)
    const mate = d.pet.id === hero.id ? '나랑' : rang(d.pet.name)
    return only(`${asked ? (asked.id === d.pet.id ? '응, ' : '아니, ') : ''}${at} ${mate} 걸었어!`, d.pet.name)
  }
  if (/몇\s*시|언제|시간대/.test(q)) {
    if (d.peakHour != null) return only(`${at} ${hourName(d.peakHour)}에 제일 많이 걸었어.`)
    const h = mapWalkHour(d)
    return only(h == null ? `${at} 몇 시에 걸었는지 기록이 없어.` : `${at} ${hourName(h)}쯤 제일 길게 걸었어. 지도에 그렇게 남아 있어.`)
  }
  if (d.google === false) {
    if (KM_Q.test(q)) return { answer: `${noKm(review)} 걸음으로는 ${num(d.steps)}걸음이야.`, expression: d.mood, evidence: [ev(d, '그날 일기')], topic }
    if (PLACE_Q.test(q) || TRIP_Q.test(q)) return { ...noMap(review), evidence: [ev(d, '그날 일기')], topic }
    // full: 걸음 · 시각 · 펫을 이미 다 말한 답(같은 것을 이어서 묻게 하지 않는다)
    return { answer: appDayAnswer(d), expression: d.mood, evidence: [ev(d, '그날 일기')], topic: { ...topic, full: true } }
  }
  const noSteps = STEPS_Q.test(q) && !Number.isFinite(d.steps) ? ' 앱 걸음은 이날 기록이 없어.' : ''
  return { answer: mapDayAnswer(d, STEPS_Q.test(q)) + noSteps, expression: d.mood, evidence: [ev(d, '그날 일기')], topic }
}

const inScope = (days, { year = null, mm = null, months = null } = {}) =>
  days.filter((d) => (!year || d.date.startsWith(year)) && (!mm || d.date.slice(5, 7) === mm) && (!months || months.includes(d.date.slice(0, 7))))
const NTH = ['', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열']
const nth = (i) => (NTH[i] ? `${NTH[i]} 번째` : `${i + 1}번째`)
const DONE = (scope) => ({ answer: '그게 다야. 더는 없어!', expression: 'neutral', evidence: [], empty: true, local: true, topic: scope })

/** 순위의 날들(펫이면 펫들): 지금 연 일기로 다시 센다 */
function rankList(days, { what, by, scope }) {
  const list = inScope(days, scope)
  if (what === 'pet') return petTotals(list)
  if (by === 'steps') return list.filter(countable).sort((a, b) => (what === 'most' ? b.steps - a.steps : a.steps - b.steps) || a.date.localeCompare(b.date))
  const map = list.filter((d) => d.google !== false && (what !== 'most' || d.walkMeters > 0))
  return map.sort((a, b) => (what === 'most' ? b.walkMeters - a.walkMeters : a.walkMeters - b.walkMeters) || a.date.localeCompare(b.date))
}

/** "그다음은?": 앞에서 답한 순위의 바로 다음. at을 주면 그 자리("두 번째로 많이 걸은 날") */
export function nextInRank(topic, { days, hero = MOCHI_HERO }, at = null) {
  const { rank } = topic
  const list = rankList(days, rank)
  const before = list.findIndex((x) => (rank.what === 'pet' ? x.id : x.date) === rank.last)
  const i = at ?? (before >= 0 ? before : rank.at) + 1
  const x = list[i]
  if (!x) return DONE(topic)
  const go = { ...topic, rank: { ...rank, at: i, last: rank.what === 'pet' ? x.id : x.date } }
  if (rank.what === 'pet') {
    const mine = inScope(days, rank.scope).filter((d) => d.pet?.id === x.id && !d.pet.assumed)
    const who = x.id === hero.id ? '나' : x.name
    return { answer: `${nth(i)}는 ${iya(who)}. ${x.days}일 같이 걸었어.${x.steps ? ` 모두 ${num(x.steps)}걸음!` : ''}`, expression: 'happy', evidence: mine.slice(-3).map((d) => ev(d, x.name)), topic: { ...go, date: null }, local: true }
  }
  const amount = rank.by === 'steps' ? `${num(x.steps)}걸음` : `${x.walkKm}km`
  return {
    answer: `${nth(i)}${rank.what === 'most' ? '는' : '로 적은 날은'} ${md(x.date)}(${x.weekday})이야. ${amount} 걸었어.`,
    expression: rank.what === 'most' ? 'happy' : 'sleepy',
    evidence: [ev(x, amount)],
    topic: { ...go, date: x.date },
    local: true,
  }
}

/** "또 있어?": 여행 · 장소처럼 여러 날을 보여 준 답에서 아직 안 보여 준 날들 */
export function moreDays(topic, { days }) {
  const have = new Map(days.map((d) => [d.date, d]))
  const left = topic.more.dates.slice(topic.more.shown).map((date) => have.get(date)).filter(Boolean)
  if (!left.length) return DONE(topic)
  const list = left.slice(0, LIST_MAX)
  return {
    answer: `응, ${left.length}일 더 있어! ${list.map((d) => md(d.date)).join(', ')}${left.length > list.length ? ' …' : ''}.`,
    expression: 'happy',
    evidence: list.map((d) => ev(d, d.trip ? tripLabel(d) : amountText(d))),
    topic: { ...topic, date: null, more: { ...topic.more, shown: topic.more.shown + LIST_MAX } },
    local: true,
  }
}
const moreOf = (list, shown = LIST_MAX) => ({ dates: list.map((d) => d.date), shown })

/** 여러 해에 같은 달·날이 있으면 어느 해인지 되묻는다 */
function askYear(years, what, q) {
  const list = years.map((y) => `${y}년`).join(', ')
  return {
    answer: `${what}은 ${list}에 다 있어. 몇 년 ${what}을 말하는 거야? "${years.at(-1)}년 ${what}"처럼 물어봐 줘!`,
    expression: 'neutral',
    evidence: [],
    askYear: true,
    topic: { kind: 'askYear', q },
  }
}

/**
 * 질문 → { answer, expression, evidence: [{ date, label, note }], topic?, unclear?(못 알아들음), empty?(답할 기록이 없음), local?(근거 날짜가 없어도 되는 답) }
 * days: buildDiary 결과, review: yearReview 결과, hero: 답하는 일기 주인공 { id, name }(없으면 모찌)
 * awards: buildAwards 결과, pets: petIndex 결과(둘 다 없어도 된다)
 */
export function askPet(question, { days, review, hero = MOCHI_HERO, awards = null, pets = null, today = kstToday() }) {
  const q = String(question ?? '').trim()
  if (!q) return { answer: '궁금한 걸 물어봐! 내 일기에서 찾아볼게.', expression: 'neutral', evidence: [] }
  if (!days?.length || !review) return dunno('아직 일기가 비어 있어서')

  if (/^(안녕|하이|hi|hello)/i.test(q)) {
    return { answer: `안녕! 나는 ${iya(hero.name)}. ${review.days}일치 일기를 갖고 있어. 뭐든 물어봐!`, expression: 'happy', evidence: [], hello: true }
  }
  if (NO_RECORD.test(q)) return dunno()

  // 0) 범위: 연도 · 특정 날짜 · 달
  const date = findMonthDay(q)
  const months = date ? [] : monthsAsked(q, days, today)
  const many = months.length > 1 ? months : null // 달을 두 개 이상 말했으면 그 달들을 모은 범위로 답한다
  const year = date?.year ?? (many ? null : findYear(q))
  let scope = days
  if (year) {
    scope = days.filter((d) => d.date.startsWith(year))
    if (!scope.length) return dunno(`${year}년 일기는 없어.`)
  }

  // 1) 특정 날짜
  if (date) {
    const what = `${Number(date.mmdd.slice(0, 2))}월 ${Number(date.mmdd.slice(3))}일`
    const hits = scope.filter((d) => d.date.slice(5) === date.mmdd)
    if (!hits.length) return dunno(`${year ? `${year}년 ` : ''}${what}은 일기에 없어.`)
    if (hits.length > 1) return askYear(yearsOf(hits), what, q)
    return dayAnswer(hits[0], q, { days, review, pets, hero })
  }

  const mm = many ? null : findMonth(q)
  if (mm) {
    const inMonth = scope.filter((d) => d.date.slice(5, 7) === mm)
    if (!inMonth.length) return dunno(`${year ? `${year}년 ` : ''}${Number(mm)}월 일기는 없어.`)
    const ys = yearsOf(inMonth)
    if (!year && ys.length > 1) return askYear(ys, `${Number(mm)}월`, q)
    scope = inMonth
  }
  const monthName = (ym) => `${many.some((x) => x.slice(0, 4) !== many[0].slice(0, 4)) ? `${ym.slice(0, 4)}년 ` : ''}${Number(ym.slice(5))}월`
  if (many) {
    scope = inScope(days, { months: many })
    if (!scope.length) return dunno(`${many.map(monthName).join(', ')} 일기는 없어.`)
  }
  // 범위가 좁혀졌으면 돌아보기 값도 그 범위로 다시 센다(근거 쪽지가 범위 밖 날을 보여 주지 않게)
  const rv = scope === days ? review : yearReview(scope, { by: review.by })
  const bySteps = rv.by === 'steps' // 앱 기록이 더 많으면 걸음으로, 구글 기록이 더 많으면 km로 견준다
  const amount = (d) => amountText(d, rv.by)
  const span = many ? (many.length > 3 ? `${monthName(many[0])}부터 ${monthName(many.at(-1))}까지` : many.map(monthName).join(', ')) : mm ? `${Number(mm)}월` : year ? `${year}년` : ''
  const inSpan = span ? `${span}에는 ` : ''
  const where = many ? { months: many } : { year, mm } // 이어지는 말에서 같은 범위로 다시 물을 수 있게
  const topicOf = (kind, ask, more = {}) => ({ kind, ask, scope: where, date: null, ...more })
  const spanAt = span ? `${span}에 ` : '' // 뒤에 '은 · 는'이 또 나올 때("8월에 멀리 간 곳은 …")
  // 앞에서 달을 말했으면 날만 말한다("8월에는 29일(토)에"). 요일을 붙여 두어야 AI로 보낼 때 날짜로 알아보고 가린다
  const dayIn = (d) => (mm ? `${Number(d.date.slice(8, 10))}일` : md(d.date)) + `(${d.weekday})`

  // 2) 상장 · 펫 이름
  const award = awardAnswer(q, awards)
  if (award) {
    const d = award.date ? days.find((x) => x.date === award.date) : null
    return { answer: award.answer, expression: award.expression, evidence: d ? [ev(d, '상장 받은 날')] : [], topic: { kind: 'award', date: d?.date ?? null } }
  }
  if (MY_PETS_Q.test(q)) return myPets(pets, rv)
  const pet = petInText(q, days, pets) ?? (YOU_Q.test(q) ? { id: hero.id, name: hero.name } : null)
  if (pet && !(YOU_Q.test(q) && strangerIn(q) && !petInText(q, days, pets))) return petAnswer(pet, { q, scope, rv, review, inSpan, hero, where })

  // 3) 장소 이름: 표의 곳(머문 곳 기준) · 나라 · 파일에 적힌 장소 이름
  const asked = placeAsked(q, scope)
  if (asked && !rv.googleDays) return noMap(review)
  if (asked) {
    const at = `${spanAt}${asked.name}에`
    if (!asked.hits.length) {
      const near = asked.nearest
      if (!near) return dunno(`${at} 간 날은 일기에 없어.`)
      return {
        answer: `${at} 간 날은 일기에 없어. 제일 가까이 간 건 ${md(near.day.date)}${near.name ? ` ${iya(near.name)}` : '이야'}!`,
        expression: 'neutral',
        evidence: [ev(near.day, `${near.name ? `${near.name} · ` : ''}${near.day.walkKm}km`)],
      }
    }
    const hits = asked.hits
    const meters = sum(hits, (d) => d.walkMeters)
    const first = hits[0]
    // 거리는 그날들 하루 전체의 걷기다(그 도시에서만 걸은 거리로 읽히지 않게 "그 3일 동안 모두")
    const many = hits.length > 1 ? `${hits.length}일 있었어. 처음은 ${md(first.date)}이었고, 그 ${hits.length}일 동안` : `${md(first.date)}(${first.weekday})에 갔었어. 그날 하루`
    const feel = hits.every((d) => d.trip) && km1(meters) >= SHORT_KM ? ' 냄새가 달라서 신났지.' : ''
    return {
      answer: `${at}는 ${many} 모두 ${km1(meters)}km 걸었어!${feel}`,
      expression: first.trip ? 'surprised' : 'happy',
      evidence: hits.slice(0, LIST_MAX).map((d) => ev(d, placeNote(d, asked))),
      topic: { kind: 'place', date: first.date, more: moreOf(hits) },
    }
  }
  if (strangerIn(q)) return STRANGER
  if (!rv.googleDays && (FAR_Q.test(q) || TRIP_Q.test(q) || PLACE_Q.test(q))) return noMap(review)
  // 집에서 가장 먼 곳. 집에서의 거리 숫자는 말하지 않는다
  if (FAR_Q.test(q)) {
    const d = rv.farthest
    if (!d) return dunno(`${spanAt}멀리 간 날은 일기에 없어.`)
    const name = tripCity(d)
    return {
      answer: name ? `${spanAt}제일 멀리 간 곳은 ${iya(name)}! ${dayIn(d)}에 갔었어.` : `${spanAt}제일 멀리 간 건 ${dayIn(d)}이야!`,
      expression: 'surprised',
      evidence: [ev(d, `${name ?? '먼 곳'} · ${d.walkKm}km`)],
      topic: topicOf('far', '제일 멀리 간 곳은?', { date: d.date }),
    }
  }
  if (PLACE_Q.test(q)) {
    const list = rv.tripPlaces ?? []
    if (!list.length) return dunno(`${spanAt}집 근처 말고 멀리 간 곳은 일기에 없어.`)
    const firsts = list.map((name) => scope.find((d) => d.trip && placeKey(d) === name)).filter(Boolean)
    return {
      answer: `${spanAt}멀리 간 곳은 ${list.length > 5 ? `${list.slice(0, 5).join(', ')} 말고도 ${list.length - 5}곳 더 있어` : iya(list.join(', '))}!`,
      expression: 'surprised',
      evidence: firsts.slice(0, LIST_MAX).map((d) => ev(d, tripLabel(d))),
      topic: topicOf('places', '어디 어디 갔었어?', { more: moreOf(firsts) }),
    }
  }

  // 4) 여행
  if (TRIP_Q.test(q)) {
    const trips = rv.trips
    if (!trips.length) return dunno(`${spanAt}여행처럼 멀리 간 날은 일기에 없어.`)
    const fly = trips.filter((d) => d.flying).length
    return {
      answer: `${spanAt}멀리 간 날은 ${trips.length}일이야${fly ? `. 그중 ${fly}일은 비행기를 탔어` : ''}! 냄새가 달라서 신났었지.`,
      expression: 'surprised',
      evidence: trips.slice(0, LIST_MAX).map((d) => ev(d, tripLabel(d))),
      topic: topicOf('trips', '여행 간 날은?', { date: trips.length === 1 ? trips[0].date : null, more: moreOf(trips) }),
    }
  }

  // 거리: 걸음을 km로 바꾸지 않는다. 지도 기록이 있는 날만 더한다
  if (KM_Q.test(q) && !MOST_Q.test(q)) {
    const topic = topicOf('km', '몇 km 걸었어?')
    if (!rv.googleDays) return { answer: `${noKm(review)}${rv.stepDays ? ` ${span ? `${inSpan}걸음으로 ` : '걸음으로는 '}${rv.stepDays}일 동안 ${num(rv.totalSteps)}걸음 걸었어!` : ''}`, expression: 'neutral', evidence: rv.bestSteps ? [ev(rv.bestSteps, `최고 ${num(rv.bestSteps.steps)}걸음`)] : [], topic }
    const each = /평균|하루에/.test(q) ? ` 하루 평균은 ${rv.avgKm}km!` : ''
    return {
      answer: `${inSpan}지도에 남은 길이 모두 ${rv.totalKm}km야. 구글 지도 기록이 있는 ${rv.googleDays}일을 더한 거야.${each}`,
      expression: rv.totalKm >= 20 ? 'happy' : 'calm',
      evidence: rv.topDays.slice(0, 3).map((d) => ev(d, `${d.walkKm}km`)),
      topic,
    }
  }

  // 같이 걸은 펫: 같이 걸은 날이 많은 순
  if (CLOSE_Q.test(q) || /누구|어떤\s*펫|무슨\s*펫|같이\s*걸은\s*(펫|친구)/.test(q)) {
    const [top, ...rest] = rv.pets
    if (!top) return dunno(`${inSpan}같이 걸은 펫 기록이 일기에 없어서`)
    const mine = scope.filter((d) => d.pet?.id === top.id && !d.pet.assumed)
    const who = top.id === hero.id ? '나랑' : rang(top.name) // 답하는 주인공이 자기 자신을 말할 때
    const next = rest.slice(0, 2).map((p) => `${p.name} ${p.days}일`).join(', ')
    const total = top.steps ? ` 모두 ${num(top.steps)}걸음이야.` : ''
    return {
      answer: `${inSpan}${who} 제일 많이 걸었어! ${top.days}일이나 같이 걸었지.${total}${next ? ` 그다음은 ${next}이야.` : ''}`,
      expression: 'happy',
      evidence: [...mine].sort((a, b) => (bySteps ? b.steps - a.steps : b.walkMeters - a.walkMeters)).slice(0, 3).map((d) => ev(d, top.name)),
      topic: topicOf('pets', '누구랑 제일 많이 걸었어?', { rank: { what: 'pet', scope: where, at: 0, last: top.id } }),
    }
  }

  // 처음 · 마지막 기록
  if (FIRST_Q.test(q)) {
    const d = scope.find((x) => x.steps > 0 || x.walkMeters > 0) ?? scope[0]
    return { answer: `${inSpan}${md(d.date)}(${d.weekday})부터야! 그날부터 ${rv.days}일치 일기가 쌓였어.`, expression: 'happy', evidence: [ev(d, '첫 기록')], topic: { kind: 'day', date: d.date } }
  }
  if (RECENT_Q.test(q) && !/얼마나|평균|늘|줄/.test(q)) {
    const d = scope.findLast((x) => x.steps > 0 || x.walkMeters > 0) ?? scope.at(-1)
    const told = d.google === false ? appDayAnswer(d) : mapDayAnswer(d)
    return { answer: `${inSpan}마지막으로 걸은 날은 ${md(d.date)}(${d.weekday})이야. ${told.replace(/^\d+월 \d+일\(.\)(?:에는|은)/, '그날은')}`, expression: d.mood, evidence: [ev(d, '마지막 기록')], topic: { kind: 'day', date: d.date, full: d.google === false } }
  }

  const most = MOST_Q.test(q)
  const rankTopic = (what, by, d, ask) => topicOf(what, ask, { date: d.date, rank: { what, by, scope: where, at: 0, last: d.date } })
  // 5) 가장 적게
  if (most && /적게|조금|덜|안\s*걸/.test(q)) {
    if (bySteps) {
      const low = [...scope].filter(countable).sort((a, b) => a.steps - b.steps || a.date.localeCompare(b.date)).slice(0, 3)
      return { answer: `${inSpan}${dayIn(low[0])}이 제일 적었어. ${num(low[0].steps)}걸음이야. 그런 날도 있는 거지!`, expression: 'sleepy', evidence: low.map((d) => ev(d, amount(d))), topic: rankTopic('least', 'steps', low[0], '제일 적게 걸은 날은?') }
    }
    const low = scope.filter((d) => d.google !== false).sort((a, b) => a.walkMeters - b.walkMeters || a.date.localeCompare(b.date)).slice(0, 3)
    return {
      answer: `${inSpan}${dayIn(low[0])}${span ? '에' : '엔'} 거의 안 걸었어(${low[0].walkKm}km). 그날은 좀 심심했어…`,
      expression: 'sleepy',
      evidence: low.map((d) => ev(d, `${d.walkKm}km`)),
      topic: rankTopic('least', 'km', low[0], '제일 적게 걸은 날은?'),
    }
  }
  // 6) 가장 많이
  if (most && /많|멀리|길게|오래|걸었|최고\s*(?:기록|걸음)/.test(q)) {
    if (bySteps || /걸음/.test(q)) {
      const b = rv.bestSteps
      if (!b) return dunno(`${inSpan}앱 걸음 기록이 있는 날이 없어서`)
      const topic = rankTopic('most', 'steps', b, bySteps ? '제일 많이 걸은 날은?' : '걸음이 제일 많은 날은?')
      if (!bySteps) return { topic, answer: `${inSpan}앱 걸음으로${span ? '' : '는'} ${dayIn(b)}이 최고야! ${num(b.steps)}걸음이나 걸었어.`, expression: 'happy', evidence: [ev(b, `${num(b.steps)}걸음`)] }
      return { topic, answer: `${inSpan}${dayIn(b)}이 최고야! 그날 ${num(b.steps)}걸음이나 걸었어.`, expression: 'happy', evidence: rv.topSteps.slice(0, 3).map((d) => ev(d, `${num(d.steps)}걸음`)) }
    }
    const b = rv.bestDay
    if (!b || b.walkMeters <= 0) return dunno(`${inSpan}걸은 기록이 있는 날이 없어서`)
    const short = b.walkKm < SHORT_KM
    return {
      answer: short
        ? `${inSpan}${dayIn(b)}에 ${b.walkKm}km 걸은 게 제일 길었어. 조금이지만 같이 걸어서 좋았어.`
        : `${inSpan}${dayIn(b)}에 ${b.walkKm}km로 제일 많이 걸었어! 그날 정말 신났어.`,
      expression: short ? 'calm' : 'happy',
      evidence: rv.topDays.slice(0, 3).map((d) => ev(d, `${d.walkKm}km`)),
      topic: rankTopic('most', 'km', b, '제일 많이 걸은 날은?'),
    }
  }

  const stepsFirst = STEPS_Q.test(q)
  const totalTopic = topicOf('total', stepsFirst ? '몇 걸음 걸었어?' : '얼마나 걸었어?')
  // 7) 달
  if (many) {
    const each = many.map((ym) => {
      const n = sum(scope.filter((d) => countable(d) && d.date.startsWith(ym)), (d) => d.steps)
      return n ? `${monthName(ym)} ${num(n)}걸음` : `${monthName(ym)} 기록 없음`
    })
    const map = rv.googleDays ? `지도에 남은 길은 ${rv.totalKm}km야.` : ''
    if (!rv.stepDays) return { topic: totalTopic, answer: `${span} 앱 걸음은 기록이 없어.${map ? ` ${map}` : ''}`, expression: 'neutral', evidence: rv.topDays.slice(0, 3).map((d) => ev(d, amount(d))) }
    return {
      topic: totalTopic,
      answer: `${span}${span.endsWith('까지') ? '' : '을'} 합치면 ${rv.stepDays}일 동안 ${num(rv.totalSteps)}걸음이야!${many.length <= 3 ? ` ${each.join(', ')}.` : ''}${map ? ` ${map}` : ''}`,
      expression: rv.totalSteps >= 1e5 ? 'happy' : 'calm',
      evidence: rv.topSteps.slice(0, 3).map((d) => ev(d, `${num(d.steps)}걸음`)),
    }
  }
  if (mm) {
    const at = `${year ? `${year}년 ` : ''}${Number(mm)}월엔`
    const steps = rv.stepDays ? `${rv.stepDays}일 동안 ${num(rv.totalSteps)}걸음` : ''
    const topic = totalTopic
    if (!rv.googleDays) return { topic, answer: steps ? `${at} ${steps} 걸었어!` : `${at} ${rv.days}일 기록이 있어.`, expression: rv.totalSteps >= 1e5 ? 'happy' : 'calm', evidence: rv.topSteps.slice(0, 3).map((d) => ev(d, amount(d))) }
    if (stepsFirst && steps) return { topic, answer: `${at} ${steps} 걸었어! 지도에 남은 길은 ${rv.totalKm}km야.`, expression: rv.totalSteps >= 1e5 ? 'happy' : 'calm', evidence: rv.topSteps.slice(0, 3).map((d) => ev(d, `${num(d.steps)}걸음`)) }
    const top = (bySteps ? rv.topSteps : [...scope].filter((d) => d.google !== false).sort((a, b) => b.walkMeters - a.walkMeters)).slice(0, 3)
    return {
      answer: `${at} ${scope.length}일 기록이 있고, 모두 ${rv.totalKm}km 걸었어.${steps ? ` 앱 걸음은 ${steps}이야.` : ''}`,
      expression: rv.totalKm >= 20 ? 'happy' : 'calm',
      evidence: top.map((d) => ev(d, amount(d))),
      topic,
    }
  }

  // 8) 주말 · 평일
  if (/주말|평일/.test(q)) {
    const known = scope.filter(bySteps ? countable : (d) => d.google !== false)
    const we = known.filter((d) => d.weekend)
    const wk = known.filter((d) => !d.weekend)
    if (!we.length || !wk.length) return dunno('주말과 평일을 비교할 만큼 기록이 없어서')
    const size = (d) => (bySteps ? d.steps : d.walkMeters)
    const mean = (list) => (bySteps ? Math.round(sum(list, size) / list.length) : km1(sum(list, size) / list.length))
    const [a, b] = [mean(we), mean(wk)]
    const show = (n) => (bySteps ? `${num(n)}걸음` : `${n}km`)
    const more = a === b ? '비슷하게' : a > b ? '주말에 더' : '평일에 더'
    const top = [...(a >= b ? we : wk)].sort((x, y) => size(y) - size(x)).slice(0, 3)
    return {
      answer: `${inSpan}${more} 걸었어. 하루 평균 주말 ${show(a)}, 평일 ${iya(show(b))}.`,
      expression: 'calm',
      evidence: top.map((d) => ev(d, `${d.weekend ? '주말' : '평일'} ${amount(d)}`)),
      topic: topicOf('weekend', '주말이랑 평일 중 언제 더 걸어?'),
    }
  }

  // 9) 기분
  if (/기분|행복|좋았|신났/.test(q)) {
    const happy = scope.filter((d) => d.mood === 'happy')
    if (!happy.length) return dunno(`${spanAt}엄청 신났던 날은 일기에 없어.`)
    return {
      answer: `${spanAt}꼬리가 멈추지 않았던 날은 ${happy.length}일이야! 많이 걸은 날엔 늘 신나.`,
      expression: 'happy',
      evidence: happy.slice(-4).map((d) => ev(d, amount(d))),
      topic: topicOf('happy', '기분 좋았던 날은?', { more: moreOf([...happy].reverse(), 4) }),
    }
  }

  // 10) 며칠 · 몇 번
  if (/며칠|몇\s*번|몇\s*일|얼마나\s*자주/.test(q)) {
    return {
      answer: `${span ? `${span} ` : ''}일기는 ${rv.days}일치고, 그중 걸은 날은 ${rv.walkDays}일이야. 가장 길게 이어서 기록한 건 ${rv.streak}일!`,
      expression: 'calm',
      evidence: (bySteps ? rv.topSteps : rv.topDays).slice(0, 2).map((d) => ev(d, amount(d))),
      topic: topicOf('count', '며칠 걸었어?'),
    }
  }

  // 11) 합계
  if (/전부|합치|합계|모두|총|전체|올해/.test(q) || (/얼마나|몇\s*걸음|걸음\s*수|몇\s*보/.test(q) && /걸|걷|산책|돼|되|얼마나\s*$|얼마나\?/.test(q))) {
    const topic = totalTopic
    const steps = rv.stepDays ? `${rv.stepDays}일 동안 ${num(rv.totalSteps)}걸음` : ''
    if (!rv.googleDays) return { topic, answer: steps ? `${inSpan}${steps}이나 걸었어!` : `${inSpan}${rv.days}일 기록이 있어.`, expression: rv.totalSteps >= 1e5 ? 'happy' : 'calm', evidence: rv.bestSteps ? [ev(rv.bestSteps, `최고 ${num(rv.bestSteps.steps)}걸음`)] : [] }
    if (stepsFirst && steps) return { topic, answer: `${inSpan}${steps}이나 걸었어! 지도에 남은 길은 ${rv.googleDays}일 동안 ${rv.totalKm}km야.`, expression: rv.totalSteps >= 1e5 ? 'happy' : 'calm', evidence: rv.bestSteps ? [ev(rv.bestSteps, `최고 ${num(rv.bestSteps.steps)}걸음`)] : [] }
    return {
      answer: `${inSpan}${rv.googleDays}일 동안 모두 ${rv.totalKm}km 걸었어!${steps ? ` 앱 걸음은 ${steps}이야.` : ''}`,
      expression: rv.totalKm >= 50 ? 'happy' : 'calm',
      evidence: bySteps ? [ev(rv.bestSteps, `최고 ${num(rv.bestSteps.steps)}걸음`)] : rv.bestDay?.walkMeters > 0 ? [ev(rv.bestDay, `최고 ${rv.bestDay.walkKm}km`)] : [],
      topic,
    }
  }

  // 표에 없는 곳("○○에 간 날은?")은 못 알아들은 것이 아니라 일기에 없는 것이다
  if (/(?:간|갔던|가\s*본)\s*(?:날|적)|에\s*(?:갔|간\s)/.test(q)) return rv.googleDays ? dunno('그곳에 간 날은 일기에 없어.') : noMap(review)
  return unclear()
}

/** "내 펫 누구누구 있어?" · "펫 몇 마리야?": 앱에서 데려온 펫. 펫 정보를 못 받았으면 일기에 나온 펫 */
function myPets(pets, rv) {
  const mine = (pets?.list ?? []).filter((p) => p.owned && p.name).map((p) => p.name)
  const seen = rv.pets.map((p) => p.name)
  const topic = { kind: 'mypets', date: null }
  if (mine.length) return { answer: `지금 ${mine.length}마리랑 지내! ${iya(mine.join(', '))}.${seen.length ? ` 그중 ${seen.length}마리랑 걸었어.` : ''}`, expression: 'happy', evidence: [], topic, local: true }
  if (seen.length) return { answer: `일기에 나온 펫은 ${seen.length}마리야. ${iya(seen.join(', '))}.`, expression: 'happy', evidence: [], topic, local: true }
  return { answer: '펫 정보를 아직 못 받았어. 조금 이따가 다시 물어봐 줘!', expression: 'neutral', evidence: [], topic, local: true, empty: true }
}

/** 펫과의 기록을 묻는 질문: 같이 걸은 날과 걸음, "처음"을 물으면 처음 같이 걸은 날, "제일 많이 걸은 날"이면 그날, 거리를 물으면 km */
function petAnswer(pet, { q, scope, rv, review, inSpan, hero, where }) {
  const me = pet.id === hero.id
  const who = me ? '나랑은' : `${rang(pet.name)}은`
  const mine = scope.filter((d) => d.pet?.id === pet.id && !d.pet.assumed)
  const topicOf = (ask, more = {}) => ({ kind: 'pet', pet, ask, scope: where, date: null, ...more })
  if (!mine.length) return { answer: `${inSpan}${who} 같이 걸은 날이 아직 일기에 없어.`, expression: 'neutral', evidence: [], empty: true, topic: topicOf('며칠 걸었어?') }
  if (/처음|첫|언제\s*만/.test(q)) {
    const d = mine[0]
    return { answer: `${inSpan}${who} ${md(d.date)}(${d.weekday})에 처음 같이 걸었어!`, expression: 'happy', evidence: [ev(d, '처음 같이 걸은 날')], topic: topicOf('언제 처음 만났어?', { date: d.date }) }
  }
  const t = rv.pets.find((p) => p.id === pet.id)
  const top = [...mine].sort((a, b) => (countable(b) ? b.steps : 0) - (countable(a) ? a.steps : 0) || b.walkMeters - a.walkMeters)
  if (MOST_Q.test(q) && /날/.test(q)) return { answer: `${inSpan}${who} ${md(top[0].date)}(${top[0].weekday})에 제일 많이 걸었어. ${amountText(top[0], t.steps ? 'steps' : 'km')}!`, expression: 'happy', evidence: [ev(top[0], amountText(top[0], t.steps ? 'steps' : 'km'))], topic: topicOf('제일 많이 걸은 날은?', { date: top[0].date }) }
  if (KM_Q.test(q)) {
    const map = mine.filter((d) => d.google !== false)
    const answer = map.length ? `${inSpan}${who} 지도에 남은 길로 ${km1(sum(map, (d) => d.walkMeters))}km 걸었어. 구글 지도 기록이 있는 ${map.length}일을 더한 거야.` : `${noKm(review)} 걸음으로는 ${who} ${num(t.steps)}걸음이야!`
    return { answer, expression: 'happy', evidence: top.slice(0, 3).map((d) => ev(d, amountText(d, map.length ? 'km' : 'steps'))), topic: topicOf('몇 km 걸었어?') }
  }
  return {
    answer: `${inSpan}${who} ${t.days}일 같이 걸었어.${t.steps ? ` 모두 ${num(t.steps)}걸음이야!` : ''}`,
    expression: 'happy',
    evidence: top.slice(0, 3).map((d) => ev(d, amountText(d, t.steps ? 'steps' : 'km'))),
    topic: topicOf('며칠 걸었어?'),
  }
}
