import { createRouter, createWebHistory } from 'vue-router'
import { auth, whenAuthReady } from './lib/auth.js'
import { demo } from './lib/demo.js'
import { STATIC_DEMO } from './lib/site.js'

// Django가 dist를 / 에서 서빙하므로 history 모드, base는 '/'. 체험판은 빌드할 때 정한 폴더를 base로 쓴다.
// public이 아닌 화면은 로그인하지 않았으면 /login?next=… 로 보낸다.

export const routes = [
  { path: '/login', name: 'login', component: () => import('./views/LoginView.vue'), meta: { title: '로그인', public: true, bare: true } },
  { path: '/', name: 'home', component: () => import('./views/HomeView.vue'), meta: { title: '내 통계' } },
  { path: '/search', name: 'search', component: () => import('./views/SearchView.vue'), meta: { title: '기록 검색' } },
  { path: '/diary', name: 'diary', component: () => import('./views/WalkDiaryView.vue'), meta: { title: '산책 일기' } },
  { path: '/ask', name: 'ask', component: () => import('./views/AskView.vue'), meta: { title: 'AI 채팅' } },
  { path: '/pipeline', name: 'pipeline', component: () => import('./views/PipelineView.vue'), meta: { title: '파이프라인', public: true } },
  { path: '/:pathMatch(.*)*', name: 'not-found', component: () => import('./views/NotFoundView.vue'), meta: { title: '없는 화면', public: true } },
]

/** 로그인 뒤 돌아갈 주소. 같은 사이트 안의 경로만 받는다(//evil.com, /login 등은 '/'). */
export function safeNext(next) {
  const value = Array.isArray(next) ? next[0] : next
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return '/'
  if (value === '/login' || value.startsWith('/login?') || value.startsWith('/login/')) return '/'
  return value
}

/** 로그인 가드. 첫 로그인 상태가 정해질 때까지 기다린 뒤 판단한다. */
export async function authGuard(to) {
  if (STATIC_DEMO) return to.name === 'login' ? '/' : true // 체험판에는 로그인이 없다
  if (to.meta?.public && to.name !== 'login') return true
  if (demo.on && to.name !== 'login') return true // 예시로 둘러보는 중에는 로그인이 필요 없다
  await whenAuthReady()
  const signedIn = Boolean(auth.user)
  if (to.name === 'login') return signedIn ? safeNext(to.query.next) : true
  if (!signedIn) return { name: 'login', query: to.fullPath !== '/' ? { next: to.fullPath } : {} }
  return true
}

export function createAppRouter(history = createWebHistory(import.meta.env.BASE_URL)) {
  const r = createRouter({
    history,
    routes,
    scrollBehavior: (to, from, saved) => saved ?? (to.path === from.path ? false : { top: 0 }),
  })
  r.beforeEach(authGuard)
  r.afterEach((to) => {
    if (typeof document !== 'undefined') {
      document.title = to.meta?.title ? `${to.meta.title} · 댕댕 인사이트` : '댕댕 인사이트'
    }
  })
  return r
}
