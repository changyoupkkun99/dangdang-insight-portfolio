// API 요청 하나(request). 같은 출처의 /api 를 부르고, /api/me/… 에는 Firebase ID 토큰을 붙인다.
// 예시로 둘러보는 동안(lib/demo.js) /api/me/… 는 서버 대신 src/demo 의 예시 자료가 답한다.
// 서버 없이 여는 체험판(lib/site.js)에서는 모든 요청에 예시 자료가 답한다.
// 모든 오류는 서버의 {"error":{"code","message"}} 모양을 읽어 ApiError로 던진다.

import { demo } from '../lib/demo.js'
import { STATIC_DEMO } from '../lib/site.js'

export const API_BASE = '/api'

const FALLBACK = {
  0: { code: 'network_error', message: '서버에 연결할 수 없어요. 잠시 뒤 다시 시도해 주세요.' },
  400: { code: 'bad_request', message: '요청이 올바르지 않아요.' },
  401: { code: 'unauthorized', message: '로그인이 필요해요.' },
  404: { code: 'not_found', message: '찾는 내용이 없어요.' },
  429: { code: 'too_many_requests', message: '요청이 많아요. 잠시 뒤 다시 시도해 주세요.' },
  503: { code: 'unavailable', message: '잠시 연결할 수 없어요. 잠시 뒤 다시 시도해 주세요.' },
}

export class ApiError extends Error {
  /** @param {{status:number, code:string, message:string}} init */
  constructor({ status, code, message }) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }

  toJSON() {
    return { status: this.status, code: this.code, message: this.message }
  }
}

/** 응답 상태와 본문으로 { status, code, message }를 만든다. 서버 문구가 있으면 그대로 쓴다. */
export function normalizeError(status, body) {
  const err = body && typeof body === 'object' ? body.error : null
  const fb = FALLBACK[status] ?? {
    code: status >= 500 ? 'server_error' : 'http_error',
    message: status >= 500 ? '서버에 문제가 생겼어요. 잠시 뒤 다시 시도해 주세요.' : '요청을 처리하지 못했어요.',
  }
  const code = err && typeof err.code === 'string' && err.code ? err.code : fb.code
  const message = err && typeof err.message === 'string' && err.message ? err.message : fb.message
  return { status, code, message }
}

export function toApiError(error) {
  if (error instanceof ApiError) return error
  if (error && typeof error === 'object' && 'status' in error && 'code' in error) return new ApiError(error)
  return new ApiError({ status: -1, code: 'client_error', message: error?.message || '화면을 그리다 문제가 생겼어요.' })
}

export const isApiError = (error, code) => error instanceof ApiError && (code === undefined || error.code === code)

/** { a: 1, b: undefined, c: '' } → "?a=1" */
export function buildQuery(query) {
  if (!query) return ''
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue
    params.append(key, String(value))
  }
  const text = params.toString()
  return text ? `?${text}` : ''
}

// 로그인 쪽(lib/auth.js)이 main.js에서 연결한다. api가 auth·router를 직접 불러오지 않게 해 순환을 막는다.
let tokenProvider = async () => null
let unauthorizedHandler = () => {}

/** @param {() => Promise<string|null>} fn 현재 사용자의 ID 토큰(없으면 null) */
export function setTokenProvider(fn) {
  tokenProvider = fn
}

/** @param {(error: ApiError) => void} fn 로그인이 필요한 요청이 401을 받았을 때 */
export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn
}

const needsAuth = (path) => path === '/me/' || path.startsWith('/me/')

async function send(method, url, body, token, timeout) {
  const headers = { Accept: 'application/json' }
  const init = { method, headers, credentials: 'same-origin' }
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    init.body = JSON.stringify(body)
  }
  const controller = typeof AbortController === 'function' && timeout > 0 ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), timeout) : null
  if (controller) init.signal = controller.signal
  let response
  let text = ''
  try {
    response = await fetch(url, init)
    text = await response.text() // 본문을 받다가 멈추거나 끊긴 것도 시간 초과 · 연결 실패로 본다
  } catch {
    if (controller?.signal.aborted) {
      throw new ApiError({ status: 0, code: 'timeout', message: '응답이 늦어요. 잠시 뒤 다시 시도해 주세요.' })
    }
    throw new ApiError(normalizeError(0, null))
  } finally {
    if (timer) clearTimeout(timer)
  }
  let data = null
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = null
    }
  }
  if (!response.ok) throw new ApiError(normalizeError(response.status, data))
  if (data === null || typeof data !== 'object') {
    throw new ApiError({ status: response.status, code: 'invalid_response', message: '서버 응답을 읽지 못했어요.' })
  }
  return data
}

const RETRY_WAIT_MS = 300

/** 시간 초과 · 연결 실패(status 0)일 때만 retries번까지 다시 보낸다. 서버가 답한 오류(404 · 401 · 429 …)는 바로 던진다. */
async function sendWithRetry(retries, ...args) {
  for (let left = retries; ; left -= 1) {
    try {
      return await send(...args)
    } catch (error) {
      if (left <= 0 || error?.status !== 0) throw error
      await new Promise((resolve) => setTimeout(resolve, RETRY_WAIT_MS))
    }
  }
}

/**
 * @param {string} path '/me/overview/'처럼 /api 뒤의 경로
 * @param {{method?: string, query?: object, body?: object, auth?: boolean, timeout?: number, retries?: number}} [options]
 *   timeout: 한 번에 기다리는 시간(ms). retries: 시간 초과 · 연결 실패일 때 다시 보내는 횟수(읽기 요청에만 쓴다)
 */
export async function request(path, { method = 'GET', query, body, auth = needsAuth(path), timeout = 40000, retries = 0 } = {}) {
  if (STATIC_DEMO || (demo.on && needsAuth(path))) {
    const { demoRequest } = await import('../demo/index.js')
    return demoRequest(method, path, query, body)
  }

  // 개발 서버의 예시 데이터. 조건을 그대로 적어야 배포 빌드에서 이 분기와 예시 파일이 통째로 빠진다.
  if (import.meta.env.DEV && import.meta.env.VITE_FIXTURES === '1') {
    const { fixtureRequest } = await import('../dev/fixtures.js')
    try {
      return await fixtureRequest(method, path, query, body)
    } catch (error) {
      if (auth && error?.status === 401) unauthorizedHandler(error)
      throw error
    }
  }

  let token = null
  if (auth) {
    token = await tokenProvider()
    if (!token) {
      const error = new ApiError(normalizeError(401, null))
      unauthorizedHandler(error)
      throw error
    }
  }
  try {
    return await sendWithRetry(retries, method, `${API_BASE}${path}${buildQuery(query)}`, body, token, timeout)
  } catch (error) {
    if (auth && error instanceof ApiError && error.status === 401) unauthorizedHandler(error)
    throw error
  }
}
