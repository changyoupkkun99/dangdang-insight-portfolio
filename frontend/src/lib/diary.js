// 산책 일기 계산: 타임라인 하루(lib/timeline.js) + 앱 걸음(서버의 내 기록) → 일기 한 장.
// 파일 없이 볼 때는 앱 기록이 있는 날만으로, 파일이 있으면 앱 기록이 있는 날 + 파일에 있는 날로 만든다(같은 날은 한 장).
// 걸음 · 시간대 · 펫은 앱에서, 길 · 들른 곳 · 여행은 구글에서 온다. 거리를 걸음으로 바꾸거나 둘을 더하지 않는다.
// 위치는 이 파일 밖(서버·저장소)으로 나가지 않는다. 집 추정·여행 판단도 브라우저 메모리에서만 하고 버린다.
import { hourName, isHours, peakHour, sumHours } from './hours.js'
import { MOCHI_PORTRAIT } from './mochi.js'
import { cityLabel, dayPlace, parentOf, stayPlace, withAiName } from './places.js'
import { tintAt } from './routeArt.js'
import { clipStay, clipToDay, haversineMeters } from './timeline.js'
import { VISIT_LABEL, visitKind } from './visitIcons.js'

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']
export const weekdayOf = (iso) => WEEKDAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()]
const isWeekend = (iso) => [0, 6].includes(new Date(`${iso}T00:00:00Z`).getUTCDay())

/** 걸음 수 → 서버와 같은 하루 단계 이름(pipeline/flink/sql/insight_job.sql의 activity_level과 같은 기준) */
export function stepLevel(steps) {
  if (!Number.isFinite(steps)) return null
  if (steps <= 0) return '쉬는 날'
  if (steps < 5000) return '적게 걸은 날'
  if (steps < 7500) return '가벼운 날'
  if (steps < 10000) return '보통'
  if (steps < 12500) return '활발'
  return '아주 활발'
}

const km1 = (m) => Math.round((m || 0) / 100) / 10

/** 마지막 글자의 받침 번호(0이면 없음, 8이면 ㄹ) */
const batchimOf = (name) => {
  const code = (String(name ?? '').trim().at(-1) ?? '').charCodeAt(0) - 0xac00
  return code >= 0 && code < 11172 ? code % 28 : 0
}
const hasBatchim = (name) => batchimOf(name) !== 0
/** 이름 뒤 '랑/이랑': 받침이 있으면 '이랑'(콩 → 콩이랑), 없으면 '랑'(모찌 → 모찌랑). */
export function rang(name) {
  return `${name}${hasBatchim(name) ? '이랑' : '랑'}`
}
/** 이름 뒤 '와/과': 받침이 있으면 '과'(콩 → 콩과), 없으면 '와'(모찌 → 모찌와). */
export function wa(name) {
  return `${name}${hasBatchim(name) ? '과' : '와'}`
}
/** 이름 뒤 '가/이가'(편지 서명): 받침이 있으면 '이가'(콩 → 콩이가), 없으면 '가'(요피 → 요피가). */
export function ga(name) {
  return `${name}${hasBatchim(name) ? '이가' : '가'}`
}
/** 부르는 말 '야/아': 받침이 있으면 '아'(콩 → 콩아), 없으면 '야'(요피 → 요피야). */
export function ya(name) {
  return `${name}${hasBatchim(name) ? '아' : '야'}`
}
/** 이름 뒤 '는/은': 받침이 있으면 '은'(콩 → 콩은), 없으면 '는'(요피 → 요피는). */
export function neun(name) {
  return `${name}${hasBatchim(name) ? '은' : '는'}`
}
/** 이름 뒤 '야/이야'(나는 ○○야): 받침이 있으면 '이야'(콩 → 콩이야), 없으면 '야'(요피 → 요피야). */
export function iya(name) {
  return `${name}${hasBatchim(name) ? '이야' : '야'}`
}

/** 이름 뒤 '을/를': 받침이 있으면 '을'(콩 → 콩을), 없으면 '를'(요피 → 요피를). */
export function eul(name) {
  return `${name}${hasBatchim(name) ? '을' : '를'}`
}
/** 이름 뒤 '구나/이구나'(네가 ○○구나): 받침이 있으면 '이구나'(콩 → 콩이구나). */
export function guna(name) {
  return `${name}${hasBatchim(name) ? '이구나' : '구나'}`
}

/** 이름 뒤 '다/이다': 오사카다 · 서울이다 */
export function ida(name) {
  return `${name}${hasBatchim(name) ? '이다' : '다'}`
}
/** 이름 뒤 '로/으로': 교토로 · 서울로(ㄹ 받침) · 양평으로 */
export function ro(name) {
  return `${name}${hasBatchim(name) && batchimOf(name) !== 8 ? '으로' : '로'}`
}

export const MODE_LABEL = { walking: '걷기', running: '달리기', cycling: '자전거', vehicle: '차', transit: '버스·기차', flying: '비행기', other: '이동', still: '머묾' }
// 이동 수단 색: 걷기는 '나'의 색인 검정, 나머지는 색각 이상에서도 서로 구분되는 다섯 색(글자나 범례와 함께 쓴다)
export const MODE_COLOR = { walking: '#202020', running: '#eb6834', cycling: '#eda100', transit: '#2a78d6', vehicle: '#4a3aa7', flying: '#1baf7a', other: '#b9bdc7' }

// ---- 집 추정과 여행 ------------------------------------------------------------------

/** 약 1km 칸 이름(위도·경도 소수 둘째 자리) */
export const homeCellOf = (p) => `${Math.round(p.lat * 100)},${Math.round(p.lon * 100)}`

/**
 * 가장 오래 머문 1km 칸의 가운데를 집으로 본다. 여행 판단 · 집 이름 가리기에만 쓴다(브라우저 밖으로 나가지 않는다).
 * → { lat, lon, cell } | null. 머문 곳이 없거나, 가장 오래 머문 칸이 전체 머문 시간의 10%도 안 되면 집을 찾지 못한 것으로 본다.
 */
export function guessHome(days) {
  const cells = new Map()
  let total = 0
  for (const d of days) {
    for (const v of d.visits ?? []) {
      const key = homeCellOf(v)
      const c = cells.get(key) ?? { ms: 0, lat: 0, lon: 0, n: 0, key }
      const stay = Math.max(0, v.end - v.start)
      c.ms += stay
      total += stay
      c.lat += v.lat
      c.lon += v.lon
      c.n += 1
      cells.set(key, c)
    }
  }
  let best = null
  for (const c of cells.values()) if (!best || c.ms > best.ms) best = c
  if (!best || (total > 0 && best.ms < total * 0.1)) return null
  return { lat: best.lat / best.n, lon: best.lon / best.n, cell: best.key }
}

const HOME_NAME_M = 600

/** 집으로 추정한 칸 안(또는 600m 안)의 방문인지: 파일에 집·회사 표시가 없어도 이름을 화면에 쓰지 않는다 */
export function inHome(v, home) {
  if (!home || !Number.isFinite(v?.lat) || !Number.isFinite(v?.lon)) return false
  if ((home.cell ?? homeCellOf(home)) === homeCellOf(v)) return true
  return haversineMeters(home, v) <= HOME_NAME_M
}

/** 추정한 집 안의 방문은 이름을 지우고 집으로 표시한다(이미 집·회사로 표시된 곳은 그대로) */
function hideHomeNames(visits, home) {
  if (!home) return visits
  return visits.map((v) => (inHome(v, home) ? { ...v, name: null, place: v.place ?? 'home' } : v))
}

function dayCenter(d) {
  const pts = d.track?.length ? d.track : d.visits ?? []
  if (!pts.length) return null
  let lat = 0
  let lon = 0
  for (const p of pts) {
    lat += p.lat
    lon += p.lon
  }
  return { lat: lat / pts.length, lon: lon / pts.length }
}

export const TRIP_KM = 80

// ---- 기분(표정)과 펫의 말 --------------------------------------------------------------

/** 하루 기록 → 그날의 표정(기분). lib/mochi.js의 표정 이름을 돌려준다. */
export function moodOf({ trip, walkKm, steps }) {
  const s = Number.isFinite(steps) ? steps : null
  if (trip) return 'surprised'
  if (walkKm >= 5 || (s != null && s >= 12000)) return 'happy'
  if (walkKm >= 2 || (s != null && s >= 7000)) return 'calm'
  if (walkKm < 0.3 && (s == null || s < 3000)) return 'sad'
  if (s != null && s < 5000) return 'sleepy'
  return 'neutral'
}

const num = (n) => Math.round(n).toLocaleString('ko-KR')

