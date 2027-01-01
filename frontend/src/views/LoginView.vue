<script setup>
// 로그인: 댕댕워커즈 앱과 같은 Firebase 계정(Google·Apple). 팝업으로 로그인한다.
// 앱을 쓰지 않는 사람은 만들어 둔 예시 기록으로 모든 화면을 둘러볼 수 있다(lib/demo.js).
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { getConfig } from '../api/index.js'
import { auth, describeSignInError, signIn, startAuth } from '../lib/auth.js'
import { setDemo } from '../lib/demo.js'
import { errorDetail } from '../lib/errors.js'
import logoUrl from '../assets/brand/insight-logo.png'
import SkyScene from '../components/SkyScene.vue'
import WalkingBuddy from '../components/WalkingBuddy.vue'
import carrotWalk from '../assets/buddies/carrot-walk.png'
import haruWalk from '../assets/buddies/haru-walk.png'
import mochiWalk from '../assets/buddies/mochi-walk.png'
import { useNarrow } from '../composables/useNarrow.js'
import { safeNext } from '../router.js'

const route = useRoute()
const router = useRouter()
const narrow = useNarrow(860)

// 길 위를 걷는 앱 친구들
const WALKS = [
  { key: 'mochi', src: mochiWalk, frames: 4, ms: 1120 },
  { key: 'haru', src: haruWalk, frames: 8, ms: 1040 },
  { key: 'carrot', src: carrotWalk, frames: 8, ms: 880 },
]
const busy = ref('') // 누른 로그인 방법
const failure = ref(null) // { text, code }

const providers = computed(() => {
  const list = auth.config?.providers
  return Array.isArray(list) ? list.filter((p) => p === 'google.com' || p === 'apple.com') : ['google.com', 'apple.com']
})
const privacyUrl = computed(() => {
  const url = auth.config?.privacy_url
  return typeof url === 'string' && /^https?:\/\//.test(url) ? url : ''
})
const expired = computed(() => route.query.reason === 'expired')

// 로그인되면(팝업 완료 또는 이미 로그인) 가려던 화면으로
watch(
  () => auth.user,
  (user) => {
    if (user) router.replace(safeNext(route.query.next))
  },
)

async function login(providerId) {
  if (busy.value) return
  busy.value = providerId
  failure.value = null
  try {
    await signIn(providerId)
  } catch (error) {
    failure.value = describeSignInError(error)
  } finally {
    busy.value = ''
  }
}

function lookAround() {
  setDemo(true)
  router.push(safeNext(route.query.next))
}

const retrying = ref(false)
async function retryConfig() {
  retrying.value = true
  await startAuth(getConfig)
  retrying.value = false
}
</script>

<template>
  <main class="login" id="main">
    <SkyScene road />
    <div class="login__walk" aria-hidden="true">
      <WalkingBuddy v-for="(w, i) in WALKS" :key="w.key" :walk="w" :size="i === 0 ? (narrow ? 128 : 192) : narrow ? 64 : 128" />
    </div>
    <div class="login__in">
      <div class="login__brand">
        <img class="login__logo" :src="logoUrl" alt="" :width="narrow ? 96 : 128" :height="narrow ? 96 : 128" />
        <h1 class="login__title">댕댕 인사이트</h1>
        <p class="login__lead">댕댕워커즈와 같은 계정으로<br />내 걸음을 더 깊이 들여다봐요.</p>
      </div>
      <div class="login__body">
        <p v-if="expired && !auth.user" class="login__info" role="status">로그인이 풀렸어요. 다시 로그인해 주세요.</p>

        <div v-if="!auth.ready" class="login__wait" role="status"><span class="spinner" aria-hidden="true" />준비하는 중이에요.</div>

        <div v-else-if="auth.configError" class="login__error" role="alert">
          <p>{{ auth.configError.message }}</p>
          <p class="login__code">{{ errorDetail(auth.configError) }}</p>
          <button type="button" class="btn btn--small" :disabled="retrying" @click="retryConfig">다시 시도</button>
        </div>

        <div v-else class="login__buttons">
          <button
            v-if="providers.includes('google.com')"
            type="button"
            class="sso sso--google"
            :disabled="Boolean(busy)"
            :aria-busy="busy === 'google.com'"
            @click="login('google.com')"
          >
            <span v-if="busy === 'google.com'" class="spinner" aria-hidden="true" />
            <svg v-else class="sso__icon" viewBox="0 0 48 48" aria-hidden="true">
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
            </svg>
            Google로 로그인
          </button>
          <button
            v-if="providers.includes('apple.com')"
            type="button"
            class="sso sso--apple"
            :disabled="Boolean(busy)"
            :aria-busy="busy === 'apple.com'"
            @click="login('apple.com')"
          >
            <span v-if="busy === 'apple.com'" class="spinner spinner--light" aria-hidden="true" />
            <svg v-else class="sso__icon" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#fff"
                d="M16.37 12.6c-.02-2.33 1.9-3.45 1.99-3.5-1.08-1.59-2.77-1.8-3.37-1.83-1.43-.15-2.8.84-3.53.84-.73 0-1.85-.82-3.04-.8-1.56.02-3 .91-3.8 2.31-1.62 2.81-.41 6.97 1.17 9.25.77 1.12 1.69 2.37 2.9 2.33 1.16-.05 1.6-.75 3.01-.75 1.4 0 1.8.75 3.03.73 1.25-.02 2.04-1.14 2.81-2.26.88-1.3 1.25-2.55 1.27-2.62-.03-.01-2.43-.93-2.44-3.7zM14.06 5.75c.64-.78 1.08-1.86.96-2.94-.93.04-2.05.62-2.71 1.4-.6.69-1.12 1.79-.98 2.85 1.04.08 2.09-.53 2.73-1.31z"
              />
            </svg>
            Apple로 로그인
          </button>
          <p v-if="failure" class="login__fail" role="alert">
            {{ failure.text }} <span class="login__code">{{ failure.code }}</span>
          </p>
        </div>

        <button type="button" class="login__demo" @click="lookAround">로그인 없이 예시로 둘러보기</button>

        <nav class="login__links" aria-label="그 밖의 링크">
          <a v-if="privacyUrl" :href="privacyUrl" target="_blank" rel="noopener noreferrer">개인정보처리방침</a>
          <RouterLink to="/pipeline">파이프라인 상태</RouterLink>
        </nav>
      </div>
    </div>
  </main>
