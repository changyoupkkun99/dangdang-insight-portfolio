import { beforeEach, describe, expect, it, vi } from 'vitest'
import { authMock, fb, makeUser, resetFirebaseMock } from '../mocks/firebase.js'

vi.mock('firebase/app', async () => (await import('../mocks/firebase.js')).appMock)
vi.mock('firebase/auth', async () => (await import('../mocks/firebase.js')).authMock)

const { auth, describeSignInError, getIdToken, resetAuthForTests, signIn, signOut, startAuth, whenAuthReady } = await import(
  '../../src/lib/auth.js'
)

const CONFIG = {
  firebase: { apiKey: 'web-key', authDomain: 'example.firebaseapp.com', projectId: 'example', appId: '1:2:web:3' },
  providers: ['google.com', 'apple.com'],
  ai: { model: 'm', user_daily_limit: 5 },
  privacy_url: 'https://example.com/privacy',
}

beforeEach(() => {
  resetFirebaseMock()
  resetAuthForTests()
  vi.clearAllMocks()
})

describe('startAuth', () => {
  it('설정을 받아 Firebase를 띄우고 첫 로그인 상태를 기다린다', async () => {
    fb.user = makeUser()
    await startAuth(async () => CONFIG)
    await whenAuthReady()
    expect(auth.ready).toBe(true)
    expect(auth.user).toEqual({ uid: 'uid-1', name: '테스트 산책러', provider: 'google.com' })
    expect(auth.config.privacy_url).toBe('https://example.com/privacy')
    expect(await getIdToken()).toBe('id-token-1')
  })

  it('설정을 못 받으면 오류를 들고 준비 완료로 둔다(로그인 화면이 다시 시도)', async () => {
    await startAuth(async () => {
      throw { status: 0, code: 'network_error', message: '서버에 연결할 수 없어요.' }
    })
    await whenAuthReady()
    expect(auth.ready).toBe(true)
    expect(auth.user).toBe(null)
    expect(auth.configError.code).toBe('network_error')
    expect(authMock.getAuth).not.toHaveBeenCalled()
  })
})

describe('signIn·signOut', () => {
  it('Google은 GoogleAuthProvider, Apple은 OAuthProvider(apple.com)에 email·name', async () => {
    await startAuth(async () => CONFIG)
    await whenAuthReady()
    await signIn('google.com')
    expect(fb.lastProvider.providerId).toBe('google.com')
    expect(auth.user?.provider).toBe('google.com')

    await signIn('apple.com')
    expect(fb.lastProvider.providerId).toBe('apple.com')
    expect(fb.lastProvider.scopes).toEqual(['email', 'name'])
  })

  it('로그아웃하면 사용자와 토큰이 사라지고 이유를 남긴다', async () => {
    fb.user = makeUser()
    await startAuth(async () => CONFIG)
    await whenAuthReady()
    await signOut('expired')
    expect(auth.user).toBe(null)
    expect(auth.signOutReason).toBe('expired')
    expect(await getIdToken()).toBe(null)
  })
})

describe('describeSignInError', () => {
  it('창을 닫은 경우는 아무것도 보여 주지 않는다', () => {
    expect(describeSignInError({ code: 'auth/popup-closed-by-user' })).toBe(null)
    expect(describeSignInError({ code: 'auth/cancelled-popup-request' })).toBe(null)
  })
  it('팝업 차단은 허용 안내', () => {
    expect(describeSignInError({ code: 'auth/popup-blocked' }).text).toContain('팝업을 허용')
  })
  it('도메인·방법 오류와 그 밖의 오류는 코드를 함께 준다', () => {
    expect(describeSignInError({ code: 'auth/unauthorized-domain' })).toEqual({ text: '이 주소에서는 로그인할 수 없어요.', code: 'auth/unauthorized-domain' })
    expect(describeSignInError({ code: 'auth/operation-not-allowed' }).code).toBe('auth/operation-not-allowed')
    expect(describeSignInError({ code: 'auth/internal-error' })).toMatchObject({ code: 'auth/internal-error' })
    expect(describeSignInError(new Error('x'))).toMatchObject({ code: 'unknown' })
  })
})
