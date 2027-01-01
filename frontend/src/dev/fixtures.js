// 개발 서버 전용 가짜 로그인과 상황별 응답(VITE_FIXTURES=1 npm run dev). 자료는 예시로 둘러보기(src/demo)와 같다.
// client.js·auth.js가 `import.meta.env.DEV && VITE_FIXTURES === '1'` 조건 안에서만 불러오므로 배포 빌드에는 들어가지 않는다.
// 주소에 ?fx=<상황>을 붙이면 상황을 바꾼다(탭을 닫기 전까지 기억): default · nopeers · stale · nodata · resting · buddy-empty ·
// buddy-unavailable · signedout · popup-blocked · expired · ai · ai-limit · nomate
import { ApiError } from '../api/client.js'
import { askIn, kstToday, makeBuddies, makeOverview, makePets, makeRecords, searchIn } from '../demo/data.js'
import { makePipeline } from '../demo/pipeline.js'

function scenario() {
  if (typeof window === 'undefined') return 'default'
  const fromUrl = new URLSearchParams(window.location.search).get('fx')
  if (fromUrl) window.sessionStorage.setItem('fx', fromUrl)
  return window.sessionStorage.getItem('fx') || 'default'
}
const delay = (ms) => new Promise((r) => setTimeout(r, ms))
const fail = (status, code, message) => {
  throw new ApiError({ status, code, message })
}

const today = kstToday()
const RECORDS = makeRecords(today)

function overview(fx) {
  const ov = makeOverview(RECORDS, { peers: fx !== 'nopeers' })
  if (fx === 'nomate') ov.soulmate = null
  if (fx === 'resting') { ov.resting = true; ov.me.streak_days = 0 }
  return ov
}
function buddies(fx) {
  if (fx === 'buddy-empty') return { status: 'empty', since: null, buddies: [] }
  if (fx === 'buddy-unavailable') return { status: 'unavailable', since: null, buddies: [] }
  return makeBuddies(today)
}

let remaining = 5
let expiredOnce = false

export async function fixtureRequest(method, path, query, body) {
  const fx = scenario()
  await delay(250)
  if (path === '/config/') {
    return {
      firebase: { apiKey: 'fixture-api-key', authDomain: 'fixture.local', projectId: 'fixture', appId: 'fixture' },
      providers: ['google.com', 'apple.com'],
      ai: { model: 'claude-sonnet-5-5', user_daily_limit: 5 },
      diary_ai: true,
      privacy_url: 'https://undernation.github.io/',
    }
  }
  if (path === '/health/') return { status: 'ok', db: 'ok' }
  if (path === '/pipeline/status/') return makePipeline(today)

  if (path.startsWith('/me')) {
    if (fx === 'expired' && !expiredOnce && path === '/me/overview/') {
      expiredOnce = true
      fail(401, 'unauthorized', '로그인이 필요해요.')
    }
    if (path === '/me/') {
      return {
        provider: 'google.com',
        display_name: '산책하는 희망',
        has_data: fx !== 'nodata' && fx !== 'stale',
        sync: { stale: fx === 'stale', reason: fx === 'stale' ? 'old' : null, last_sync_at: new Date(Date.now() - (fx === 'stale' ? 7 : 0.1) * 3600000).toISOString() },
        ai_available: fx.startsWith('ai'),
        ai_remaining: fx === 'ai-limit' ? 0 : remaining,
      }
    }
    if (fx === 'stale') fail(503, 'sync_stale', '계정 동기화가 멈춰 있어 잠시 개인 통계를 보여 드릴 수 없어요.')
    if (fx === 'nodata') fail(404, 'not_found', '이 계정의 걸음 기록이 아직 없어요. 댕댕워커즈 앱에서 걸음을 올린 뒤 다시 와 주세요.')
    if (path === '/me/overview/') return overview(fx)
    if (path === '/me/buddies/') return buddies(fx)
    if (path === '/me/summary/' && method === 'POST') {
      await delay(1800)
      const { summary } = overview(fx).latest_summary
      remaining = Math.max(0, remaining - 1)
      return { source: 'ai', summary: { ...summary, headline: '저녁에 강한 산책러' }, note: null, remaining, created_at: new Date().toISOString(), model: 'claude-sonnet-5-5' }
    }
    if (path === '/me/pets/') return makePets(RECORDS, makeBuddies(today))
    if (path === '/me/search/') return searchIn(RECORDS, today, query)
    if (path === '/me/ask/' && method === 'POST') {
      await delay(600)
      return askIn(RECORDS, today, overview(fx), String(body?.question ?? ''), body?.history ?? [])
    }
  }
  fail(404, 'not_found', '요청한 API 경로가 없어요.')
}

// 가짜 로그인: 처음에는 로그인된 상태(?fx=signedout이면 로그아웃 상태). 로그아웃하면 탭을 닫을 때까지 기억한다.
export function createFakeAuth() {
  const listeners = new Set()
  const store = window.sessionStorage
  const make = (providerId) => ({ uid: 'fixture-user', displayName: '산책하는 희망', providerData: [{ providerId }] })
  let user = scenario() === 'signedout' || store.getItem('fx_signed_out') === '1' ? null : make('google.com')
  const emit = () => listeners.forEach((cb) => cb(user))
  return {
    onChange(cb) {
      listeners.add(cb)
      setTimeout(() => cb(user), 120)
      return () => listeners.delete(cb)
    },
    async signIn(providerId) {
      await delay(600)
      if (scenario() === 'popup-blocked') throw Object.assign(new Error('blocked'), { code: 'auth/popup-blocked' })
      store.removeItem('fx_signed_out')
      user = make(providerId)
      emit()
    },
    async signOut() {
      store.setItem('fx_signed_out', '1')
      user = null
      emit()
    },
    async getIdToken() {
      return user ? 'fixture-token' : null
    },
  }
}

export { overview as fixtureOverview, buddies as fixtureBuddies }
