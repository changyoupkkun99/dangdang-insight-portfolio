import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import NumText from '../../src/components/NumText.vue'
import { splitNumbers } from '../../src/lib/numbers.js'

describe('splitNumbers', () => {
  const strong = (t) => splitNumbers(t).filter((p) => p.strong).map((p) => p.text)

  it('걸음 수와 퍼센트만 굵게 고른다', () => {
    expect(strong('하루 평균 약 7,400걸음을 걸었어요. 평일보다 11% 적어요.')).toEqual(['7,400걸음', '11%'])
    expect(strong('최근 4주 동안 12월 6일에 1.2만 걸음')).toEqual(['1.2만 걸음'])
  })

  it('이어 붙이면 원래 문장과 같다', () => {
    const text = '또래보다 19% 더 걸었고,\n상위 28%예요.'
    expect(splitNumbers(text).map((p) => p.text).join('')).toBe(text)
    expect(splitNumbers('')).toEqual([])
    expect(splitNumbers(null)).toEqual([])
  })

  it('AI가 보낸 글의 꺾쇠를 태그로 만들지 않는다', () => {
    const w = mount({ components: { NumText }, template: '<p><NumText text="<img src=x> 30% 더" /></p>' })
    expect(w.find('img').exists()).toBe(false)
    expect(w.text()).toBe('<img src=x> 30% 더')
    expect(w.find('strong').text()).toBe('30%')
  })
})