const isInside = (v) => v.place === 'home' || v.place === 'work'
/** 들른 곳: 집 · 회사를 뺀 방문. 숫자 칸 · 펫 말 · 일기 글 · 묻기가 모두 이것으로 센다 */
const outings = (visits) => (visits ?? []).filter((v) => !isInside(v))

/** "3시간 24분" · "41분"(소수로 쓰지 않는다) */
export const stayText = (min) => (min >= 60 ? `${Math.floor(min / 60)}시간${min % 60 ? ` ${min % 60}분` : ''}` : `${min}분`)

/** 여행지 이름: AI가 붙인 이름 → 도시("오사카" · "오사카 근처") → 나라. 파일의 가게 이름과 집에서의 거리는 쓰지 않는다. */
export function tripCity(d) {
  if (!d?.place) return null
  return d.place.fromAi ? d.place.name : cityLabel(d.place)
}

/** 걸음 한 번을 0.7m로 보고 타임라인 거리와 견준다 */
const STEP_M = 0.7
/** 앱 걸음이 타임라인보다 훨씬 많은 날인지: 걸음 × 0.7m가 3km 이상이고 타임라인 거리의 2배 이상(휴대폰 위치가 덜 남은 날) */
export function stepsBeyond(d) {
  if (!Number.isFinite(d?.steps)) return false
  const m = d.steps * STEP_M
  return m >= 3000 && m >= (d.walkMeters ?? 0) * 2
}

/** 앱 기록만 있는 날의 펫 말. 거리 · 장소 이야기는 하지 않는다(모르는 것이지 없는 것이 아니다) */
function appLines(d) {
  const say = (list) => pickBy(list, d, 'pet-first')
  const n = `${num(d.steps)}걸음`
  const first = d.spike
    ? '걸음이 엄청 많이 찍힌 날이야. 그래서 합계에서는 살짝 빼 뒀어.'
    : say(
        {
          happy: [`오늘 ${n}이나 걸었어! 꼬리가 멈추질 않아.`, `${n}! 발바닥이 뜨끈뜨끈해. 최고야!`, `우리 오늘 ${n} 걸은 거 알아? 또 가자!`, `${n}을 걷고도 더 걷고 싶어. 신난다!`],
          calm: [`${n}, 딱 좋은 산책이었어.`, `${n}을 알맞게 걸었어. 기분이 보들보들해.`, `오늘은 ${n}! 내일도 이만큼 걷자.`, `느긋하게 ${n}. 난 이런 날이 좋더라.`],
          neutral: [`${n} 걸었어. 오늘도 같이 걸어서 좋았어.`, `오늘은 ${n}! 산책은 역시 매일이 좋아.`, `${n} 걸었네. 내일은 조금 더 가 볼까?`, `같이 ${n} 걸었어. 코도 발도 만족!`],
          sleepy: [`${n}만 걸었는데도 졸려… 하암.`, `${n} 걷고 벌써 하품이 나와.`, `오늘은 ${n}. 가볍게 걷고 푹 쉴래.`, `${n} 걸었어. 이불이 날 부르네…`],
          sad: [`오늘은 ${n}. 조금 아쉬웠어, 내일은 더 나가자.`, `${n}만 걸었네. 발이 근질근질해!`, `오늘은 ${n}, 쉬엄쉬엄 지낸 날이었어.`, `${n} 걸었어. 다음엔 좀 더 놀자, 응?`],
        }[d.mood] ?? [`${n} 걸었어.`],
      )
  const lines = [first]
  if (d.peakHour != null) lines.push(`${hourName(d.peakHour)}에 제일 많이 걸었어.`)
  if (d.run > 1) lines.push(`${d.run}일째 이어서 걷는 중이었어!`)
  if (!d.spike) lines.push(`앱에서는 '${d.level}'이래.`)
  if (lines.length < 2) lines.push('다음 산책도 같이 가는 거지?')
  return lines
}

/** 펫의 첫마디. 날의 성격 · 기분마다 4개 넘게 두고 날짜로 고른다. 기록에 있는 숫자와 도시 이름만 쓴다. */
function firstWord(d) {
  const say = (list) => pickBy(list, d, 'pet-first')
  const km = d.walkKm
  if (d.flying) {
    const C = d.flyCity
    if (d.flyDir === 'out') return say([`비행기 타고 ${C}에 왔어! 냄새부터 완전 달라.`, `${ida(C)}! 비행기에서 내리니까 공기부터 달라.`, `구름 위를 지나서 ${C}까지 왔어! 코가 바빠.`, `${C}까지 날아왔어! 꼬리가 멈추질 않아.`])
    if (d.flyDir === 'back') return say(['비행기 타고 돌아왔어! 집이 가까워졌다.', `안녕, ${C}! 비행기 타고 집 쪽으로 돌아왔어.`, '돌아오는 비행기였어. 집 냄새가 벌써 그리웠거든!', `${C}에서 비행기 타고 돌아왔어. 집에 가면 푹 잘래.`])
    if (d.flyDir === 'round') return say([`비행기 타고 ${C}에 다녀왔어! 하루가 길었다.`, `${C}까지 비행기로 갔다가 돌아왔어! 대단하지?`, `오늘은 ${C}까지 날아갔다 왔어!`, `${C} 구경하고 비행기로 돌아왔어. 다리가 조금 떨려.`])
    return say(['비행기를 탄 날이야! 구름이 발밑에 있었어.', '오늘은 비행기를 탔어. 엄청 높이 올라갔지!', '비행기를 탔어! 아직도 붕 뜬 기분이야.', '오늘 탄 비행기, 엄청 컸어!'])
  }
  if (d.trip) {
    const X = tripCity(d)
    return X
      ? say([`${ida(X)}! 냄새부터 완전 달라.`, `여기가 ${iya(X)}? 평소 다니던 곳이랑 완전 달라.`, `${X}까지 왔어! 코가 바빠서 쉴 틈이 없네.`, `${X} 냄새 맡았어? 꼬리가 저절로 흔들려.`, `오늘은 ${X} 나들이! 두리번두리번, 볼 게 많아.`])
      : say(['여기 어디야?! 평소 다니던 곳이랑 완전 달라.', '멀리 나왔어! 냄새부터 완전 달라.', '낯선 곳이야. 코가 바빠!', '집에서 꽤 멀리 왔네! 두리번두리번.'])
  }
  if (stepsBeyond(d)) {
    const n = `${num(d.steps)}걸음`
    const left = km >= 0.5 ? `타임라인엔 ${km}km뿐인데` : '타임라인엔 걷기가 거의 없는데'
    return say([`${left} 앱에는 ${n}이 남았어! 우리 꽤 걸었나 봐.`, `${left}, 앱에는 ${n}이나 있어. 길은 어디로 숨었지?`, `${left} 앱에는 ${n}! 발은 다 기억하고 있지.`, `앱에는 ${n}이 남았어. ${left}… 신기하네!`])
  }
  if (d.mood === 'happy') return say([`오늘 ${km}km나 걸었어! 꼬리가 멈추질 않아.`, `${km}km! 발바닥이 뜨끈뜨끈해. 최고야!`, `우리 오늘 ${km}km 걸은 거 알아? 또 가자!`, `${km}km를 걷고도 더 걷고 싶어. 신난다!`, `킁킁, 맡을 냄새가 많아서 ${km}km나 걸었지!`])
  if (d.mood === 'calm') return say([`${km}km를 천천히 걸었어. 딱 좋은 하루였어.`, `${km}km, 알맞게 걸었어. 기분이 보들보들해.`, `오늘은 ${km}km 산책! 이 정도면 딱이야.`, `${km}km 걷고 나니 마음이 편안해.`, `느긋하게 ${km}km. 난 이런 날이 좋더라.`])
  if (d.mood === 'sad') return say(['오늘은 거의 못 걸었어… 내일은 같이 나가자.', '산책이 거의 없었네. 조금 심심했어.', '발이 근질근질해. 다음엔 꼭 나가자!', '오늘은 쉬는 날이었나 봐. 내일은 걷자, 응?', '문 앞에서 기다렸는데… 다음엔 꼭 같이 걷자.'])
  if (d.mood === 'sleepy') {
    return km > 0
      ? say([`${km}km만 걸었는데도 졸려… 하암.`, `${km}km 걷고 벌써 하품이 나와.`, `오늘은 ${km}km. 가볍게 걷고 푹 쉴래.`, `${km}km 걸었어. 이불이 날 부르네…`])
      : say(['오늘은 조금만 움직였어. 하암, 졸려.', '뒹굴뒹굴한 날이었어. 하암.', '오늘은 느릿느릿. 졸음이 솔솔 와.', '꾸벅꾸벅… 쉬엄쉬엄 지냈어.'])
  }
  if (km > 0) return say([`${km}km 걸었어. 오늘도 같이 걸어서 좋았어.`, `오늘은 ${km}km! 짧아도 산책은 산책이지.`, `${km}km 걸었네. 내일은 조금 더 가 볼까?`, `같이 ${km}km 걸었어. 코도 발도 만족!`, `${km}km, 냄새 확인 완료!`])
  return d.places >= 2 ? '오늘은 걷기보다 여기저기 다녔어.' : '오늘은 걸은 기록이 남지 않았어.'
}

