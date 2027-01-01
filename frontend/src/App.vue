<script setup>
import { ref, watch } from 'vue'
import { RouterView, useRouter } from 'vue-router'
import AppHeader from './components/AppHeader.vue'
import TabBar from './components/TabBar.vue'
import { useViewer } from './composables/useViewer.js'
import { forgetWalker } from './lib/sky.js'

// 첫 화면이 정해질 때까지(로그인 상태 확인) 작은 준비 표시를 둔다.
const router = useRouter()
const booted = ref(false)
router.isReady().finally(() => {
  booted.value = true
})

// 로그아웃하거나 사람이 바뀌면 앞사람의 하늘을 남기지 않는다
watch(useViewer(), (now, before) => {
  if (before && now !== before) forgetWalker()
})
</script>

<template>
  <div v-if="!booted" class="boot" role="status"><span class="spinner" aria-hidden="true" />불러오는 중이에요.</div>
  <RouterView v-else-if="$route.meta.bare" />
  <div v-else class="shell">
    <AppHeader />
    <main id="main" class="shell__main" tabindex="-1">
      <RouterView v-slot="{ Component, route }">
        <Transition name="page" mode="out-in" :duration="{ enter: 220, leave: 120 }">
          <component :is="Component" :key="route.path" />
        </Transition>
      </RouterView>
    </main>
    <TabBar />
  </div>
</template>

<style scoped>
.shell {
  min-height: 100vh;
}
.shell__main:focus {
  outline: none;
}
.boot {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 100vh;
  color: var(--ink-2);
}
/* 하늘은 그대로 두고 그 위의 글과 종이 위의 카드만 스민다 */
.page-enter-active :deep(.frame__in),
.page-enter-active :deep(.page) {
  transition: opacity 0.2s ease, transform 0.2s ease;
}
.page-leave-active :deep(.frame__in),
.page-leave-active :deep(.page) {
  transition: opacity 0.12s ease;
}
.page-enter-from :deep(.frame__in),
.page-enter-from :deep(.page) {
  opacity: 0;
  transform: translateY(6px);
}
.page-leave-to :deep(.frame__in),
.page-leave-to :deep(.page) {
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .page-enter-active :deep(.frame__in),
  .page-enter-active :deep(.page),
  .page-leave-active :deep(.frame__in),
  .page-leave-active :deep(.page) {
    transition: none;
  }
}
</style>
