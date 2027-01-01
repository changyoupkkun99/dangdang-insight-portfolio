<script setup>
// 휴대폰 아래쪽 탭. 엄지가 닿는 자리에 다섯 화면을 둔다(넓은 화면에서는 위 메뉴를 쓴다).
import { RouterLink, useRoute } from 'vue-router'
import { NAV } from '../lib/nav.js'
import PixelIcon from './PixelIcon.vue'

const route = useRoute()
</script>

<template>
  <nav class="tabs" aria-label="화면 이동">
    <RouterLink
      v-for="item in NAV"
      :key="item.to"
      :to="item.to"
      class="tabs__item"
      :class="{ 'tabs__item--on': route.name === item.name }"
      :aria-current="route.name === item.name ? 'page' : undefined"
    >
      <PixelIcon class="tabs__icon" :name="item.icon" :size="26" />
      <span>{{ item.short }}</span>
    </RouterLink>
  </nav>
</template>

<style scoped>
.tabs {
  display: none;
}
@media (max-width: 860px) {
  .tabs {
    position: fixed;
    z-index: 40;
    right: 12px;
    bottom: calc(10px + env(safe-area-inset-bottom, 0px));
    left: 12px;
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 2px;
    padding: 6px;
    border-radius: 26px;
    background: var(--card);
    box-shadow: 0 6px 24px rgba(32, 36, 48, 0.14);
  }
  .tabs__item {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    height: 52px;
    border-radius: 20px;
    color: var(--ink-3);
    font-size: 12px;
    font-weight: 600;
    letter-spacing: -0.02em;
    text-decoration: none;
  }
  /* 앱의 탭처럼 고른 것만 그림에 색이 켜진다 */
  .tabs__item:not(.tabs__item--on) .tabs__icon {
    filter: grayscale(1);
    opacity: 0.5;
  }
  .tabs__item--on {
    background: var(--chip);
    color: var(--ink);
    font-weight: 800;
  }
}
</style>