/** 대화창에 띄울 펫의 말(2~4줄). 기록에 있는 숫자만 쓴다. */
export function petLines(d) {
  if (d.google === false) return appLines(d)
  const lines = [firstWord(d)]
  const km = d.walkKm
  const beyond = stepsBeyond(d)
  const app = Number.isFinite(d.steps) ? `앱에는 ${num(d.steps)}걸음이 남았어.` : ''
  if (d.trip && beyond) lines.push(`타임라인엔 ${km >= 0.5 ? `${km}km만` : '걷기가 거의 안'} 남았지만, ${app}`)
  else if (d.trip && km > 0) {
    const list = km >= 2
      ? [`낯선 길을 ${km}km나 걸었어. 다리가 조금 떨려.`, `오늘 걸은 건 모두 ${km}km야. 발이 바빴어!`, `킁킁거리면서 ${km}km나 걸었어.`, `${km}km 걷는 동안 볼 게 많았어.`]
      : [`낯선 길을 ${km}km 걸었어.`, `오늘 걸은 건 모두 ${km}km야.`, `킁킁거리면서 ${km}km 걸었어.`, `${km}km 걷는 동안에도 볼 게 많았어.`]
    lines.push(pickBy(list, d, 'pet-km'))
  }
  if (d.places > 1) {
    const min = Math.max(0, ...outings(d.visits).map((v) => Math.round(clipStay(v, d.date) / 60000)))
    lines.push(min >= 1 ? `${d.places}곳에 들렀고, 제일 오래 머문 곳에서는 ${stayText(min)} 있었어.` : `${d.places}곳에 들렀어.`)
  }
  if (beyond) lines.push(`앱에서는 '${d.level}'이래.`)
  else lines.push(app ? `${app} '${d.level}'이래.` : (STEP_LINE[d.stepState] ?? STEP_LINE.unknown))
  return lines
}

// ---- 그날 앱 걸음 칸의 상태 -----------------------------------------------------------------
// ok: 그날 기록 있음 · unknown: 불러온 기록(내 펫 응답의 걸음 · 내 기록 검색) 어디에도 그날이 없음
// empty: 이 계정에 앱 걸음 기록이 아예 없음(서버 404) · loading: 아직 불러오는 중
// error: 서버에서 못 받음 · off: 내 계정이 아니라(예시로 둘러보기 · 가짜 로그인) 붙이지 않음
// 기록이 없는 날은 0걸음도, '앱을 쓰기 전'도 아니다. 까닭을 지어내지 않고 알 수 없다고만 한다.
const STEP_LINE = {
  unknown: '이날 앱 걸음은 찾지 못해서 알 수 없어.',
  empty: '앱 기록이 없어요. 댕댕워커즈 앱에서 걸음을 올리면 여기에 붙어.',
  loading: '앱 걸음은 아직 불러오는 중이야.',
  error: '앱 걸음을 불러오지 못했어. 위쪽에 있는 "다시 불러오기"를 눌러 봐.',
  off: '내 계정으로 로그인하면 앱 걸음도 붙여 줄게.',
}
/** 걸음 칸에 쓸 짧은 말 */
export const STEP_LABEL = {
  unknown: '알 수 없음', empty: '앱 기록 없음',
  loading: '불러오는 중', error: '불러오지 못함', off: '붙이지 않음',
}

function stepStateOf(steps, appStatus) {
  if (Number.isFinite(steps)) return 'ok'
  if (appStatus === 'ok') return 'unknown'
  if (['error', 'off', 'empty'].includes(appStatus)) return appStatus
  return 'loading'
}

