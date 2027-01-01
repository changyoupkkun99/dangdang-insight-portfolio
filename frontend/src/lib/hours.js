// 하루 걸음을 시각으로 보는 데 쓰는 말과 계산. 시간대 나누기는 서버(services/stats.py day_part_of)와 같다.
export const PARTS = [
  { name: '새벽', from: 0, to: 6 },
  { name: '아침', from: 6, to: 11 },
  { name: '낮', from: 11, to: 17 },
  { name: '저녁', from: 17, to: 21 },
  { name: '밤', from: 21, to: 24 },
]
export const partOf = (hour) => PARTS.find((p) => hour >= p.from && hour < p.to) ?? PARTS[0]

/** 0~23 → "아침 8시" · "낮 12시" · "저녁 7시" · "밤 12시"(0시) */
export function hourName(hour) {
  if (!Number.isFinite(hour)) return ''
  if (hour === 0) return '밤 12시'
  return `${partOf(hour).name} ${hour % 12 || 12}시`
}

const add = (list) => list.reduce((n, v) => n + v, 0)
/** 24칸 중 한 시간대의 합 */
export const partSteps = (hours, part) => add(hours.slice(part.from, part.to))
/** 가장 많이 걸은 시각. 걸음이 없으면 null */
export function peakHour(hours) {
  const top = Math.max(0, ...(hours ?? []))
  return top > 0 ? hours.indexOf(top) : null
}

/** 서버의 시간대 걸음 한 줄인지: 0 이상인 숫자 24칸이고 걸음이 하나라도 있다 */
export const isHours = (v) => Array.isArray(v) && v.length === 24 && v.every((n) => Number.isFinite(n) && n >= 0) && add(v) > 0
export const sumHours = add
