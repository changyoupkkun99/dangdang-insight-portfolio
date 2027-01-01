import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ApiError,
  buildQuery,
  isApiError,
  normalizeError,
  request,
  setTokenProvider,
  setUnauthorizedHandler,
  toApiError,
} from '../../src/api/client.js'

const { diaryAsk, diaryWrite, getConfig, searchRecords } = await import('../../src/api/index.js')

const jsonResponse = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

afterEach(() => {
  vi.unstubAllGlobals()
  setTokenProvider(async () => null)
  setUnauthorizedHandler(() => {})
})

describe('normalizeError', () => {
  it('서버 오류 모양의 code·message를 그대로 쓴다', () => {
    expect(normalizeError(503, { error: { code: 'sync_stale', message: '계정 동기화가 멈춰 있어요.' } })).toEqual({
      status: 503,
      code: 'sync_stale',
      message: '계정 동기화가 멈춰 있어요.',
    })
    expect(normalizeError(429, { error: { code: 'ai_limit', message: '오늘 AI 요약을 모두 썼어요.' } }).code).toBe('ai_limit')
  })

  it('본문이 없거나 모양이 다르면 상태 코드로 채운다', () => {
    expect(normalizeError(401, null)).toMatchObject({ code: 'unauthorized', message: '로그인이 필요해요.' })
    expect(normalizeError(503, { detail: 'x' })).toMatchObject({ status: 503, code: 'unavailable' })
    expect(normalizeError(500, '<html>')).toMatchObject({ code: 'server_error' })
    expect(normalizeError(0, null)).toMatchObject({ code: 'network_error' })
    expect(normalizeError(418, { error: { code: '', message: 7 } })).toMatchObject({ code: 'http_error', message: '요청을 처리하지 못했어요.' })
  })

  it('toApiError·isApiError', () => {
    const e = toApiError({ status: 404, code: 'not_found', message: '없어요' })
    expect(e).toBeInstanceOf(ApiError)
    expect(isApiError(e, 'not_found')).toBe(true)
    expect(isApiError(e, 'sync_stale')).toBe(false)
    expect(toApiError(new Error('boom'))).toMatchObject({ status: -1, code: 'client_error', message: 'boom' })
  })
})

describe('buildQuery', () => {
  it('빈 값은 빼고 인코딩한다', () => {
    expect(buildQuery({ q: '주말 저녁', page: 2, level: '', x: undefined, y: null, weekend: false })).toBe(
      '?q=%EC%A3%BC%EB%A7%90+%EC%A0%80%EB%85%81&page=2&weekend=false',
    )
    expect(buildQuery({})).toBe('')
  })
})

describe('request', () => {
  it('/api/me/… 에는 Bearer 토큰을 붙인다', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { ok: true }))
    vi.stubGlobal('fetch', fetchMock)
    setTokenProvider(async () => 'tok-123')
    await request('/me/search/', { query: { q: '비', page: 1 } })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/me/search/?q=%EB%B9%84&page=1')
    expect(init.headers.Authorization).toBe('Bearer tok-123')
    expect(init.method).toBe('GET')
  })

  it('공개 API에는 토큰을 붙이지 않는다', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { stages: [] }))
    vi.stubGlobal('fetch', fetchMock)
    const provider = vi.fn(async () => 'tok')
    setTokenProvider(provider)
    await request('/pipeline/status/', { auth: false })
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBeUndefined()
    expect(provider).not.toHaveBeenCalled()
  })

  it('POST는 JSON 본문을 보낸다', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { answer: 'ok' }))
    vi.stubGlobal('fetch', fetchMock)
    setTokenProvider(async () => 'tok')
    await request('/me/ask/', { method: 'POST', body: { question: '주말에 얼마나 걸었어?' } })
    const [, init] = fetchMock.mock.calls[0]
    expect(init.headers['Content-Type']).toBe('application/json')
    expect(JSON.parse(init.body)).toEqual({ question: '주말에 얼마나 걸었어?' })
  })

  it('오류 응답은 ApiError(status·code·message)로 던진다', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(503, { error: { code: 'search_unavailable', message: '검색 서버가 응답하지 않습니다.' } })))
    setTokenProvider(async () => 'tok')
    const err = await request('/me/search/').catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.toJSON()).toEqual({ status: 503, code: 'search_unavailable', message: '검색 서버가 응답하지 않습니다.' })
  })

  it('개인 API가 401이면 unauthorized 처리기를 부른다', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(401, { error: { code: 'unauthorized', message: '로그인이 필요해요.' } })))
    setTokenProvider(async () => 'old-token')
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    await expect(request('/me/overview/')).rejects.toMatchObject({ status: 401, code: 'unauthorized' })
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('토큰이 없으면 보내지 않고 401로 처리한다', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    await expect(request('/me/')).rejects.toMatchObject({ status: 401 })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('연결 실패·JSON 아님', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('failed') }))
    await expect(request('/health/', { auth: false })).rejects.toMatchObject({ status: 0, code: 'network_error' })
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>', { status: 200 })))
    await expect(request('/health/', { auth: false })).rejects.toMatchObject({ code: 'invalid_response' })
  })
})

