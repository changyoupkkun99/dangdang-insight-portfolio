import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import MonthLine from '../../src/components/diary/MonthLine.vue'

// 지어낸 달 값. jsdom은 크기를 재지 못해 기본 크기(320×150)로 그린다.
const points = (values, unit) => values.map((value, i) => ({ key: `2026-${i + 1}`, label: `${i + 1}월`, value, text: unit === 'km' ? `${value}km` : `${value.toLocaleString('en-US')}걸음` }))
const draw = (pts) => {
  const w = mount(MonthLine, { props: { points: pts, name: '시험 그래프' } })
  const num = (el, k) => Number(el.attributes(k))
  return {
    w,
    dots: w.findAll('.mline__dot').map((c) => ({ x: num(c, 'cx'), y: num(c, 'cy') })),
    vals: w.findAll('.mline__val').map((t) => ({ x: num(t, 'x'), y: num(t, 'y'), anchor: t.attributes('text-anchor'), text: t.text() })),
    names: w.findAll('.mline__k').map((t) => ({ x: num(t, 'x'), text: t.text() })),
  }
}

describe('MonthLine(달마다 선 그래프)의 숫자 자리', () => {
  it.each([
    ['내려올 때', [1, 44.2, 6, 23, 14, 6.7], 'km'],
    ['오를 때', [5, 9, 3, 12, 14.5], 'km'],
    ['가파르게 내려올 때', [90000, 16601], '걸음'],
  ])('마지막 달 숫자는 선이 끝나는 점의 오른쪽에 있고 그래프 안에 든다: %s', (_, values, unit) => {
    const pts = points(values, unit)
    const { dots, vals } = draw(pts)
    const last = vals.find((v) => v.text === pts.at(-1).text)
    expect(last.anchor).toBe('start')
    expect(last.x).toBeGreaterThan(Math.max(...dots.map((d) => d.x)) + 6) // 점(반지름 4 + 테두리)보다 오른쪽: 선이 없는 자리
    expect(last.x + last.text.length * 6).toBeLessThan(320)
  })

  it('가장 큰 달 숫자는 선보다 위에 있고, 마지막 달이 가장 크면 한 번만 적는다', () => {
    const { dots, vals } = draw(points([1, 44.2, 6.7], 'km'))
    expect(vals.map((v) => v.text).sort()).toEqual(['44.2km', '6.7km'])
    expect(vals.find((v) => v.text === '44.2km').y).toBeLessThan(Math.min(...dots.map((d) => d.y)) - 6)
    expect(draw(points([1, 2, 3], 'km')).vals.map((v) => v.text)).toEqual(['3km'])
  })

  it('달이 많아도 마지막 달 이름과 그 앞 이름이 붙지 않는다', () => {
    for (let n = 2; n <= 40; n += 1) {
      const { names } = draw(points(Array.from({ length: n }, (_, i) => 1000 + i), '걸음'))
      if (names.length > 1) expect(names.at(-1).x - names.at(-2).x).toBeGreaterThanOrEqual(32)
    }
  })

  it('점에 초점을 주면 그 달 숫자 대신 말풍선이 나온다', async () => {
    const { w } = draw(points([5, 9, 6.7], 'km'))
    await w.findAll('.mline__hit').at(-1).trigger('focus')
    expect(w.findAll('.mline__val').map((t) => t.text())).toEqual(['9km'])
    expect(w.find('.mline__tip').text()).toBe('3월 · 6.7km')
  })
})
