<script setup>
// 앱의 걷기 프레임을 그대로 재생하는 도트 친구. walk = { src: 가로로 이어 붙인 띠 그림, frames: 장수, ms: 한 바퀴 }.
// 걷기 그림이 없으면 멈춘 그림(portrait)을 쓰고, 움직임 줄이기 설정이면 첫 장에서 멈춘다.
import { computed } from 'vue'

const props = defineProps({
  walk: { type: Object, default: null },
  portrait: { type: String, default: '' },
  size: { type: Number, default: 64 }, // 64의 정수배로만 키운다
  alt: { type: String, default: '' },
})
const walks = computed(() => Boolean(props.walk?.src) && props.walk.frames >= 2 && props.walk.ms > 0)
const style = computed(() => ({
  width: `${props.size}px`,
  height: `${props.size}px`,
  backgroundImage: `url("${props.walk.src}")`,
  backgroundSize: `${props.size * props.walk.frames}px ${props.size}px`,
  animationDuration: `${props.walk.ms}ms`,
  animationTimingFunction: `steps(${props.walk.frames})`,
  '--strip': `${-props.size * props.walk.frames}px`,
}))
</script>

<template>
  <span v-if="walks" class="walking pixel" :style="style" :role="alt ? 'img' : undefined" :aria-label="alt || undefined" :aria-hidden="alt ? undefined : 'true'" />
  <img v-else-if="portrait" class="walking__still pixel" :src="portrait" :width="size" :height="size" :alt="alt" decoding="async" />
  <span v-else class="walking__none" :style="{ height: `${size}px` }" aria-hidden="true">?</span>
</template>

<style scoped>
.walking {
  display: block;
  background-repeat: no-repeat;
  animation-name: walk;
  animation-iteration-count: infinite;
}
@keyframes walk {
  from {
    background-position-x: 0;
  }
  to {
    background-position-x: var(--strip);
  }
}
.walking__still {
  display: block;
}
.walking__none {
  display: grid;
  place-items: center;
  font-size: 24px;
  font-weight: 800;
  color: var(--ink-4);
}
@media (prefers-reduced-motion: reduce) {
  .walking {
    animation: none;
  }
}
</style>
