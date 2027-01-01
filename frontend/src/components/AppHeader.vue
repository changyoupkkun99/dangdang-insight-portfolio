<script setup>
// 상단 헤더: 서비스 이름, 화면 이동, 내 이름, 로그아웃. 좁은 화면(860px 이하)의 화면 이동은 아래 탭(TabBar)이 맡는다.
// 메뉴가 다섯 개라 960px 이하에서는 간격을 줄이고, 이름은 남은 자리만큼만 쓰고 길면 …으로 줄인다.
// 하늘 위에 비친 채 떠 있다가, 아래로 내리면 흰 바탕이 깔린다.
// 예시로 둘러보는 중이면 이름 대신 로그인 버튼을 두고, 그 옆에 예시 자료라고 밝힌다(실제 값을 쓰는 파이프라인은 빼고).
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import PixelIcon from './PixelIcon.vue'
import { loadMe, useMe } from '../composables/useMe.js'
import { useViewer } from '../composables/useViewer.js'
import { auth, signOut } from '../lib/auth.js'
import { demo } from '../lib/demo.js'
import { NAV } from '../lib/nav.js'
import { STATIC_DEMO } from '../lib/site.js'
import logoUrl from '../assets/brand/insight-logo.png'

const route = useRoute()
const { me } = useMe()
const viewer = useViewer()

watch(
  viewer,
  (uid) => {
    if (uid) loadMe(uid)
  },
  { immediate: true },
)

// 내려서 본문이 머리글 밑으로 들어오면 바탕을 깐다
const stuck = ref(false)
const onScroll = () => {
  stuck.value = window.scrollY > 12
}
onMounted(() => {
  onScroll()
  window.addEventListener('scroll', onScroll, { passive: true })
})
onBeforeUnmount(() => window.removeEventListener('scroll', onScroll))

const displayName = computed(() => me.value?.display_name || auth.user?.name || '내 계정')
const signingOut = ref(false)
async function logout() {
  signingOut.value = true
  try {
    await signOut('manual')
  } finally {
    signingOut.value = false
  }
}
</script>

<template>
  <header class="header" :class="{ 'header--stuck': stuck }">
    <a href="#main" class="skip">본문으로 건너뛰기</a>
    <div class="header__inner">
      <RouterLink :to="viewer ? '/' : '/login'" class="brand" aria-label="댕댕 인사이트 처음 화면">
        <img class="brand__mark" :src="logoUrl" alt="" width="64" height="64" />
        <span class="brand__name">댕댕 인사이트</span>
      </RouterLink>

      <nav class="nav" aria-label="화면">
        <RouterLink
          v-for="item in NAV"
          :key="item.to"
          :to="item.to"
          class="nav__link"
          :class="{ 'nav__link--on': route.name === item.name }"
          :aria-current="route.name === item.name ? 'page' : undefined"
        >
          <PixelIcon class="nav__icon" :name="item.icon" :size="26" />{{ item.label }}
        </RouterLink>
      </nav>

      <div class="who">
        <p v-if="demo.on && (STATIC_DEMO || route.name !== 'pipeline')" class="demo" role="status">예시 자료<span class="demo__more">로 보는 중이에요</span><span class="sr-only">. 실제 사람의 기록이 아니에요.</span></p>
        <a v-if="STATIC_DEMO" class="btn btn--small btn--primary" href="https://github.com/changyoupkkun99/dangdang-insight">GitHub</a>
        <template v-else-if="auth.user && !demo.on">
          <span class="who__name" :title="displayName">{{ displayName }}</span>
          <button type="button" class="who__out" :disabled="signingOut" @click="logout">로그아웃</button>
        </template>
        <RouterLink
          v-else-if="auth.ready || demo.on"
          :to="{ name: 'login', query: route.meta.public ? {} : { next: route.fullPath } }"
          class="btn btn--small btn--primary"
        >
          로그인
        </RouterLink>
      </div>
    </div>
  </header>
</template>

