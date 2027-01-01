import { describe, expect, it } from 'vitest'
import { axisLabel, niceMax, ticks } from '../../src/lib/chart.js'

describe('chart helpers', () => {
  it('niceMax', () => {
    expect(niceMax(0)).toBe(1)
    expect(niceMax(87)).toBe(100)
    expect(niceMax(18000)).toBe(20000)
    expect(niceMax(2300)).toBe(2500)
  })
  it('ticks는 끝값에 맞춰 보기 좋은 칸 수를 고른다', () => {
    expect(ticks(5000)).toEqual([0, 1000, 2000, 3000, 4000, 5000])
    expect(ticks(2500)).toEqual([0, 500, 1000, 1500, 2000, 2500])
    expect(ticks(20000)).toEqual([0, 5000, 10000, 15000, 20000])
    expect(ticks(100, 2)).toEqual([0, 50, 100])
  })

  it('axisLabel', () => {
    expect(axisLabel(15000)).toBe('1.5만')
    expect(axisLabel(2500)).toBe('2.5천')
    expect(axisLabel(40)).toBe('40')
  })
})

describe('niceMax 1.5·3·6 단계', () => {
  it('끝값과 눈금이 딱 떨어진다', () => {
    expect(niceMax(14128)).toBe(15000)
    expect(ticks(15000)).toEqual([0, 5000, 10000, 15000])
    expect(niceMax(1080)).toBe(1500)
    expect(niceMax(2800)).toBe(3000)
    expect(ticks(3000)).toEqual([0, 1000, 2000, 3000])
    expect(niceMax(7000)).toBe(8000)
    expect(ticks(8000)).toEqual([0, 2000, 4000, 6000, 8000])
    expect(niceMax(9100)).toBe(10000)
  })
})
