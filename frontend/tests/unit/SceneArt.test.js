import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SceneArt from '../../src/components/diary/SceneArt.vue'
import { MOCHI_PORTRAIT } from '../../src/lib/mochi.js'

const scene = { theme: 'park', season: 'summer', night: false }
const art = (direction, extra = {}) =>
  mount(SceneArt, { props: { scene, seed: '2026-08-02', placement: { slot: 'path_left', direction, pose: 'stand', caption: null }, ...extra } })

describe('장면 속 펫(SceneArt)', () => {
  it('앱 그림은 왼쪽을 보므로 오른쪽을 볼 때만 뒤집는다', () => {
    for (const [direction, flip] of [['left', '1'], ['right', '-1']]) {
      const g = art(direction).find(`[data-direction="${direction}"]`)
      expect(g.exists(), direction).toBe(true)
      expect(/scale\((-?1) /.exec(g.attributes('transform'))[1], direction).toBe(flip)
    }
  })

  it('준 그림을 그대로 그리고, 없으면 앱의 모찌를 그린다', () => {
    expect(art('left', { portrait: 'data:image/png;base64,AAAA' }).find('image').attributes('href')).toContain('AAAA')
    expect(art('left').find('image').attributes('href')).toBe(MOCHI_PORTRAIT)
  })
})
