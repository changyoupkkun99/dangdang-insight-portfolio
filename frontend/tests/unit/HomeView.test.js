import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fb, makeUser, resetFirebaseMock } from '../mocks/firebase.js'

vi.mock('firebase/app', async () => (await import('../mocks/firebase.js')).appMock)
vi.mock('firebase/auth', async () => (await import('../mocks/firebase.js')).authMock)

const { resetAuthForTests, startAuth, whenAuthReady } = await import('../../src/lib/auth.js')
const { createAppRouter } = await import('../../src/router.js')
const { connectSession } = await import('../../src/lib/session.js')
const { clearMe } = await import('../../src/composables/useMe.js')
const { fixtureOverview, fixtureBuddies } = await import('../../src/dev/fixtures.js')
const HomeView = (await import('../../src/views/HomeView.vue')).default

const CONFIG = { firebase: { apiKey: 'k', authDomain: 'a', projectId: 'p', appId: 'x' }, providers: ['google.com'] }
const ME = { provider: 'google.com', display_name: '테스트', has_data: true, sync: { stale: false, reason: null, last_sync_at: '2026-12-20T10:00:00+09:00' }, ai_remaining: 4 }

function stubApi(routes) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url) => {
      const path = String(url).replace(/^\/api/, '').split('?')[0]
      const hit = routes[path]
      if (!hit) return new Response(JSON.stringify({ error: { code: 'not_found', message: '없음' } }), { status: 404 })
      const [status, body] = typeof hit === 'function' ? hit() : hit
      return new Response(JSON.stringify(body), { status })
    }),
  )
}

async function mountHome() {
  const router = createAppRouter(createMemoryHistory())
  connectSession(router)
  await router.push('/')
  const w = mount(HomeView, { global: { plugins: [router] } })
  await flushPromises()
  await flushPromises()
  return w
}

beforeEach(async () => {
  resetFirebaseMock()
  resetAuthForTests()
  clearMe()
  fb.user = makeUser()
  await startAuth(async () => CONFIG)
  await whenAuthReady()
})
afterEach(() => vi.unstubAllGlobals())