/** 날짜 → 고정된 수(같은 날은 늘 같은 문장 틀) */
function seedOf(text) {
  let h = 2166136261
  for (const ch of String(text)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return h >>> 0
}
const pickBy = (list, d, salt) => list[seedOf(`${d.date}|${salt}`) % list.length]

// ---- 오늘의 일기(하루 쪽 아래 손글씨 줄) ---------------------------------------------------
// 사실만 쓴다: 거리 · 시간대 · 탄 것 · 들른 곳(파일의 이름, 종류를 알 때만 종류 이름) · 실제로 같이 걸은 펫 · 앱 걸음.
// 느낌 말도 기록에서 나온 것만(많이 걸음 · 어두워진 뒤 · 비행기). 같은 날은 늘 같은 글(날짜로 틀을 고른다).

// 시간대 이름은 길 카드와 같게(routeArt.tintAt: 계절마다 해 지는 시각을 따른다)
const WHEN = { dawn: '새벽', morning: '아침', day: '낮', afternoon: '오후', evening: '노을 질 무렵', night: '밤' }
const whenOf = (ms) => WHEN[tintAt(ms).part] ?? '낮'
const DARK = ['evening', 'night']

function longestWalk(d) {
  return (d.moves ?? []).filter((m) => m.mode === 'walking' && m.meters > 0).sort((a, b) => b.meters - a.meters)[0] ?? null
}
function rideList(d) {
  return Object.entries(d.modes ?? {})
    .filter(([k, v]) => !['walking', 'running', 'still'].includes(k) && v >= 5)
    .sort((a, b) => b[1] - a[1])
}
// "차로 19분" · 종류를 모르는 이동은 맨 뒤에 "그 밖에 10분"(그것뿐이면 "10분")
const RIDE_BY = { cycling: '자전거로', vehicle: '차로', transit: '버스·기차로', flying: '비행기로' }
function rideText(rides) {
  const list = rides.slice(0, 2).sort((a, b) => Number(!RIDE_BY[a[0]]) - Number(!RIDE_BY[b[0]]))
  return list.map(([k, v], i) => `${RIDE_BY[k] ?? (i ? '그 밖에' : '')} ${stayText(Math.round(v))}`.trim()).join(', ')
}
/** 한국 시각 말: 새벽 4시 · 아침 8시 30분 · 낮 12시 · 오후 2시 · 저녁 7시 · 밤 9시 */
function clockText(ms) {
  const kst = new Date(ms + 9 * 3600000)
  const h = kst.getUTCHours()
  const m = kst.getUTCMinutes()
  const word = h < 5 ? '새벽' : h < 12 ? '아침' : h === 12 ? '낮' : h < 18 ? '오후' : h < 21 ? '저녁' : '밤'
  const h12 = h > 12 ? h - 12 : h === 0 ? 12 : h
  return `${word} ${h12}시${m ? ` ${m}분` : ''}`
}

/** 하루의 성격: fly(비행기) · trip(여행) · ride(이동이 긴 날) · long(오래 걸은 날) · night(밤 산책) · short(짧은 날) · weekend · weekday */
export function dayType(d) {
  const rideMin = Math.max(0, ...rideList(d).map(([, v]) => v))
  const walk = longestWalk(d)
  if (d.flying) return 'fly'
  if (d.trip) return 'trip'
  if (rideMin >= 90) return 'ride'
  if (d.walkKm >= 5) return 'long'
  if (walk && walk.meters >= 500 && (DARK.includes(tintAt(walk.start).part) || tintAt(walk.start).part === 'dawn')) return 'night'
  if (d.walkKm < 0.5) return 'short'
  return d.weekend ? 'weekend' : 'weekday'
}

/** 들른 곳(집 · 회사 빼고, 시간 순): { label: 파일의 이름 → 종류를 알면 종류 이름 → null, city: 그곳의 도시, min: 그날 안에 머문 분 } */
function stopsOf(d) {
  return outings(d.visits)
    .sort((a, b) => a.start - b.start)
    .map((v) => {
      const kind = visitKind(v)
      return {
        label: v.name ?? (kind !== 'pin' && kind !== 'home' && kind !== 'work' ? VISIT_LABEL[kind] : null),
        city: stayPlace(v)?.name ?? null,
        min: Math.round(clipStay(v, d.date) / 60000),
      }
    })
}
/** 앱 기록만 있는 날의 일기 2~5줄: 걸음 · 걸은 때 · 펫 · 이어 걷기 · 어제와 비교. 거리나 장소는 말하지 않는다 */
function appDiary(d, nick) {
  const pick = (list, salt) => pickBy(list, d, salt)
  const n = `${num(d.steps)}걸음`
  const pet = d.pet && !d.pet.assumed ? d.pet.name : null
  const lines = [
    nick
      ? pick([`${rang(nick)} ${n}을 걸었다.`, `${d.weekday}요일, ${rang(nick)} 모두 ${n}.`, `${rang(nick)} 걸은 ${d.weekday}요일, ${n}.`], 'open-app')
      : pick([`${n}을 걸은 ${d.weekday}요일.`, `${d.weekday}요일, 모두 ${n}을 걸었다.`, `하루 동안 ${n}.`], 'open-app'),
  ]
  if (d.peakHour != null) lines.push(pick([`${hourName(d.peakHour)}에 가장 많이 걸었다.`, `가장 바빴던 때는 ${hourName(d.peakHour)}.`], 'when'))
  if (pet && !nick) lines.push(pick([`${rang(pet)} 함께 걸었다.`, `오늘의 짝꿍은 ${pet}.`, `${wa(pet)} 나란히 걸은 날.`], 'pet'))
  if (d.run > 1) lines.push(`${d.run}일째 이어서 걸은 날이다.`)
  if (d.spike) lines.push('걸음이 8만을 넘어서 합계와 상장에는 넣지 않았다.')
  else if (d.diff) lines.push(`전날보다 ${num(Math.abs(d.diff))}걸음 ${d.diff > 0 ? '더' : '덜'} 걸었다.`)
  return lines
}

/**
 * 하루 쪽 아래에 적는 일기 2~6줄(일기체). 날의 성격마다 여는 문장 틀을 3~5개 두고 날짜로 고른다.
 * 이어서 거리 · 들른 곳 · 가장 오래 머문 곳 · 가장 길게 걸은 때 · 탄 것 · 같이 걸은 펫 · 앱 걸음 순으로 붙인다.
 * 쓸 사실이 적은 날은 짧게 끝낸다(날짜나 계절만 말하는 채움 줄은 쓰지 않는다).
 * nick(앱 닉네임)이 있고 그날의 펫을 알면 그 펫이 쓴 일기가 되어 "○○이랑 함께 걸었다"라고 한 번 부른다.
 */
export function diaryText(d, { nick = null } = {}) {
  if (d.google === false) return appDiary(d, nick)
  const pick = (list, salt) => pickBy(list, d, salt)
  const type = dayType(d)
  const km = d.walkKm
  const where = d.place?.name && (d.trip || d.place.fromFile) ? d.place.name : null
  const walk = longestWalk(d)
  const W = walk ? whenOf(walk.start) : null
  const wk = walk ? km1(walk.meters) : 0
  // 탄 것(비행기 날은 여는 문장이 이미 비행기를 말하므로 뺀다)
  const R = rideText(rideList(d).filter(([k]) => !(type === 'fly' && k === 'flying')))
  const pet = d.pet && !d.pet.assumed ? (nick ?? d.pet.name) : null // 닉네임이 있으면 펫이 쓰는 일기
  const stops = stopsOf(d)
  const lines = [] // { pri: 남길 순서(작을수록 먼저), at: 글 순서, text }
  const add = (pri, at, text) => text && lines.push({ pri, at, text })
  let saidKm = false
  let saidWhen = false

  // 앱 걸음이 타임라인보다 훨씬 많은 날은 둘 다 말한다(걸은 기록이 없다고만 하지 않는다)
  const beyond = stepsBeyond(d)
  const both = () => {
    const n = `${num(d.steps)}걸음`
    return km >= 0.5
      ? pick([`타임라인에는 ${km}km만 남았지만, 앱에는 ${n}이 남았다.`, `앱에는 ${n}이 남았는데, 타임라인에 남은 걷기는 ${km}km뿐이다.`], 'both')
      : pick([`타임라인에는 걷기가 거의 안 남았지만, 앱에는 ${n}이 남았다.`, `앱에는 ${n}이 남았는데, 타임라인에는 걷기가 거의 없다.`], 'both')
  }

  // 1) 여는 문장
  const C = d.flyCity
  const FLY = {
    out: [`비행기를 타고 ${C}에 갔다.`, `비행기로 ${C}까지 날아갔다.`, `하늘길을 지나 ${C}에 닿았다.`, `${C}까지 비행기로 간 날.`],
    back: [`${C}에서 비행기로 돌아온 날.`, `${C}에서 비행기를 타고 돌아왔다.`, `비행기를 타고 ${C}에서 돌아온 날.`],
    round: [`비행기로 ${C}에 다녀온 날.`, `비행기를 타고 ${C}에 다녀왔다.`, `하루 만에 ${C}까지 비행기로 다녀왔다.`],
  }
  const OPEN = {
    fly: FLY[d.flyDir] ?? ['비행기를 탄 날.', '하늘길을 지난 날.', '비행기에 오른 날.'],
    trip: d.moved
      ? [`${d.moved.from}에서 ${ro(d.moved.to)} 옮겨 간 날.`]
      : where
        ? [`${where}에 갔다.`, `오늘은 ${where}까지 멀리 나갔다.`, `${where}까지 나간 날.`, `${where}에서 보낸 날.`]
        : ['평소와 다른 먼 곳에 갔다.', '집에서 멀리 떨어진 곳에 간 날.', '먼 곳으로 나간 날.'],
    ride: R ? [`${R} 이동한 날.`, `이동이 긴 하루였다. ${R} 이동했다.`, `${R}, 오래 움직인 날.`] : ['이동이 긴 하루였다.', '오래 움직인 날.', '탈 것 위에서 시간이 긴 날.'],
    long: [`${km}km나 걸은 날.`, `오늘은 ${km}km를 걸었다.`, `발이 바빴던 하루, 모두 ${km}km.`, `${km}km, 많이 걸은 날.`, `다리가 뻐근할 만큼, ${km}km.`],
    night:
      W === '새벽'
        ? [`새벽에 나가 ${wk}km를 걸었다.`, `해 뜨기 전 ${wk}km 산책.`, `새벽 산책, ${wk}km.`]
        : W === '밤'
          ? [`밤에 나가 ${wk}km를 걸었다.`, `해가 진 뒤 ${wk}km를 걸었다.`, `밤 산책, ${wk}km.`, `어두운 길을 ${wk}km 걸었다.`]
          : [`${W}에 나가 ${wk}km를 걸었다.`, `${W} 산책, ${wk}km.`, `어두워질 즈음 ${wk}km를 걸었다.`],
    short: [
      '걷기는 거의 없이 지나간 하루.',
      '오늘은 조금만 움직였다.',
      '걸은 기록이 거의 없는 날.',
      km > 0 ? `${km}km만 걸었다.` : '거의 걷지 않았다.',
    ],
    weekend: [`주말, ${km}km를 걸었다.`, `${km}km 걸은 주말.`, `${d.weekday}요일 주말 산책, ${km}km.`, `주말에 나가 ${km}km.`],
    weekday: [`${d.weekday}요일, ${km}km를 걸었다.`, `${km}km 걸은 ${d.weekday}요일.`, `평일 ${d.weekday}요일, 모두 ${km}km.`, `${d.weekday}요일에도 ${km}km를 걸었다.`],
  }
  const away = ['fly', 'trip', 'ride'].includes(type)
  const swap = beyond && !away // 여는 문장 자리에 둘 다 말하는 문장을 쓴다
  const opening = swap ? both() : pick(OPEN[type], `open-${type}`)
  add(0, 0, opening)
  if (beyond && away) add(1, 1, both())
  if (beyond || (km > 0 && opening.includes(`${km}km`))) saidKm = true
  if (type === 'night' && !swap) saidWhen = true
  const saidRide = type === 'ride' && Boolean(R)

  // 2) 걸은 거리(여는 문장에 없을 때)
  if (!saidKm && km > 0 && !(type === 'night' && wk === km)) add(3, 1, pick([`하루 동안 모두 ${km}km를 걸었다.`, `하루 걸은 거리는 모두 ${km}km.`, `이날 걸은 건 모두 ${km}km.`], 'km'))

  // 3) 들른 곳(파일의 이름 · 종류를 알 때만 종류 이름, 모르면 몇 곳인지만)
  const named = [...new Set(stops.map((x) => x.label).filter(Boolean))]
  const long = [...stops].sort((a, b) => b.min - a.min)[0]
  const onlyStay = stops.length === 1 && long.min >= 30 // 한 곳에 오래 있었으면 머문 줄 하나로
  if (onlyStay) {
    // 4)에서 쓴다
  } else if (named.length >= 3) {
    add(1, 2, pick([`${named[0]}, ${named[1]} 등 ${stops.length}곳에 들렀다.`, `${named[0]}부터 ${named.at(-1)}까지 ${stops.length}곳에 들렀다.`, `들른 곳은 ${named[0]}, ${named[1]} 등 ${stops.length}곳.`], 'stops'))
  } else if (named.length === 2) {
    add(1, 2, pick([`${named[0]}, ${named[1]}에 들렀다.`, `${named[0]}에 들렀다가 ${named[1]}에도 갔다.`, `들른 곳은 ${wa(named[0])} ${named[1]}.`], 'stops'))
  } else if (named.length === 1) {
    const more = stops.length - 1
    add(1, 2, pick(more ? [`${named[0]} 말고도 ${more}곳에 더 들렀다.`, `${named[0]} 등 ${stops.length}곳에 들렀다.`, `들른 곳: ${named[0]} 외 ${more}곳.`] : [`${named[0]}에 들렀다.`, `${named[0]}에도 갔다.`, `들른 곳: ${named[0]}.`], 'stops'))
  } else if (stops.length > 1) {
    add(1, 2, pick([`${stops.length}곳에 들렀다.`, `머문 곳은 모두 ${stops.length}곳.`, `여기저기 ${stops.length}곳을 들렀다.`], 'stops'))
  } else if (stops.length === 1) {
    add(1, 2, pick(['한 곳에 들렀다.', '들른 곳이 한 곳 있었다.'], 'stops'))
  }
  // 4) 가장 오래 머문 곳(30분 넘게). 이름을 모르면 "한 곳", 여행이면 "서울의 한 곳"
  if (long && long.min >= 30) {
    const at = long.label ?? (d.trip && long.city ? `${long.city}의 한 곳` : '한 곳')
    const t = stayText(long.min)
    const longest = long.label ? `가장 오래 머문 곳은 ${long.label}, ${t}.` : `가장 오래 머문 곳에서 ${t}을 보냈다.`
    add(5, 3, pick(onlyStay ? [`${at}에서 ${t} 머물렀다.`, `${at}에서 ${t}을 보냈다.`] : [`${at}에서 ${t} 머물렀다.`, longest], 'stay'))
  }
  // 5) 가장 길게 걸은 때
  if (walk && !saidWhen && type !== 'short') {
    add(4, 4, pick([`${W}에 가장 오래 걸었다. ${wk}km.`, `가장 길게 걸은 건 ${W}, ${wk}km.`, `${W}의 ${wk}km가 오늘 가장 긴 걸음.`, `${W} 산책이 가장 길었다(${wk}km).`], 'when'))
  }
  // 6) 탄 것
  if (R && !saidRide) add(6, 5, pick([`${R} 이동했다.`, `이날은 ${R} 이동했다.`], 'ride'))
  // 7) 같이 걸은 펫(기록이 있을 때만). 거의 걷지 않은 날에 '함께 걸었다'고 하지 않는다
  if (pet && km < 0.5 && !beyond) add(2, 6, pick([`오늘의 짝꿍은 ${pet}.`, `${wa(pet)} 함께한 날.`], 'pet'))
  else if (pet) add(2, 6, pick([`${rang(pet)} 함께 걸었다.`, `오늘의 짝꿍은 ${pet}.`, `${wa(pet)} 나란히 걸은 날.`, `${neun(pet)} 오늘 같이 걸었다.`], 'pet'))
  // 8) 앱 걸음
  if (Number.isFinite(d.steps) && !beyond) add(7, 7, pick([`앱 걸음 ${num(d.steps)}.`, `앱에는 ${num(d.steps)}걸음이 남았다.`, `앱 걸음은 ${num(d.steps)}.`], 'steps'))
  // 9) 모자라면(5줄이 될 때까지): 걸은 시간 · 집을 나선 때 · 돌아온 때 · 걸음 빠르기 · 밖에 있던 때
  //    모두 기록에서 나온 사실이다. 집에 있던 시간과 자정을 넘긴 시간은 '밖에 있던 때'에 넣지 않는다.
  const times = [...outings(d.visits), ...(d.moves ?? []), ...(d.track?.length ? [{ start: d.track[0].t, end: d.track.at(-1).t }] : [])]
    .filter((x) => Number.isFinite(x.start) && Number.isFinite(x.end))
    .flatMap((x) => {
      const c = clipToDay(x, d.date)
      return [c.start, Math.max(c.start, c.end - 1)] // 24시 정각은 그날의 밤이다
    })
  const homes = (d.visits ?? []).filter((v) => v.place === 'home')
  const MIN = 60000
  const leftHome = walk && homes.some((v) => v.end >= walk.start - 15 * MIN && v.end <= walk.start + 5 * MIN)
  const backHome = walk && Number.isFinite(walk.end) ? homes.find((v) => v.start >= walk.end - 5 * MIN && v.start <= walk.end + 30 * MIN) : null
  const walkMin = walk && Number.isFinite(walk.end) ? Math.round((walk.end - walk.start) / 60000) : 0
  const fillers = []
  if (walkMin >= 5) fillers.push(pick([`걸은 시간은 ${stayText(walkMin)}.`, `한 번에 ${stayText(walkMin)}을 걸었다.`, `${stayText(walkMin)} 동안 걸었다.`], 'walkmin'))
  if (walk && type !== 'short') {
    const at = clockText(walk.start)
    fillers.push(leftHome ? pick([`${at}에 집을 나섰다.`, `집을 나선 건 ${at}.`], 'left') : pick([`${at}에 걷기 시작했다.`, `걷기 시작한 건 ${at}.`], 'left'))
  }
  if (backHome) fillers.push(pick([`${clockText(backHome.start)}에 집에 돌아왔다.`, `집에 돌아온 건 ${clockText(backHome.start)}.`], 'back'))
  const pace = walkMin >= 15 ? Math.round((wk / (walkMin / 60)) * 10) / 10 : 0
  if (pace >= 1 && pace <= 7) fillers.push(pick([`한 시간에 ${pace}km 꼴로 걸었다.`, `빠르기는 한 시간에 ${pace}km 꼴.`], 'pace'))
  if (times.length) {
    const a = whenOf(Math.min(...times))
    const b = whenOf(Math.max(...times))
    if (a !== b) fillers.push(pick([`${a}부터 ${b}까지 밖에 있었다.`, `밖에 있던 건 ${a}부터 ${b}까지.`], 'span'))
  }
  if (!(d.moves ?? []).length && !stops.length) fillers.push(homes.length ? '기록에는 집에 머문 시간만 남았다.' : '기록에 남은 움직임이 거의 없다.')
  for (const [i, text] of fillers.entries()) if (lines.length < 5) add(8 + i, 8 + i, text)

  const kept = lines.sort((a, b) => a.pri - b.pri).slice(0, 6)
  return kept.sort((a, b) => a.at - b.at).map((x) => x.text)
}

// ---- 하루 합치기 -------------------------------------------------------------------------

/** 서버의 내 펫 응답(getPets) → { list, byId: Map id → 펫, days: Map 날짜 → 펫 id, companionId }. 그림이 없는 펫은 모찌 그림으로 채운다 */
export function petIndex(res) {
  const list = (Array.isArray(res?.pets) ? res.pets : [])
    .filter((p) => p && typeof p.id === 'string')
    .map((p) => ({ ...p, portrait: p.portrait || MOCHI_PORTRAIT }))
  const days = new Map(Object.entries(res?.days && typeof res.days === 'object' ? res.days : {}).filter(([, id]) => typeof id === 'string'))
  return { list, byId: new Map(list.map((p) => [p.id, p])), days, companionId: res?.companion_id ?? null }
}

/** 내 펫 응답의 시간대 걸음(hours) → Map(날짜 → 24칸). 예전 서버처럼 hours가 없으면 빈 Map(시간대 화면을 숨긴다) */
export function petHours(res) {
  const hours = res?.status === 'ok' ? res.hours : null
  if (!hours || typeof hours !== 'object' || Array.isArray(hours)) return new Map()
  return new Map(Object.entries(hours).filter(([date, v]) => /^\d{4}-\d\d-\d\d$/.test(date) && isHours(v)))
}

/** 내 펫 응답의 앱 닉네임. 없거나 글이 아니면 null(이름 없이 말한다) */
export function nicknameOf(res) {
  const name = typeof res?.nickname === 'string' ? res.nickname.trim() : ''
  return name || null
}

/**
 * 내 펫 응답의 날짜별 걸음 합계(steps) → Map(날짜 → { steps }).
 * 응답이 ok가 아니거나 steps가 없으면(예전 서버) null: '걸음 없음'이 아니라 '못 받음'이다.
 */
export function petStepDays(res) {
  const steps = res?.status === 'ok' ? res.steps : null
  if (!steps || typeof steps !== 'object' || Array.isArray(steps)) return null
  return new Map(
    Object.entries(steps)
      .filter(([date, n]) => /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(n) && n > 0)
      .map(([date, n]) => [date, { steps: n }]),
  )
}

/**
 * 일기 주인공 펫 id: 고른 펫(가진 펫일 때만) → 앱에서 지금 같이 걷는 펫 → 모찌.
 * 펫 기록이 없는 날은 이 펫이 대신 걷는다(assumed로 실제 기록과 구분).
 */
export function diaryPetId(pets, chosen = null) {
  const owned = (id) => Boolean(id && pets?.byId.get(id)?.owned)
  if (owned(chosen)) return chosen
  if (owned(pets?.companionId)) return pets.companionId
  return 'mochi'
}
/** 펫 정보가 아직 없을 때의 주인공(그림은 서버의 모찌 초상화와 같다) */
export const MOCHI_HERO = Object.freeze({ id: 'mochi', name: '모찌', portrait: MOCHI_PORTRAIT })
/** 일기 주인공 { id, name, portrait(앱 그림) }: 화면 곳곳(제목 · 묻기 · 달력 얼굴)이 같은 펫을 쓰게 한다. */
export function heroOf(pets, chosen = null) {
  const p = pets?.byId.get(diaryPetId(pets, chosen))
  return p ? { id: p.id, name: p.name ?? p.id, portrait: p.portrait } : MOCHI_HERO
}

const hasPoint = (p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lon)

/**
 * 비행기 이동의 방향과 그쪽 도시 → { dir: 'out'(간 날) | 'back'(돌아온 날) | 'round'(다녀온 날) | null, city }
 * 출발과 도착 중 어느 쪽이 집에 가까운지로 정한다. 집이나 좌표를 모르는 비행이 있으면 방향을 말하지 않는다(null).
 * city: 간 날은 내려서 머문 곳, 돌아온 날은 타기 전에 머문 곳, 다녀온 날은 그 사이에 머문 곳 중 집에서 가장 먼 곳. 없으면 그쪽 공항.
 */
function flightOf(d, home, place) {
  const none = { dir: null, city: null }
  const legs = d.moves.filter((m) => m.mode === 'flying').sort((a, b) => a.start - b.start)
  if (!legs.length || !home || legs.some((m) => !hasPoint(m.from) || !hasPoint(m.to))) return none
  const far = (p) => haversineMeters(home, p)
  const farther = legs.map((m) => far(m.to) - far(m.from))
  if (farther.some((x) => Math.abs(x) < 1000)) return none
  const outs = legs.filter((_, i) => farther[i] > 0)
  const backs = legs.filter((_, i) => farther[i] < 0)
  const dir = outs.length && backs.length ? 'round' : outs.length ? 'out' : 'back'
  const from = dir === 'back' ? -Infinity : outs[0].start
  const to = dir === 'out' ? Infinity : backs.at(-1).start
  const stays = outings(d.visits).filter((v) => hasPoint(v) && v.start >= from && v.start < to)
  const p = stays.sort((a, b) => far(b) - far(a))[0] ?? (dir === 'back' ? backs[0].from : outs.at(-1).to)
  const named = place?.fromAi && place.lat === p.lat && place.lon === p.lon
  return { dir, city: named ? place.name : cityLabel(p) }
}

const HOME_AREA_M = 30000

/** 여행지에서 다른 도시로 옮겨 간 날인지 → { from, to } | null. 하루의 처음과 마지막에 머문 도시가 다르고 둘 다 집 근처가 아닐 때만 */
function movedOf(d, home) {
  const stays = d.visits.filter(hasPoint).sort((a, b) => a.start - b.start)
  if (!home || stays.length < 2) return null
  const cityOf = (v) => (isInside(v) || haversineMeters(home, v) < HOME_AREA_M ? null : (parentOf(stayPlace(v)?.name) ?? null))
  const from = cityOf(stays[0])
  const to = cityOf(stays.at(-1))
  return from && to && from !== to ? { from, to } : null
}

/** 하루가 이만큼을 넘으면 센서가 잘못 센 날로 보고 합계 · 평균 · 최고 기록 · TOP 5 · 상장에서 뺀다(서버 통계와 같은 기준). 이어 걷기에는 센다 */
export const SPIKE_STEPS = 80000
/** 앱 기록으로 셀 수 있는 날: 걸음이 있고 튀는 날이 아니다 */
export const countable = (d) => d.steps > 0 && !d.spike

/**
 * 파일의 하루 목록에 앱 기록만 있는 날을 끼워 넣는다(날짜 오름차순). 앱만 있는 날은 google: false라 거리 · 장소 말을 하지 않는다.
 * 파일이 없으면 timelineDays를 빈 목록으로 준다.
 */
export function mergeDays(timelineDays, appDays) {
  const have = new Set(timelineDays.map((d) => d.date))
  const extra = [...appDays].filter(([date, app]) => app?.steps > 0 && !have.has(date))
  if (!extra.length) return timelineDays
  const only = extra.map(([date]) => ({ date, visits: [], moves: [], track: [], walkMeters: 0, hasRoute: false, google: false }))
  return [...timelineDays, ...only].sort((a, b) => a.date.localeCompare(b.date))
}

/** 오늘의 한국 날짜 */
export const kstToday = (now = Date.now()) => new Date(now + 9 * 3600000).toISOString().slice(0, 10)

/**
 * 이어 걷기: 앱 걸음이 있는 날(8만 보를 넘은 날도)이 끊기지 않은 날 수.
 * → { at: Map(날짜 → 그날까지 며칠째), best: 가장 길게, now: 지금(오늘, 아직 안 걸었으면 어제까지. 끊겼으면 0) }
 */
export function walkRuns(days, today = kstToday()) {
  const at = new Map()
  let best = 0
  let run = 0
  let prev = null
  for (const d of days) {
    if (!(d.steps > 0)) continue
    run = prev && addDays(prev, 1) === d.date ? run + 1 : 1
    best = Math.max(best, run)
    at.set(d.date, run)
    prev = d.date
  }
  return { at, best, now: prev && prev >= addDays(today, -1) ? run : 0 }
}

/**
 * 타임라인 날짜 목록(mergeDays로 앱만 있는 날을 더한 것도 된다) + 앱 걸음(Map date → { steps }) → 일기 장 목록(날짜 오름차순).
 * pets(petIndex 결과)가 있으면 그날 같이 걸은 펫을 붙이고, 기록이 없는 날은 일기 주인공 펫(chosenPet → 앱 짝꿍 → 모찌, assumed)으로 채운다.
 * place: 그날의 장소 이름·분위기(lib/places.js, 브라우저 안의 도시 표). home을 주지 않으면 days에서 추정한다.
 */
export function buildDiary(
  timelineDays,
  appDays = new Map(),
  { home = guessHome(timelineDays), pets = null, chosenPet = null, aiNames = null, appStatus = 'ok', hours = null } = {},
) {
  // appStatus: 앱 걸음을 불러온 상태(ok · loading · error · off · empty). ok인데 appDays에 없는 날은 '알 수 없음'.
  const stand = { ...heroOf(pets, chosenPet), assumed: true }
  const built = timelineDays.map((raw) => {
    const google = raw.google !== false
    const d = home ? { ...raw, visits: hideHomeNames(raw.visits, home) } : raw
    const app = appDays.get(d.date)
    const petId = pets?.days.get(d.date) ?? null
    const known = petId ? pets.byId.get(petId) : null
    const pet = petId ? { id: petId, name: known?.name ?? petId, portrait: known?.portrait ?? MOCHI_PORTRAIT, assumed: false } : stand
    const steps = Number.isFinite(app?.steps) ? app.steps : null
    const hourly = steps > 0 ? (hours?.get(d.date) ?? null) : null
    const modes = {}
    for (const m of d.moves) modes[m.mode] = (modes[m.mode] ?? 0) + Math.max(0, m.end - m.start) / 60000
    const center = dayCenter(d)
    const awayKm = home && center ? haversineMeters(home, center) / 1000 : 0
    const flying = d.moves.some((m) => m.mode === 'flying')
    const trip = flying || awayKm >= TRIP_KM
    // aiNames(선택 동의 + 서버 도우미): 표로 이름을 못 붙인 먼 곳의 칸 이름
    const place = withAiName(dayPlace(d, home), aiNames, home)
    const flight = flightOf(d, home, place)
    const base = {
      date: d.date,
      weekday: weekdayOf(d.date),
      weekend: isWeekend(d.date),
      walkMeters: d.walkMeters,
      walkKm: km1(d.walkMeters),
      places: outings(d.visits).length, // 들른 곳(집 · 회사 빼고)
      visits: d.visits,
      moves: d.moves,
      track: d.track,
      hasRoute: d.hasRoute,
      modes,
      google, // 구글 지도 파일에 있는 날인지
      source: !google ? 'app' : steps == null ? 'google' : 'both', // 앱 기록만 · 구글 지도만 · 앱 + 구글 지도
      steps,
      stepState: stepStateOf(steps, appStatus),
      level: stepLevel(steps),
      spike: steps > SPIKE_STEPS,
      hours: hourly, // 0~23시 걸음 24칸(서버가 안 주면 null: 시간대 화면을 숨긴다)
      hoursOk: Boolean(hourly) && sumHours(hourly) === steps, // 하루 합계와 다르면 숫자 없이 막대만
      peakHour: peakHour(hourly),
      flying,
      flyDir: flight.dir, // 비행기 날의 방향(out · back · round · 모르면 null)
      flyCity: flight.city,
      trip,
      moved: trip && !flying ? movedOf(d, home) : null,
      awayKm: Math.round(awayKm), // 집에서 그날 가운데까지(화면에만 쓴다. 서버 · AI로 보내지 않는다)
      pet,
      place,
    }
    base.mood = !google && base.spike ? 'neutral' : moodOf(base)
    return base
  })
  const { at } = walkRuns(built)
  built.forEach((d, i) => {
    d.run = at.get(d.date) ?? 0 // 앱 걸음이 며칠째 이어진 날인지
    const y = built[i - 1]
    d.diff = y && addDays(y.date, 1) === d.date && countable(y) && countable(d) ? d.steps - y.steps : null // 전날보다 얼마나
    d.lines = petLines(d)
  })
  return built
}

// ---- 앱 걸음 불러오기 --------------------------------------------------------------------

// 서버 검색은 한 번에 30줄, 50쪽까지(1,500줄). 하루에 한 줄이라 1,400일씩 끊어 물으면 끝까지 받을 수 있다.
const STEP_PAGE = 30
const STEP_MAX_PAGE = 50
const STEP_CHUNK_DAYS = 1400
const STEP_THROW = [401, 404, 429]
/** 날짜에 n일을 더한다 */
export const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10)
/** b가 a의 바로 다음 날인지 */
export const isNextDay = (a, b) => addDays(a, 1) === b

