// 로그인: 댕댕워커즈 앱과 같은 Firebase 계정(Google·Apple). Firebase JS SDK(모듈형)를 쓴다.
// - 웹 설정은 시작할 때 GET /api/config/ 로 받는다(코드에 적지 않는다).
// - 세션은 SDK 기본 저장 방식(브라우저에 유지)을 그대로 쓰고, onAuthStateChanged가 화면 상태를 정한다.
// - API 요청의 토큰은 getIdToken()이 매번 받아 온다(만료가 가까우면 SDK가 새로 받는다).
import { reactive, readonly } from 'vue'
import { toApiError } from '../api/client.js'

const state = reactive({
  ready: false, // 첫 로그인 상태를 받았는가(설정을 못 받았을 때도 true)
  user: null, // { uid, name, provider }
  config: null, // /api/config/ 응답
  configError: null, // ApiError
  signOutReason: null, // 'manual' | 'expired'
})

/** 화면이 읽는 로그인 상태(읽기 전용) */
export const auth = readonly(state)

let backend = null
let starting = null
let resolveReady
let readyPromise = new Promise((resolve) => {
  resolveReady = resolve
})

function markReady() {
  if (!state.ready) state.ready = true
  resolveReady()
}

/** 첫 로그인 상태가 정해질 때까지 기다린다(라우터 가드용). */
export const whenAuthReady = () => readyPromise

function toUser(u) {
  if (!u) return null
  return {
    uid: u.uid,
    name: u.displayName || '',
    provider: u.providerData?.[0]?.providerId ?? null,
  }
}

function makeProvider(fa, providerId) {
  if (providerId === 'apple.com') {
    const p = new fa.OAuthProvider('apple.com')
    p.addScope('email')
    p.addScope('name')
    p.setCustomParameters({ locale: 'ko_KR' })
    return p
  }
  const p = new fa.GoogleAuthProvider()
  p.setCustomParameters({ prompt: 'select_account' })
  return p
}

async function createBackend(firebaseConfig) {
  // 개발 서버의 예시 데이터 모드에서는 가짜 로그인을 쓴다. 배포 빌드에서는 이 분기가 빠진다.
  if (import.meta.env.DEV && import.meta.env.VITE_FIXTURES === '1') {
    const { createFakeAuth } = await import('../dev/fixtures.js')
    return createFakeAuth()
  }
  const [{ initializeApp, getApps }, fa] = await Promise.all([import('firebase/app'), import('firebase/auth')])
  const app = getApps()[0] ?? initializeApp(firebaseConfig)
  const instance = fa.getAuth(app)
  instance.languageCode = 'ko'
  return {
    onChange: (cb) => fa.onAuthStateChanged(instance, cb),
    signIn: (providerId) => fa.signInWithPopup(instance, makeProvider(fa, providerId)),
    signOut: () => fa.signOut(instance),
    getIdToken: async (force = false) => (instance.currentUser ? instance.currentUser.getIdToken(force) : null),
  }
}

/**
 * 설정을 받고 Firebase를 띄운다. 여러 번 불러도 한 번만 돈다(실패했으면 다시 시도).
 * @param {() => Promise<object>} loadConfig GET /api/config/
 */
export function startAuth(loadConfig) {
  if (starting) return starting
  starting = (async () => {
    try {
      const config = await loadConfig()
      if (!config?.firebase?.apiKey) {
        throw toApiError({ status: 0, code: 'config_missing', message: '로그인 설정을 받지 못했어요.' })
      }
      state.config = config
      state.configError = null
      backend = await createBackend(config.firebase)
      backend.onChange((u) => {
        state.user = toUser(u)
        if (state.user) state.signOutReason = null
        markReady()
      })
    } catch (error) {
      state.configError = toApiError(error)
      starting = null // 다시 시도할 수 있게
      markReady()
    }
  })()
  return starting
}

/** 현재 사용자의 ID 토큰. 로그인 전이면 null. */
export async function getIdToken(force = false) {
  if (!backend || !state.user) return null
  return backend.getIdToken(force)
}

/** 'google.com' | 'apple.com' 팝업 로그인. 실패하면 Firebase 오류를 그대로 던진다. */
export async function signIn(providerId) {
  if (!backend) throw Object.assign(new Error('not ready'), { code: 'auth/not-ready' })
  await backend.signIn(providerId)
}

/** 로그아웃. reason은 로그인 화면에 보여 줄 안내를 고른다. */
export async function signOut(reason = 'manual') {
  state.signOutReason = reason
  if (!backend) {
    state.user = null
    return
  }
  await backend.signOut()
  state.user = null
}

/**
 * 팝업 로그인 오류 → 화면 문구. 사용자가 창을 닫은 경우는 null(아무것도 보여 주지 않음).
 * @returns {{text: string, code: string} | null}
 */
export function describeSignInError(error) {
  const code = typeof error?.code === 'string' ? error.code : ''
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
    case 'auth/user-cancelled':
      return null
    case 'auth/popup-blocked':
      return { text: '팝업이 막혔어요. 브라우저에서 이 사이트의 팝업을 허용해 주세요.', code }
    case 'auth/unauthorized-domain':
      return { text: '이 주소에서는 로그인할 수 없어요.', code }
    case 'auth/operation-not-allowed':
      return { text: '지금은 이 방법으로 로그인할 수 없어요.', code }
    case 'auth/network-request-failed':
      return { text: '인터넷 연결을 확인해 주세요.', code }
    case 'auth/account-exists-with-different-credential':
      return { text: '같은 이메일로 가입한 다른 로그인 방법이 있어요. 앱에서 쓰던 방법으로 로그인해 주세요.', code }
    case 'auth/user-disabled':
      return { text: '사용할 수 없는 계정이에요.', code }
    default:
      return { text: '로그인하지 못했어요. 잠시 뒤 다시 시도해 주세요.', code: code || 'unknown' }
  }
}

/** 테스트용: 모듈 상태를 처음으로 되돌린다. */
export function resetAuthForTests() {
  backend = null
  starting = null
  Object.assign(state, { ready: false, user: null, config: null, configError: null, signOutReason: null })
  readyPromise = new Promise((resolve) => {
    resolveReady = resolve
  })
}
