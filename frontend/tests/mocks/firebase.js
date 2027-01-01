// firebase/app·firebase/auth 대역. 테스트가 fb.user와 fb.signInError로 상황을 정한다.
import { vi } from 'vitest'

export const fb = {
  user: null,
  listeners: new Set(),
  signInError: null,
  lastProvider: null,
}

export function makeUser(overrides = {}) {
  return {
    uid: 'uid-1',
    displayName: '테스트 산책러',
    providerData: [{ providerId: 'google.com' }],
    getIdToken: vi.fn(async () => 'id-token-1'),
    ...overrides,
  }
}

export function resetFirebaseMock() {
  fb.user = null
  fb.listeners.clear()
  fb.signInError = null
  fb.lastProvider = null
}

const emit = () => fb.listeners.forEach((cb) => cb(fb.user))

class GoogleAuthProvider {
  constructor() {
    this.providerId = 'google.com'
    this.params = null
  }
  setCustomParameters(p) {
    this.params = p
  }
}

class OAuthProvider {
  constructor(providerId) {
    this.providerId = providerId
    this.scopes = []
    this.params = null
  }
  addScope(scope) {
    this.scopes.push(scope)
  }
  setCustomParameters(p) {
    this.params = p
  }
}

export const appMock = {
  initializeApp: vi.fn(() => ({ name: '[DEFAULT]' })),
  getApps: vi.fn(() => []),
}

export const authMock = {
  getAuth: vi.fn(() => ({
    languageCode: null,
    get currentUser() {
      return fb.user
    },
  })),
  onAuthStateChanged: vi.fn((auth, cb) => {
    fb.listeners.add(cb)
    queueMicrotask(() => cb(fb.user))
    return () => fb.listeners.delete(cb)
  }),
  signInWithPopup: vi.fn(async (auth, provider) => {
    fb.lastProvider = provider
    if (fb.signInError) throw fb.signInError
    fb.user = makeUser({ providerData: [{ providerId: provider.providerId }] })
    emit()
    return { user: fb.user }
  }),
  signOut: vi.fn(async () => {
    fb.user = null
    emit()
  }),
  GoogleAuthProvider,
  OAuthProvider,
}