/**
 * 서버의 내 기록 검색(GET /api/me/search/)으로 일기 기간의 하루 걸음을 모은다. 위치는 보내지 않는다(날짜 범위만).
 * search: (query) => Promise<{ items, total }>. 기다리는 시간과 다시 해 보기는 이 함수가 정한다(WalkDiaryView).
 * → Map(날짜 → { steps }). 긴 기간은 1,400일씩 나눠 최신 쪽부터 total만큼 받는다.
 * 요청 수(maxRequests)를 다 썼거나 받는 도중에 실패해 끝까지 못 받았으면, 받은 쪽은 그대로 두고
 * Map.partialBefore에 '이 날짜보다 오래된 날은 모름'을 적는다.
 * 한 쪽도 못 받았거나 STEP_THROW(기록 없음 · 로그인 풀림 · 요청이 많음)이면 던진다(404면 호출한 쪽이 '앱 기록 없음'으로 본다).
 */
export async function loadAppSteps(dates, search, { maxRequests = 120 } = {}) {
  const out = new Map()
  out.partialBefore = null
  if (!dates.length) return out
  const sorted = [...dates].sort()
  const first = sorted[0]
  const last = sorted.at(-1)
  let requests = 0
  let received = false
  // 최신 구간부터
  for (let to = last; to >= first; to = addDays(to, -STEP_CHUNK_DAYS)) {
    const from = addDays(to, -(STEP_CHUNK_DAYS - 1)) < first ? first : addDays(to, -(STEP_CHUNK_DAYS - 1))
    let oldest = null
    let done = false
    for (let page = 1; page <= STEP_MAX_PAGE; page += 1) {
      if (requests >= maxRequests) break
      requests += 1
      let res
      try {
        res = await search({ date_from: from, date_to: to, sort: 'recent', size: STEP_PAGE, page })
      } catch (err) {
        if (!received || STEP_THROW.includes(err?.status)) throw err
        break
      }
      received = true
      const items = Array.isArray(res?.items) ? res.items : []
      for (const r of items) {
        if (!r?.date) continue
        // 걸음 값이 없는 줄은 0으로 채우지 않는다(그날은 모르는 날)
        if (!out.has(r.date) && Number.isFinite(r.steps)) out.set(r.date, { steps: r.steps })
        if (!oldest || r.date < oldest) oldest = r.date
      }
      if (items.length < STEP_PAGE || page * STEP_PAGE >= (Number(res?.total) || 0)) {
        done = true
        break
      }
    }
    if (!done) {
      // 이 구간을 다 못 받았다: 받은 것 중 가장 오래된 날(없으면 이 구간 끝)보다 앞은 모른다
      out.partialBefore = oldest ?? addDays(to, 1)
      return out
    }
  }
  return out
}