describe('HomeView', () => {
  const full = (ov = fixtureOverview('default'), buddies = 'default', me = ME) =>
    stubApi({ '/me/': [200, me], '/me/overview/': [200, ov], '/me/buddies/': [200, fixtureBuddies(buddies)] })

  it('첫 장면: 요약·두 숫자·함께 걷는 친구들, 그래프 제목은 결론', async () => {
    const ov = fixtureOverview('default')
    full(ov)
    const w = await mountHome()
    const text = w.text()
    expect(w.find('h1').text()).toBe(ov.latest_summary.summary.headline)
    expect(w.findAll('[data-test="summary-lines"] p')).toHaveLength(3)
    expect(w.find('[data-test="hero-avg"]').text()).toBe(`${ov.me.avg_steps.toLocaleString('ko-KR')}걸음`)
    expect(w.find('[data-test="hero-streak"]').text()).toBe(`${ov.me.streak_days}일`)
    expect(w.findAll('.parade__one')).toHaveLength(5)
    expect(w.find('[data-test="buddy-top"]').text()).toContain('모찌')
    expect(w.findAll('.parade .walking')).toHaveLength(5)
    expect(text).toContain(`주말엔 ${-ov.me.weekend_vs_weekday_pct}% 덜 걸어요`)
    expect(text).toContain(`또래보다 ${ov.me.vs_peer_pct}% 더 걸어요`)
    expect(text).toContain(`지난 4주보다 ${ov.me.change_pct}% 늘었어요`)
    expect(w.findAll('rect[data-tone="muted"]').length).toBeGreaterThan(0) // 주말 막대
    // 소울메이트: 이름, 겹쳐 본 그래프, 상대의 걸음 수를 짐작하게 하는 말은 없다
    expect(w.find('[data-test="soulmate-name"]').text()).toBe('밤산책하는곰')
    expect(w.find('[data-test="soulmate-match"]').text()).toContain('93% 비슷')
    expect(w.find('.mate__reasons').text()).not.toContain('평균')
  })

  it('AI를 쓸 수 없으면 단추도 남은 횟수도 없고, 쓸 수 있을 때만 보인다', async () => {
    full()
    const off = await mountHome()
    expect(off.text()).not.toContain('AI로 다시 쓰기')
    expect(off.find('[data-test="summary-left"]').exists()).toBe(false)
    clearMe()
    full(undefined, 'default', { ...ME, ai_available: true })
    const on = await mountHome()
    expect(on.text()).toContain('AI로 다시 쓰기')
    expect(on.find('[data-test="summary-left"]').text()).toBe('오늘 4번 남았어요')
  })

  it('28일 막대를 고르면 옆 그래프가 그날의 시간대로 바뀌고, 되돌릴 수 있다', async () => {
    const ov = fixtureOverview('default')
    full(ov)
    const w = await mountHome()
    const day = ov.daily[27]
    w.findAllComponents({ name: 'BarChart' })[0].vm.$emit('select', day.date)
    await flushPromises()
    const panel = () => w.find('[data-test="hourly"]')
    expect(panel().text()).toContain(`${day.weekday}요일`)
    expect(panel().text()).toContain(`${day.steps.toLocaleString('ko-KR')}걸음`)
    await panel().find('button').trigger('click')
    expect(panel().text()).toContain('저녁에 많이 걸어요')
  })

  it('소울메이트의 패턴 값이 아직 없으면 그래프 없이 이름과 이유만', async () => {
    const base = fixtureOverview('default')
    full({ ...base, soulmate: { ...base.soulmate, match: null } })
    const w = await mountHome()
    expect(w.find('[data-test="soulmate-name"]').exists()).toBe(true)
    expect(w.find('[data-test="soulmate-match"]').exists()).toBe(false)
  })

  it('또래가 없고 배치 전(live)이면 언제 보이는지만 말한다', async () => {
    full(fixtureOverview('nopeers'), 'buddy-empty')
    const w = await mountHome()
    expect(w.find('[data-test="no-peers"]').text()).toContain('매일 새벽에 만들어요')
    expect(w.text()).not.toContain('상위')
    expect(w.find('[data-test="soulmate-none"]').exists()).toBe(true)
    expect(w.find('[data-test="buddy-note"]').text()).toContain('친구를 고르면')
  })

  it('한동안 걷지 않은 사람에게는 최근이라고 하지 않는다', async () => {
    full(fixtureOverview('resting'))
    const w = await mountHome()
    expect(w.find('.hero__period').text()).toContain('마지막 기록까지 4주')
    expect(w.find('.hero__period').text()).not.toContain('최근')
  })

  it('동기화가 멈추면(503 sync_stale) 차분한 전체 안내', async () => {
    const stale = [503, { error: { code: 'sync_stale', message: '계정 동기화가 멈춰 있어 잠시 개인 통계를 보여 드릴 수 없어요.' } }]
    stubApi({ '/me/': [200, { ...ME, sync: { stale: true, reason: 'old', last_sync_at: '2026-12-20T03:00:00+09:00' } }], '/me/overview/': stale, '/me/buddies/': stale })
    const w = await mountHome()
    expect(w.text()).toContain('계정 동기화가 잠시 멈췄어요')
    expect(w.text()).toContain('잠시 개인 통계를 보여 드릴 수 없어요')
    expect(w.text()).toContain('마지막 동기화')
    expect(w.find('[role="alert"]').exists()).toBe(false)
  })

  it('기록이 없으면(404) 앱에서 올리라는 서버 문구', async () => {
    stubApi({ '/me/': [200, { ...ME, has_data: false }], '/me/overview/': [404, { error: { code: 'not_found', message: '댕댕워커즈 앱에서 걸음을 올린 뒤 다시 와 주세요.' } }], '/me/buddies/': [200, fixtureBuddies('buddy-empty')] })
    const w = await mountHome()
    expect(w.text()).toContain('아직 걸음 기록이 없어요')
    expect(w.text()).toContain('댕댕워커즈 앱에서 걸음을 올린 뒤 다시 와 주세요.')
  })
})
