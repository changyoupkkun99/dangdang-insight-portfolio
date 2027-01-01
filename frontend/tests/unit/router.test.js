import { flushPromises } from '@vue/test-utils'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fb, makeUser, resetFirebaseMock } from '../mocks/firebase.js'

vi.mock('firebase/app', async () => (await import('../mocks/firebase.js')).appMock)
vi.mock('firebase/auth', async () => (await import('../mocks/firebase.js')).authMock)

const { resetAuthForTests, startAuth, auth } = await import('../../src/lib/auth.js')
const { createAppRouter, safeNext, authGuard } = await import('../../src/router.js')
const { connectSession } = await import('../../src/lib/session.js')
const { request, setTokenProvider, setUnauthorizedHandler } = await import('../../src/api/client.js')

const CONFIG = { firebase: { apiKey: 'k', authDomain: 'a', projectId: 'p', appId: 'x' }, providers: ['google.com', 'apple.com'] }

beforeEach(() => {
  resetFirebaseMock()
  resetAuthForTests()
})
afterEach(() => {
  vi.unstubAllGlobals()
  setTokenProvider(async () => null)
  setUnauthorizedHandler(() => {})
})

describe('safeNext', () => {
  it('같은 사이트 경로만 받는다', () => {
    expect(safeNext('/search?q=a')).toBe('/search?q=a')
    expect(safeNext(['/ask'])).toBe('/ask')
    expect(safeNext('//evil.example')).toBe('/')
    expect(safeNext('/\\evil.example')).toBe('/')
    expect(safeNext('https://evil.example')).toBe('/')
    expect(safeNext('/login?next=/')).toBe('/')
    expect(safeNext(undefined)).toBe('/')
  })
})

describe('라우터 가드', () => {
  it('로그인 전 개인 화면은 /login?next=… 로 보낸다', async () => {
    startAuth(async () => CONFIG)
    const router = createAppRouter(createMemoryHistory())
    await router.push('/search?sort=recent')
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.next).toBe('/search?sort=recent')

    await router.push('/')
    expect(router.currentRoute.value.fullPath).toBe('/login')
  })

  it('파이프라인과 404는 로그인 없이 열린다', async () => {
    startAuth(async () => CONFIG)
    const router = createAppRouter(createMemoryHistory())
    await router.push('/pipeline')
    expect(router.currentRoute.value.name).toBe('pipeline')
    await router.push('/nope')
    expect(router.currentRoute.value.name).toBe('not-found')
  })

  it('로그인한 사용자가 /login에 오면 next(안전한 경로만)로 보낸다', async () => {
    fb.user = makeUser()
    startAuth(async () => CONFIG)
    const router = createAppRouter(createMemoryHistory())
    await router.push('/login?next=/ask')
    expect(router.currentRoute.value.name).toBe('ask')
    expect(await authGuard({ name: 'login', meta: { public: true }, query: { next: '//evil.example' } })).toBe('/')
  })

  it('설정을 못 받아도 멈추지 않고 로그인 화면으로 보낸다', async () => {
    startAuth(async () => {
      throw new Error('down')
    })
    const router = createAppRouter(createMemoryHistory())
    await router.push('/ask')
    expect(router.currentRoute.value.name).toBe('login')
  })
})

describe('세션 연결', () => {
  it('개인 API가 401이면 로그아웃하고 "로그인이 풀렸어요" 화면으로 보낸다', async () => {
    fb.user = makeUser()
    startAuth(async () => CONFIG)
    const router = createAppRouter(createMemoryHistory())
    connectSession(router)
    await router.push('/search?sort=steps')
    expect(router.currentRoute.value.name).toBe('search')

    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: { code: 'unauthorized', message: '로그인이 필요해요.' } }), { status: 401 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(request('/me/search/')).rejects.toMatchObject({ status: 401 })
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer id-token-1')
    await flushPromises()
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('login'))
    expect(auth.user).toBe(null)
    expect(router.currentRoute.value.query).toEqual({ next: '/search?sort=steps', reason: 'expired' })
  })

  it('직접 로그아웃하면 next 없이 로그인 화면으로', async () => {
    fb.user = makeUser()
    startAuth(async () => CONFIG)
    const router = createAppRouter(createMemoryHistory())
    connectSession(router)
    await router.push('/ask')
    const { signOut } = await import('../../src/lib/auth.js')
    await signOut('manual')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('login'))
    expect(router.currentRoute.value.query).toEqual({})
  })
})
