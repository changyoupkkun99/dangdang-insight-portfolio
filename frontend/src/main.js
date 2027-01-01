import { createApp } from 'vue'
import App from './App.vue'
import { getConfig } from './api/index.js'
import { startAuth } from './lib/auth.js'
import { STATIC_DEMO } from './lib/site.js'
import { connectSession } from './lib/session.js'
import { startSky } from './lib/sky.js'
import { createAppRouter } from './router.js'
import './styles/base.css'
import './styles/dotfont.css'

// 화면을 열어 둔 채 새 버전이 배포되면 옛 조각을 받지 못한다. 한 번만 새로 고친다.
window.addEventListener('vite:preloadError', (event) => {
  const last = Number(sessionStorage.getItem('reloaded-at') || 0)
  if (Date.now() - last < 60000) return
  sessionStorage.setItem('reloaded-at', String(Date.now()))
  event.preventDefault()
  window.location.reload()
})

startSky()
const router = createAppRouter()
connectSession(router)
if (!STATIC_DEMO) startAuth(getConfig) // 체험판에는 로그인이 없다

createApp(App).use(router).mount('#app')
