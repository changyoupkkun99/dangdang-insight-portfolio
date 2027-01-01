<script setup>
import { computed } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import PageFrame from '../components/PageFrame.vue'
import WalkingBuddy from '../components/WalkingBuddy.vue'
import mochiWalk from '../assets/buddies/mochi-walk.png'
import { useNarrow } from '../composables/useNarrow.js'
import { useViewer } from '../composables/useViewer.js'

const route = useRoute()
const narrow = useNarrow(860)
const viewer = useViewer() // 로그인했거나 예시로 둘러보는 중
const inside = computed(() => Boolean(viewer.value))
</script>

<template>
  <PageFrame road center>
    <template #sky>
      <section class="nf">
        <div>
          <p class="nf__code">404</p>
          <h1 class="nf__title">없는 화면이에요</h1>
          <p class="nf__text">주소 <span class="mono">{{ route.fullPath }}</span>에 맞는 화면이 없어요.</p>
          <RouterLink :to="inside ? '/' : '/login'" class="btn btn--primary">{{ inside ? '내 통계로' : '로그인하러 가기' }}</RouterLink>
        </div>
        <WalkingBuddy class="nf__buddy" :walk="{ src: mochiWalk, frames: 4, ms: 1120 }" :size="narrow ? 128 : 192" />
      </section>
    </template>
  </PageFrame>
</template>

<style scoped>
.nf {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: min(620px, calc(100dvh - 220px));
  padding-top: 40px;
  text-align: center;
}
.nf p {
  margin: 0;
}
.nf .nf__code {
  font-size: 18px;
  font-weight: 800;
  color: var(--sky-ink-2);
}
.nf__title {
  margin: 0 0 6px;
  font-size: 48px;
  font-weight: 800;
  letter-spacing: -0.04em;
}
.nf .nf__text {
  color: var(--sky-ink-2);
  overflow-wrap: anywhere;
}
.nf .btn {
  margin-top: 20px;
}
.nf__buddy {
  margin-bottom: calc(192px * -0.2 + 86px);
}
@media (max-width: 860px) {
  .nf {
    padding-top: 20px;
  }
  .nf__title {
    font-size: 32px;
  }
  .nf__buddy {
    margin-bottom: calc(128px * -0.2 + 60px);
  }
}
</style>