// ---- 돌아보기(요약 · 상장 · 일상 · 달력) ---------------------------------------------------

const MODE_ORDER = ['walking', 'running', 'cycling', 'transit', 'vehicle', 'flying', 'other']
const mean = (list) => (list.length ? list.reduce((n, v) => n + v, 0) / list.length : 0)
const total = (list) => list.reduce((n, v) => n + v, 0)
/** 그날이 든 주의 월요일 */
export const weekStart = (iso) => addDays(iso, -((new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7))

/**
 * 펫마다 같이 걸은 날과 걸음 [{ id, name, portrait, days, steps }]. 같이 걸은 날이 많은 순(같으면 걸음이 많은 순): 첫째가 '제일 많이 함께한 펫'.
 * 실제로 같이 걸은 기록만 센다(assumed 제외). 걸음 합에는 8만 보를 넘은 날을 넣지 않는다.
 */
export function petTotals(days) {
  const map = new Map()
  for (const d of days) {
    if (!d.pet || d.pet.assumed) continue
    const p = map.get(d.pet.id) ?? { id: d.pet.id, name: d.pet.name, portrait: d.pet.portrait, days: 0, steps: 0 }
    p.days += 1
    if (countable(d)) p.steps += d.steps
    map.set(d.pet.id, p)
  }
  return [...map.values()].sort((a, b) => b.days - a.days || b.steps - a.steps || a.id.localeCompare(b.id))
}

/**
 * 시각마다 하루 평균 걸음 { avg: 24칸, peak, days, exact, left }. 시간대 기록이 없으면 null.
 * 하루 합계와 맞는 날(hoursOk)만으로 계산하고 left는 뺀 날 수다. 맞는 날이 하나도 없으면 exact: false(숫자 없이 막대만).
 */
function hourlyOf(days) {
  const known = days.filter((d) => d.hours && countable(d))
  if (!known.length) return null
  const same = known.filter((d) => d.hoursOk)
  const use = same.length ? same : known
  const avg = Array.from({ length: 24 }, (_, h) => mean(use.map((d) => d.hours[h])))
  return { avg, peak: peakHour(avg), days: use.length, exact: same.length > 0, left: known.length - use.length }
}

/**
 * 일기 장 목록 → 돌아보기 값.
 * 거리 · 여행 · 이동 수단은 구글 기록이 있는 날로만, 걸음은 앱 기록이 있는 날(8만 보를 넘은 날 제외)로만 센다.
 * by: '제일 많이'를 무엇으로 재는지. 기록이 있는 날이 더 많은 쪽(steps | km). 범위를 좁혀 다시 셀 때는 처음 값을 넘겨 말이 바뀌지 않게 한다.
 */
export function yearReview(days, { by = null, today = kstToday() } = {}) {
  if (!days.length) return null
  const google = days.filter((d) => d.google !== false)
  const totalMeters = total(google.map((d) => d.walkMeters))
  const stepDays = days.filter(countable)
  const byKm = [...google].sort((a, b) => b.walkMeters - a.walkMeters || a.date.localeCompare(b.date))
  const bySteps = [...stepDays].sort((a, b) => b.steps - a.steps || a.date.localeCompare(b.date))
  const totalSteps = total(stepDays.map((d) => d.steps))
  const want = by ?? (stepDays.length > google.length ? 'steps' : 'km')
  const measure = want === 'steps' ? (stepDays.length ? 'steps' : 'km') : google.length ? 'km' : 'steps'

  const monthMap = new Map()
  for (const d of days) {
    const key = d.date.slice(0, 7)
    const m = monthMap.get(key) ?? { month: key, days: 0, googleDays: 0, meters: 0, steps: 0, stepDays: 0, best: null }
    m.days += 1
    if (d.google !== false) m.googleDays += 1
    m.meters += d.walkMeters
    if (countable(d)) {
      m.steps += d.steps
      m.stepDays += 1
    }
    if (d.google !== false && (!m.best || d.walkMeters > m.best.walkMeters)) m.best = d
    monthMap.set(key, m)
  }
  const months = [...monthMap.values()].map((m) => ({ ...m, km: km1(m.meters) }))
  const size = measure === 'steps' ? 'steps' : 'meters'
  const topMonth = [...months].sort((a, b) => b[size] - a[size])[0]

  const weekdays = WEEKDAYS.map((name) => {
    const g = google.filter((d) => d.weekday === name)
    const s = stepDays.filter((d) => d.weekday === name)
    return { name, days: g.length, avgKm: g.length ? km1(total(g.map((d) => d.walkMeters)) / g.length) : 0, stepDays: s.length, avgSteps: Math.round(mean(s.map((d) => d.steps))) }
  })
  // 주마다(월요일부터) 하루 평균 걸음. 기록이 없는 주는 넣지 않는다
  const weekMap = new Map()
  for (const d of stepDays) weekMap.set(weekStart(d.date), [...(weekMap.get(weekStart(d.date)) ?? []), d.steps])
  const weeks = [...weekMap].map(([start, list]) => ({ start, days: list.length, avg: Math.round(mean(list)) }))

  const modeMin = {}
  for (const d of days) for (const [k, v] of Object.entries(d.modes)) modeMin[k] = (modeMin[k] ?? 0) + v
  const modes = MODE_ORDER.filter((k) => modeMin[k] > 0).map((k) => ({ mode: k, minutes: Math.round(modeMin[k]) }))

  // 기록이 이어진 가장 긴 날 수
  let streak = 0
  let run = 0
  let prev = null
  for (const d of days) {
    const t = Date.parse(`${d.date}T00:00:00Z`)
    run = prev != null && t - prev === 86400000 ? run + 1 : 1
    streak = Math.max(streak, run)
    prev = t
  }

  const moodCount = {}
  for (const d of days) moodCount[d.mood] = (moodCount[d.mood] ?? 0) + 1
  const pets = petTotals(days)

  return {
    from: days[0].date,
    to: days.at(-1).date,
    years: [...new Set(days.map((d) => d.date.slice(0, 4)))],
    days: days.length,
    googleDays: google.length,
    appDays: days.filter((d) => d.steps > 0).length, // 함께 걸은 날(8만 보를 넘은 날도 센다)
    bothDays: google.filter((d) => d.steps > 0).length,
    spikes: days.filter((d) => d.spike).length,
    routeDays: days.filter((d) => d.hasRoute).length,
    walkDays: days.filter((d) => d.walkMeters > 0 || d.steps > 0).length,
    totalKm: km1(totalMeters),
    avgKm: google.length ? km1(totalMeters / google.length) : 0,
    stepDays: stepDays.length,
    totalSteps,
    avgSteps: stepDays.length ? Math.round(totalSteps / stepDays.length) : 0,
    by: measure,
    bestDay: byKm[0] ?? null,
    bestSteps: bySteps[0] ?? null,
    topDays: byKm.slice(0, 5).filter((d) => d.walkMeters > 0),
    topSteps: bySteps.slice(0, 5),
    topMonth,
    months,
    weeks,
    weekdays,
    hourly: hourlyOf(days),
    modes,
    trips: days.filter((d) => d.trip),
    farthest: days.filter((d) => d.trip).sort((a, b) => (b.awayKm ?? 0) - (a.awayKm ?? 0) || a.date.localeCompare(b.date))[0] ?? null,
    tripPlaces: tripPlaces(days),
    streak,
    runs: walkRuns(days, today),
    moodCount,
    pets,
    petDays: Object.fromEntries(pets.map((p) => [p.id, p.days])),
  }
}

/**
 * 앱 · 구글 날짜 띠: 첫날부터 마지막 날까지 어느 기록이 있는지 → { unit(day | week | month), cells: [{ key, app, google }] }
 * 기간이 길면 주나 달마다 한 칸으로 묶는다(칸이 너무 가늘어지지 않게).
 */
export function sourceStrip(days) {
  if (!days.length) return { unit: 'day', cells: [] }
  const last = days.at(-1).date
  const span = (Date.parse(last) - Date.parse(days[0].date)) / 86400000 + 1
  const unit = span <= 92 ? 'day' : span <= 92 * 7 ? 'week' : 'month'
  const keyOf = (date) => (unit === 'day' ? date : unit === 'week' ? weekStart(date) : date.slice(0, 7))
  const cells = new Map()
  for (let date = days[0].date; date <= last; date = addDays(date, 1)) if (!cells.has(keyOf(date))) cells.set(keyOf(date), { key: keyOf(date), app: false, google: false })
  for (const d of days) {
    const c = cells.get(keyOf(d.date))
    if (d.steps > 0) c.app = true
    if (d.google !== false) c.google = true
  }
  return { unit, cells: [...cells.values()] }
}

/** 그날 걸은 양을 짧게: 앱만 있는 날은 걸음, 구글 기록이 있는 날은 km(by가 steps면 걸음 먼저) */
export function amountText(d, by = 'km') {
  const steps = d.steps > 0 ? `${num(d.steps)}걸음` : null
  if (d.google === false) return steps ?? '걸음 모름'
  return by === 'steps' && steps ? steps : `${d.walkKm}km`
}

/** 첫 달부터 마지막 달까지(사이의 빈 달 포함) 'YYYY-MM' 목록 */
function monthRange(days) {
  if (!days.length) return []
  const sorted = days.map((d) => d.date.slice(0, 7)).sort()
  let [y, m] = sorted[0].split('-').map(Number)
  const [ly, lm] = sorted.at(-1).split('-').map(Number)
  const out = []
  while ((y < ly || (y === ly && m <= lm)) && out.length < 240) {
    out.push(`${y}-${String(m).padStart(2, '0')}`)
    m += 1
    if (m > 12) {
      m = 1
      y += 1
    }
  }
  return out
}

/** 멀리 간 날의 장소 이름: "서울", 해외이거나 비행기를 탄 날은 "✈ 오사카", 이름을 모르면 "먼 곳" */
export function tripLabel(d) {
  const name = d.place?.name ?? (d.flying ? '비행기 여행' : '먼 곳')
  const abroad = d.place?.country != null && d.place.country !== '한국'
  return (d.flying || abroad) && d.place?.name ? `✈ ${name}` : name
}

/** 그날 장소를 묶는 이름: 도시(잠실 · 남산처럼 도시 안의 곳은 그 도시), 표의 도시에서 150km 넘게 떨어졌으면 나라. 모르면 null */
export const placeKey = (d) => (d.place ? (d.place.km <= 150 ? parentOf(d.place.city) : d.place.country) : null)

/** 멀리 간 곳의 도시 이름(처음 간 순서, 겹치면 한 번) */
function tripPlaces(days) {
  return [...new Set(days.filter((d) => d.trip).map(placeKey).filter(Boolean))]
}

const kmTone = (km) => (km >= 5 ? 4 : km >= 2.5 ? 3 : km >= 1 ? 2 : 1)
const stepTone = (n) => (n >= 12000 ? 4 : n >= 9000 ? 3 : n >= 6000 ? 2 : 1)
/** 달력 칸의 진하기 0~4: 앱만 있는 날은 걸음으로, 구글만 있는 날은 거리로, 둘 다 있으면 더 진한 쪽 */
const toneOf = (d) => (!d ? 0 : Math.max(d.google === false ? 1 : kmTone(d.walkKm), d.steps > 0 ? stepTone(d.steps) : 1))

/** 달력: 데이터의 첫 달~마지막 달, 달마다 1일~말일 칸. 일기가 있는 날은 걸은 만큼 0~4 단계. */
export function monthCalendars(days) {
  const byDate = new Map(days.map((d) => [d.date, d]))
  const keys = monthRange(days)
  return keys.map((key) => {
    const [y, m] = key.split('-').map(Number)
    const first = new Date(Date.UTC(y, m - 1, 1))
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
    const cells = []
    for (let i = 1; i <= last; i += 1) {
      const date = `${key}-${String(i).padStart(2, '0')}`
      const d = byDate.get(date) ?? null
      cells.push({ date, day: i, entry: d, tone: toneOf(d) })
    }
    return { month: key, label: `${y}년 ${m}월`, lead: first.getUTCDay(), cells, count: cells.filter((c) => c.entry).length }
  })
}
