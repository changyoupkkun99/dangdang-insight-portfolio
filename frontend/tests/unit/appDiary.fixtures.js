// 산책 일기 시험에 쓰는 지어낸 앱 기록(실제 사용자 기록이 아니다)
import { addDays, buildDiary, mergeDays, petIndex } from '../../src/lib/diary.js'

/** 시각별 걸음 24칸: { 7: 1500, 21: 1200 } → [0, 0, …] */
export const hoursOf = (at) => Array.from({ length: 24 }, (_, h) => at[h] ?? 0)

/** [[날짜 또는 며칠 뒤, 걸음, 펫 id, 시각별 걸음]] → 앱 응답 모양의 재료 */
export function appRecords(start, rows) {
  const steps = new Map()
  const days = {}
  const hours = new Map()
  for (const [n, count, pet, at] of rows) {
    const date = typeof n === 'string' ? n : addDays(start, n)
    steps.set(date, { steps: count })
    if (pet) days[date] = pet
    if (at) hours.set(date, hoursOf(at))
  }
  return { steps, days, hours }
}

const NAMES = { haru: '하루', mochi: '모찌', tori: '토리', carrot: '당근', yopi: '요피', walnut: '호두' }
export const petsOf = (days) =>
  petIndex({ pets: Object.entries(NAMES).map(([id, name]) => ({ id, name, owned: true, portrait: null })), days, companion_id: 'haru' })

/** 앱 기록(+ 구글 지도 날들) → 일기 장 목록 */
export function diaryOf({ steps, days, hours }, google = []) {
  const pets = petsOf(days)
  return { pets, days: buildDiary(mergeDays(google, steps), steps, { home: HOME, pets, hours }) }
}

// 지어낸 집과 먼 곳
export const HOME = { lat: 36.9, lon: 128.3 }
const at = (date, h) => Date.parse(`${date}T${String(h).padStart(2, '0')}:00:00+09:00`)
/** 구글 지도 타임라인 하루: 걸은 길 하나, 머문 곳 하나 */
export function googleDay(date, meters, place = HOME) {
  return {
    date,
    visits: [{ start: at(date, 10), end: at(date, 12), lat: place.lat + 0.01, lon: place.lon }],
    moves: [{ start: at(date, 18), end: at(date, 19), mode: 'walking', meters }],
    track: [0, 1, 2].map((i) => ({ t: at(date, 18) + i * 60000, lat: place.lat + i * 0.001, lon: place.lon })),
    walkMeters: meters,
    hasRoute: true,
  }
}
