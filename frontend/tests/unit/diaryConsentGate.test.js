// 동의 게이트: api 모듈을 바꾸지 않고 fetch만 감시한다(실제 요청 길을 그대로 탄다).
// - AI 선택 동의(aiPlaces)가 꺼져 있으면 /api/diary/*에는 앱 기록만 쓰는 요청(scope: app)만 가고, 장소 · 여행 · km는 어디에도 없다.
// - 묻기에서 AI를 꺼 두었으면 /api/diary/* 요청은 한 번도 없다.
// - 예시로 둘러보는 중이거나 가짜 로그인(VITE_FIXTURES=1)이면 파일로 연 일기에 걸음 · 펫 · AI를 붙이지 않는다(가짜 응답도 부르지 않는다).
// - "파일 없이 바로 보기"는 예시 기록으로 열리고 서버로는 아무것도 보내지 않는다. 그 뒤에 파일을 열면 예시 기록은 남지 않는다.
// 시험 파일은 모두 지어낸 값이다(실제 위치 없음).
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

// 서버에 AI 도우미가 준비된 것으로 친다(그래야 선택 동의가 보인다)
const config = vi.hoisted(() => ({ diary_ai: true }))
vi.mock('../../src/lib/auth.js', async (original) => {
  const real = await original()
  return { ...real, auth: new Proxy(real.auth, { get: (t, k) => (k === 'config' ? config : t[k]) }) }
})

const iso = (date, h, m = 0) => `${date}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00.000+09:00`
const geo = (lat, lon) => ({ latLng: `${lat}°, ${lon}°` })
function dayJson(date, lat, lon, km) {
  return [
    { startTime: iso(date, 8), endTime: iso(date, 12), visit: { topCandidate: { placeId: 'p', placeLocation: geo(lat, lon) } } },
    { startTime: iso(date, 13), endTime: iso(date, 14), activity: { start: geo(lat, lon), end: geo(lat, lon), distanceMeters: km * 1000, topCandidate: { type: 'WALKING' } } },
    {
      startTime: iso(date, 13),
      endTime: iso(date, 14),
      timelinePath: [0, 1, 2, 3].map((i) => ({ point: `${lat + i * 0.002}°, ${lon + (i % 2) * 0.002}°`, time: iso(date, 13, i * 15) })),
    },
  ]
}
// 집 근처 이틀 + 도시 표에 없는 먼 곳 하루(AI를 켰다면 칸 이름을 물었을 파일)
const FILE = JSON.stringify({
  semanticSegments: [...dayJson('2026-08-01', 36.9, 128.3, 4.2), ...dayJson('2026-08-02', 36.9, 128.3, 6.5), ...dayJson('2026-08-10', -25.34, 131.03, 8.2)],
})

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
const fetchSpy = vi.fn(async (url) => {
  const u = String(url)
  if (u.includes('/api/me/search')) return jsonResponse({ items: [{ date: '2026-08-02', steps: 9100 }], total: 1 })
  if (u.includes('/api/me/pets')) return jsonResponse({ status: 'ok', companion_id: null, pets: [], days: {} })
  return jsonResponse({ source: 'rule', names: [], placements: {}, note: null })
})

async function openWith(View, { ai }) {
  const w = mount(View, { attachTo: document.body })
  if (ai) await w.find('.agree--opt input').setValue(true)
  await w.findAll('.agree input')[0].setValue(true)
  const input = w.find('input[type="file"]')
  Object.defineProperty(input.element, 'files', { value: [new File([FILE], 'Timeline.json', { type: 'application/json' })] })
  await input.trigger('change')
  await new Promise((r) => setTimeout(r, 1000))
  await flushPromises()
  await w.findAll('.ribbon').find((b) => b.text() === '묻기').trigger('click')
  for (const label of ['제일 많이 걸은 날은?', '여행 간 날 알려 줘']) {
    const chip = w.findAll('.sug').find((b) => b.text() === label)
    if (chip) await chip.trigger('click')
  }
  await flushPromises()
  return w
}