</template>

<style scoped>
.login {
  --road-b: 72px;
  --land: 200px;
  position: relative;
  z-index: 0;
  min-height: 100vh;
  min-height: 100dvh;
  color: var(--sky-ink);
  overflow: hidden;
}
.login__in {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 420px;
  align-items: center;
  gap: 48px;
  max-width: 1120px;
  min-height: calc(100dvh - 250px);
  margin: 0 auto;
  padding: 40px 28px 24px;
}
.login__logo {
  display: block;
  margin: 0 0 10px -10px;
}
.login__title {
  margin: 0;
  font-size: 64px;
  font-weight: 800;
  line-height: 1.15;
  letter-spacing: -0.045em;
}
.login__lead {
  margin: 14px 0 0;
  color: var(--sky-ink-2);
  font-size: 21px;
  line-height: 1.6;
}
.login__body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 28px;
  border-radius: 32px;
  background: var(--card);
  color: var(--ink);
}
/* 길 위에서 걷는 친구들. 발은 그림 높이의 80%쯤이라 그만큼 내린다. */
.login__walk {
  position: absolute;
  bottom: var(--road-b);
  left: max(28px, calc(50% - 560px));
  display: flex;
  align-items: flex-end;
  gap: 40px;
  margin-bottom: -36px;
}
.login__walk > :nth-child(n + 2) {
  margin-bottom: 13px;
}
.login__info {
  margin: 0;
  padding: 12px 16px;
  border-radius: 16px;
  background: var(--warn-soft);
  color: var(--warn);
  font-size: 15px;
  font-weight: 600;
}
.login__wait {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 124px;
  color: var(--ink-2);
}
.login__buttons {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.sso {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  height: 56px;
  padding: 0 20px;
  border-radius: 999px;
  font-size: 18px;
  font-weight: 600;
  cursor: pointer;
  transition: transform 0.08s ease, background-color 0.15s ease;
}
.sso:active:not(:disabled) {
  transform: scale(0.99);
}
.sso:disabled {
  opacity: 0.6;
  cursor: default;
}
.sso__icon {
  width: 22px;
  height: 22px;
  flex-shrink: 0;
}
.sso--google {
  background: var(--chip);
  color: #1f1f1f;
}
.sso--google:hover:not(:disabled) {
  background: var(--chip-hover);
}
.sso--apple {
  background: #000000;
  color: #ffffff;
}
.sso--apple:hover:not(:disabled) {
  background: #2b2b2b;
}
.login__demo {
  height: 52px;
  border-radius: 999px;
  background: none;
  font-size: 16px;
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 4px;
  cursor: pointer;
}
.login__demo:hover {
  background: var(--inset);
}
.login__fail,
.login__error p {
  margin: 0;
  font-size: 15px;
}
.login__error {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
}
.login__code {
  font-size: 13px;
  color: var(--ink-3);
  font-variant-numeric: tabular-nums;
}
.login__links {
  display: flex;
  justify-content: center;
  gap: 20px;
  font-size: 15px;
}
.login__links a {
  color: var(--ink-2);
  text-decoration: none;
}
.login__links a:hover {
  color: var(--ink);
  text-decoration: underline;
  text-underline-offset: 3px;
}
@media (max-width: 860px) {
  .login {
    --road-b: 28px;
    --land: 104px;
  }
  .login__in {
    grid-template-columns: minmax(0, 440px);
    justify-content: center;
    align-content: center;
    gap: 22px;
    min-height: calc(100dvh - 130px);
    padding: 24px 16px 12px;
  }
  .login__brand {
    text-align: center;
  }
  .login__logo {
    margin: 0 auto 4px;
  }
  .login__title {
    font-size: 38px;
  }
  .login__lead {
    margin-top: 6px;
    font-size: 17px;
  }
  .login__body {
    padding: 18px;
    border-radius: 28px;
  }
  .login__walk {
    left: 50%;
    gap: 14px;
    margin-bottom: -24px;
    transform: translateX(-50%);
  }
  .login__walk > :nth-child(n + 2) {
    margin-bottom: 13px;
  }
  .login__wait,
  .login__links {
    justify-content: center;
  }
  .login__error {
    align-items: center;
  }
  .sso {
    height: 54px;
    font-size: 17px;
  }
}
</style>
