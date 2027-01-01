// 로그인 상태와 API·라우터를 잇는다(main.js에서 한 번 부른다).
// - API 요청에 ID 토큰을 붙인다.
// - 개인 API가 401을 받으면 로그아웃하고 로그인 화면으로 보낸다("로그인이 풀렸어요").
// - 로그아웃하면 개인 화면에서 로그인 화면으로 옮기고, 들고 있던 내 정보를 비운다.
import { watch } from 'vue'
import { setTokenProvider, setUnauthorizedHandler } from '../api/client.js'
import { clearMe } from '../composables/useMe.js'
import { auth, getIdToken, signOut } from './auth.js'
import { setDemo } from './demo.js'

export function connectSession(router) {
  setTokenProvider(() => getIdToken())

  setUnauthorizedHandler(() => {
    if (auth.user) {
      signOut('expired').catch(() => {})
      return
    }
    const route = router.currentRoute.value
    if (!route.meta?.public) router.replace({ name: 'login', query: { next: route.fullPath, reason: 'expired' } })
  })

  return watch(
    () => auth.user?.uid ?? null,
    (uid, prev) => {
      if (uid === prev) return
      clearMe()
      if (uid) setDemo(false) // 진짜로 로그인하면 예시는 끝난다
      if (uid || !prev) return
      const route = router.currentRoute.value
      if (route.meta?.public) return
      const expired = auth.signOutReason === 'expired'
      router.replace({ name: 'login', query: expired ? { next: route.fullPath, reason: 'expired' } : {} })
    },
  )
}
