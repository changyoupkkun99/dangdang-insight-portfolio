import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import StateBlock from '../../src/components/StateBlock.vue'

describe('StateBlock', () => {
  it('loading: 스켈레톤을 그리고 aria-busy', () => {
    const w = mount(StateBlock, { props: { state: 'loading', rows: 4 } })
    expect(w.findAll('.skeleton')).toHaveLength(4)
    expect(w.find('[aria-busy="true"]').exists()).toBe(true)
  })

  it('empty: 결과 없음 문구', () => {
    const w = mount(StateBlock, { props: { state: 'empty', emptyText: '맞는 기록이 없어요' } })
    expect(w.text()).toBe('맞는 기록이 없어요')
    expect(w.find('button').exists()).toBe(false)
  })

  it('error: 서버 message와 코드를 보여 주고 다시 시도를 알린다', async () => {
    const w = mount(StateBlock, {
      props: { state: 'error', error: { status: 500, code: 'server_error', message: '서버에 문제가 생겼어요.' } },
    })
    expect(w.find('.state__text').text()).toBe('서버에 문제가 생겼어요.')
    expect(w.find('.state__detail').text()).toBe('500 server_error')
    expect(w.find('[role="alert"]').exists()).toBe(true)
    await w.find('button').trigger('click')
    expect(w.emitted('retry')).toHaveLength(1)
  })

  it('동기화 멈춤·검색 서버 멈춤은 차분한 안내(status)로', () => {
    for (const code of ['sync_stale', 'search_unavailable', 'not_found']) {
      const w = mount(StateBlock, { props: { state: 'error', error: { status: 503, code, message: '잠시 볼 수 없어요.' } } })
      expect(w.find('[role="status"]').exists()).toBe(true)
      expect(w.find('[role="alert"]').exists()).toBe(false)
      expect(w.find('.state--calm').exists()).toBe(true)
    }
  })

  it('ready: 기본 슬롯을 그린다', () => {
    const w = mount(StateBlock, { props: { state: 'ready' }, slots: { default: '<p class="content">값</p>' } })
    expect(w.find('.content').exists()).toBe(true)
  })
})
