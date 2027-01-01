// 하루 언덕길 그림. 시각을 칸으로 바꾼 값이 119.99999999999999처럼 나와도 해가 끊기지 않아야 한다.
import { expect, it } from 'vitest'
import { HILL_W, drawHill, hillShape } from '../../src/lib/hillArt.js'

const SUN = ['255,248,220', '253,226,130', '255,242,190']

it('언제부터 걸었든 낮 해에 세로 틈이 없다', () => {
  for (const first of [0, 2, 3, 4, 5, 8]) {
    const hours = Array.from({ length: 24 }, (_, h) => (h >= first ? 300 + h : 0))
    const art = drawHill(hours, '2026-07-17')
    // 해 가운데 줄의 오른쪽 절반(왼쪽은 구름이 가릴 수 있다)
    const from = 26 * HILL_W + Math.round(hillShape(hours).xOf(12.6))
    const row = Array.from({ length: 14 }, (_, i) => art.slice((from + i) * 4, (from + i) * 4 + 3).join())
    expect(row.filter((c) => !SUN.includes(c)), `${first}시`).toEqual([])
  }
})