<style scoped>
.header {
  position: sticky;
  top: 0;
  z-index: 30;
  height: var(--head);
  margin-bottom: calc(var(--head) * -1);
  color: var(--sky-ink);
  transition: background-color 0.18s ease;
}
.header--stuck {
  background: color-mix(in srgb, var(--bg) 90%, transparent);
  color: var(--ink);
  backdrop-filter: blur(14px);
}
.header__inner {
  display: grid;
  grid-template-columns: auto auto minmax(0, 1fr);
  grid-template-areas: 'brand nav who';
  align-items: center;
  gap: 28px;
  max-width: calc(var(--content) + 56px);
  height: 100%;
  margin: 0 auto;
  padding: 0 28px;
}
.skip {
  position: absolute;
  left: 12px;
  top: 12px;
  transform: translateY(-80px);
  padding: 6px 12px;
  border-radius: 999px;
  background: var(--ink);
  color: #fff;
  font-size: 14px;
  text-decoration: none;
}
.skip:focus {
  transform: none;
}
.brand {
  grid-area: brand;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  text-decoration: none;
  color: inherit;
}
.brand__mark {
  display: block;
  object-fit: contain;
  width: 64px;
  height: 64px;
  margin-left: -4px;
}
.brand__name {
  font-size: 21px;
  font-weight: 800;
  letter-spacing: -0.03em;
  white-space: nowrap;
}
/* 이동 메뉴: 하늘이 비치는 흰 알약 안에서 지금 화면만 검정 */
.nav {
  grid-area: nav;
  justify-self: start;
  display: flex;
  gap: 2px;
  min-width: 0;
  padding: 5px;
  border-radius: 999px;
  background: var(--glass);
}
.header--stuck .nav {
  background: var(--card);
}
.nav__link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 38px;
  padding: 0 18px;
  border-radius: 999px;
  color: #3d4047;
  font-size: 15px;
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
  transition: background-color 0.15s ease, color 0.15s ease;
  gap: 7px;
}
.nav__link:hover {
  background: var(--glass-hover);
  color: var(--ink);
}
.nav__link--on,
.nav__link--on:hover {
  background: var(--ink);
  color: #fff;
}
.who {
  grid-area: who;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  min-width: 0;
}
.who__name {
  min-width: 0;
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 15px;
  font-weight: 700;
}
.who__out {
  flex: none;
  height: 36px;
  padding: 0 10px;
  border-radius: 999px;
  background: none;
  color: inherit;
  font-size: 14px;
  cursor: pointer;
  white-space: nowrap;
}
.who__out:hover {
  background: var(--glass-hover);
  color: var(--ink);
}
.nav__icon {
  margin-left: -5px;
}
.demo {
  margin: 0;
  padding: 7px 14px;
  border-radius: 999px;
  background: var(--glass);
  color: var(--ink);
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
}
.header--stuck .demo {
  background: var(--chip);
}
/* 메뉴와 겹치지 않게 '예시 자료'까지만 */
@media (max-width: 1200px) {
  .demo__more {
    display: none;
  }
}
/* 아래 탭으로 바뀌기 전의 좁은 창: 메뉴 다섯 개와 이름이 겹치지 않게 간격을 줄인다 */
@media (max-width: 1100px) {
  .header__inner {
    gap: 16px;
    padding: 0 20px;
  }
  .brand__mark {
    width: 48px;
    height: 48px;
  }
  .brand__name {
    font-size: 18px;
  }
  .nav__link {
    padding: 0 12px;
  }
  .nav__icon {
    display: none;
  }
}
@media (max-width: 860px) {
  .header__inner {
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: 'brand who';
    gap: 12px;
    padding: 0 16px;
  }
  .demo {
    padding: 6px 12px;
    font-size: 13px;
  }
  .brand__mark {
    width: 44px;
    height: 44px;
  }
  .brand__name {
    font-size: 18px;
  }
  .nav {
    display: none;
  }
  .who__name {
    max-width: 110px;
    font-size: 14px;
  }
  .who__out {
    margin-right: -8px;
    padding: 0 8px;
    font-size: 13px;
  }
}
</style>