const urls = () => fetchSpy.mock.calls.map((c) => String(c[0]))

afterEach(() => {
  config.diary_ai = true
  fetchSpy.mockClear()
  vi.unstubAllEnvs()
  window.sessionStorage.clear()
  window.localStorage.clear()
  vi.unstubAllGlobals()
  vi.resetModules()
  vi.doUnmock('../../src/dev/fixtures.js')
  document.body.innerHTML = ''
})

describe('동의 게이트(fetch 감시)', () => {
  const bodies = () => fetchSpy.mock.calls.filter((c) => String(c[0]).includes('/api/diary/')).map((c) => [String(c[0]), JSON.parse(c[1].body)])

  it('AI 선택 동의를 끄면 앱 기록만 보낸다: 장소 · 여행 · km · 좌표 · 날짜가 없다', async () => {
    vi.stubGlobal('fetch', fetchSpy)
    const { setTokenProvider } = await import('../../src/api/client.js')
    setTokenProvider(async () => 'test-token')
    const { default: View } = await import('../../src/views/WalkDiaryView.vue')
    await openWith(View, { ai: false })
    expect(bodies().length).toBeGreaterThan(0)
    for (const [url, body] of bodies()) {
      expect(url).toMatch(/\/api\/diary\/(?:ask|write)\//)
      expect(body.scope).toBe('app')
      expect(body.consent).toBeUndefined()
      expect(JSON.stringify(body)).not.toMatch(/km|여행|호주|36\.36|127\.35|-25\.\d|131\.\d|2026-|\d월/)
    }
  })

  it('선택 동의를 켜면 장소가 든 요청에 모두 consent가 붙고, 정확한 좌표와 날짜는 없다', async () => {
    vi.stubGlobal('fetch', fetchSpy)
    const { setTokenProvider } = await import('../../src/api/client.js')
    setTokenProvider(async () => 'test-token')
    const { default: View } = await import('../../src/views/WalkDiaryView.vue')
    await openWith(View, { ai: true })
    const sent = bodies()
    expect(new Set(sent.map(([url]) => url.split('/').at(-2)))).toEqual(new Set(['place-names', 'pet-pose', 'ask', 'write']))
    for (const [url, body] of sent) {
      expect(body.consent, url).toBe(true)
      expect(JSON.stringify(body), url).not.toMatch(/36\.36|127\.35|-25\.34|131\.03|2026-|\d월/)
    }
  })

  it('서버에 AI가 준비되지 않았으면 /api/diary/* 요청이 한 번도 없다(걸음 · 펫은 받는다)', async () => {
    vi.stubGlobal('fetch', fetchSpy)
    config.diary_ai = false
    const { setTokenProvider } = await import('../../src/api/client.js')
    setTokenProvider(async () => 'test-token')
    const { default: View } = await import('../../src/views/WalkDiaryView.vue')
    const w = await openWith(View, { ai: false })
    expect(urls().some((u) => u.includes('/api/me/search'))).toBe(true)
    expect(urls().some((u) => u.includes('/api/me/pets'))).toBe(true)
    expect(urls().filter((u) => u.includes('/api/diary/'))).toEqual([])
    // 걸음 요청에도 위치는 없다(날짜 범위만)
    for (const u of urls()) expect(u).not.toMatch(/36\.36|127\.35|-25\.34|131\.03|lat|lon/)
    expect(w.find('.msg--pet').exists()).toBe(true)
  })

  it('가짜 로그인이면 AI를 켜도 걸음 · 펫 · AI를 붙이지 않는다(가짜 응답도 부르지 않는다)', async () => {
    vi.stubGlobal('fetch', fetchSpy)
    vi.stubEnv('VITE_FIXTURES', '1')
    const fixtureRequest = vi.fn(async () => ({}))
    vi.doMock('../../src/dev/fixtures.js', () => ({ fixtureRequest }))
    const { default: View } = await import('../../src/views/WalkDiaryView.vue')
    const w = await openWith(View, { ai: true })
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(fixtureRequest).not.toHaveBeenCalled()
    expect(w.text()).toContain('가짜 로그인이라 앱 걸음을 붙이지 않았어요')
    expect(w.text()).toContain('가짜 로그인이라 AI 도우미를 부르지 않았어요')
    expect(w.text()).not.toContain('AI가 내 기록을 보고 답했어요')
  })

  it('예시로 둘러보는 중이면 지어낸 예시 걸음을 내 일기에 붙이지 않고, AI를 켜도 부르지 않는다', async () => {
    vi.stubGlobal('fetch', fetchSpy)
    const demoRequest = vi.fn(async () => ({ items: [{ date: '2026-08-02', steps: 9100 }], total: 1 }))
    vi.doMock('../../src/demo/index.js', () => ({ demoRequest }))
    const { setDemo } = await import('../../src/lib/demo.js')
    setDemo(true)
    const { default: View } = await import('../../src/views/WalkDiaryView.vue')
    const w = await openWith(View, { ai: true })
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(demoRequest).not.toHaveBeenCalled()
    expect(w.text()).toContain('예시로 보는 중이라 앱 걸음을 붙이지 않았어요')
    expect(w.text()).toContain('예시로 보는 중이라 AI 도우미를 부르지 않았어요')
    expect(w.text()).not.toContain('9,100')
    setDemo(false)
    vi.doUnmock('../../src/demo/index.js')
  })

  it('예시로 둘러보는 중에도 바로 보기는 예시 기록으로 열리고, 첫 장으로 돌아가 파일을 열면 예시 기록이 남지 않는다', async () => {
    vi.stubGlobal('fetch', fetchSpy)
    const { setDemo } = await import('../../src/lib/demo.js')
    setDemo(true)
    const { default: View } = await import('../../src/views/WalkDiaryView.vue')
    const w = mount(View, { attachTo: document.body })
    await flushPromises()
    expect(w.find('.way__note').text()).toContain('지금은 예시 기록으로 열려요')
    expect(w.text()).not.toContain('산책하는희망') // 열기 전에는 예시 닉네임도 보이지 않는다
    await w.find('.way__go').trigger('click')
    await vi.waitFor(() => expect(w.find('.badge').exists()).toBe(true), { timeout: 5000 })
    expect(w.find('.badge').text()).toMatch(/^예시 기록 · \d+일$/)
    expect(w.text()).toContain('산책하는희망')
    await w.findAll('.ribbon').find((b) => b.text() === '묻기').trigger('click')
    await flushPromises()
    await w.findAll('.sug').find((b) => b.text() === '제일 많이 걸은 날은?').trigger('click')
    await vi.waitFor(() => expect(w.findAll('.msg--pet').at(-1)?.text()).toMatch(/걸음/), { timeout: 5000 })

    await w.findAll('button').find((b) => b.text() === '첫 장으로 돌아가기').trigger('click')
    expect(w.text()).not.toContain('산책하는희망')
    await w.findAll('.agree input')[0].setValue(true)
    const input = w.find('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [new File([FILE], 'Timeline.json', { type: 'application/json' })] })
    await input.trigger('change')
    await vi.waitFor(() => expect(w.find('.badge').exists()).toBe(true), { timeout: 5000 })
    expect(w.text()).toContain('예시로 보는 중이라 앱 걸음을 붙이지 않았어요')
    expect(w.text()).not.toContain('산책하는희망')
    await w.findAll('.ribbon').find((b) => b.text() === '묻기').trigger('click')
    expect(w.find('.msg--pet').exists()).toBe(false) // 예시 기록으로 나눈 말도 지운다
    expect(fetchSpy).not.toHaveBeenCalled()
    setDemo(false)
  })
})
