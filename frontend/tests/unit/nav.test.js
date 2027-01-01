// 위 메뉴와 휴대폰 아래 탭은 같은 목록(lib/nav.js)을 쓴다: 새 화면을 넣을 때 주소 · 그림 · 탭 칸 수가 빠지지 않게
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import PixelIcon from '../../src/components/PixelIcon.vue'
import TabBar from '../../src/components/TabBar.vue'
import { NAV } from '../../src/lib/nav.js'
import { routes } from '../../src/router.js'

describe('화면 이동 목록', () => {
  it('산책 일기가 들어 있고, 모든 항목에 화면과 그림이 있다', () => {
    expect(NAV.map((n) => n.name)).toEqual(['home', 'search', 'diary', 'ask', 'pipeline'])
    for (const n of NAV) {
      expect(routes.find((r) => r.name === n.name)?.path, n.name).toBe(n.to)
      expect(mount(PixelIcon, { props: { name: n.icon } }).attributes('src'), n.name).toBeTruthy()
    }
  })

  it('산책 일기 화면이면 아래 탭의 "일기"가 켜진다', async () => {
    const router = createRouter({ history: createMemoryHistory(), routes: NAV.map((n) => ({ path: n.to, name: n.name, component: { template: '<p />' } })) })
    await router.push('/diary')
    const w = mount(TabBar, { global: { plugins: [router] } })
    expect(w.findAll('.tabs__item')).toHaveLength(NAV.length)
    expect(w.find('[aria-current="page"]').text()).toBe('일기')
  })
})