describe('시간 초과 · 연결 실패일 때 다시 보내기', () => {
  // 앞의 n번은 응답이 오지 않고(중단 신호를 받으면 끊김), 그다음부터 답한다
  const stuck = (_, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))
  function hangs(n, answer) {
    let calls = 0
    const fetchMock = vi.fn((url, init) => (calls++ < n ? stuck(url, init) : Promise.resolve(answer())))
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('설정(getConfig)은 한 번에 5초씩 세 번까지 해 본다', async () => {
    const ok = hangs(2, () => jsonResponse(200, { firebase: {} }))
    const got = getConfig()
    await vi.advanceTimersByTimeAsync(4900)
    expect(ok).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(6000)
    await expect(got).resolves.toEqual({ firebase: {} })
    expect(ok).toHaveBeenCalledTimes(3)

    const never = hangs(99)
    const failed = expect(getConfig()).rejects.toMatchObject({ status: 0, code: 'timeout' })
    await vi.advanceTimersByTimeAsync(16000)
    await failed
    expect(never).toHaveBeenCalledTimes(3)
  })

  it('일기 글은 45초까지, 묻기는 25초까지 기다린다', async () => {
    setTokenProvider(async () => 'tok')
    hangs(99)
    const over = { write: false, ask: false }
    diaryWrite({}).catch((e) => (over.write = e.code))
    diaryAsk({}).catch((e) => (over.ask = e.code))
    await vi.advanceTimersByTimeAsync(24000)
    expect(over).toEqual({ write: false, ask: false })
    await vi.advanceTimersByTimeAsync(2000)
    expect(over).toEqual({ write: false, ask: 'timeout' })
    await vi.advanceTimersByTimeAsync(20000)
    expect(over.write).toBe('timeout')
  })

  it('본문을 받다가 멈춰도 시간 초과로 끊고, 연결 실패도 다시 보낸다', async () => {
    let calls = 0
    const fetchMock = vi.fn(async (url, init) => {
      calls += 1
      if (calls === 1) return { ok: true, status: 200, text: () => stuck(url, init) }
      if (calls === 2) throw new TypeError('failed')
      return jsonResponse(200, { items: [], total: 0 })
    })
    vi.stubGlobal('fetch', fetchMock)
    setTokenProvider(async () => 'tok')
    const got = searchRecords({ page: 1 }, { timeout: 10000, retries: 2 })
    await vi.advanceTimersByTimeAsync(11000)
    await expect(got).resolves.toEqual({ items: [], total: 0 })
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(fetchMock.mock.calls[2][0]).toBe('/api/me/search/?page=1')
  })

  it('서버가 답한 오류(404 · 401 · 429 · 503)는 다시 보내지 않고, retries가 없으면 한 번만 보낸다', async () => {
    setTokenProvider(async () => 'tok')
    for (const status of [404, 401, 429, 503]) {
      const fetchMock = vi.fn(async () => jsonResponse(status, {}))
      vi.stubGlobal('fetch', fetchMock)
      await expect(searchRecords({}, { retries: 2 }), status).rejects.toMatchObject({ status })
      expect(fetchMock, status).toHaveBeenCalledTimes(1)
    }
    const once = vi.fn(async () => { throw new TypeError('failed') })
    vi.stubGlobal('fetch', once)
    await expect(searchRecords({})).rejects.toMatchObject({ status: 0 })
    expect(once).toHaveBeenCalledTimes(1)
  })
})
