// 하루 걸음을 시간대(새벽 · 아침 · 낮 · 저녁 · 밤)로 나눈 막대 값. 새벽은 걸었을 때만 넣는다.
import { PARTS, partSteps } from '../../lib/hours.js'

// 시간대마다 그림 · 색. color: 막대, ink: 흰 글자가 읽히는 진한 색(돌 · 글자), wash: 옅은 바탕(하루 흐름의 띠)
export const PART_LOOK = {
  새벽: { icon: 'moon', color: '#8d86bd', ink: '#655c9c', wash: '#f2f0f9' },
  아침: { icon: 'rise', color: '#d4772a', ink: '#a35716', wash: '#fdf4e6' },
  낮: { icon: 'sun', color: '#4a90c9', ink: '#2f6fa3', wash: '#eef6fc' },
  저녁: { icon: 'dusk', color: '#db7263', ink: '#b4513c', wash: '#fdf1eb' },
  밤: { icon: 'moon', color: '#6272c4', ink: '#4453a6', wash: '#eeeffa' },
}

/** 24칸(없으면 null) → [{ name, icon(도트 그림 이름), color, steps, pct(가장 긴 막대가 100) }] */
export function dayParts(hours) {
  if (!hours) return []
  const list = PARTS.map((p) => ({ name: p.name, icon: PART_LOOK[p.name].icon, color: PART_LOOK[p.name].color, steps: partSteps(hours, p) }))
  const max = Math.max(...list.map((p) => p.steps))
  return list.filter((p) => p.steps > 0 || p.name !== '새벽').map((p) => ({ ...p, pct: (p.steps / max) * 100 }))
}
