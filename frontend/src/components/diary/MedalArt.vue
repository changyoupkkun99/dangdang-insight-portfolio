<script setup>
// 상장 메달(20×25칸): 금 · 은 · 동 테두리 안에 상장 아이콘. 아직 못 받은 상장은 흐리게(off).
import { computed } from 'vue'
import { iconPaths, medalPaths } from '../../lib/awardArt.js'

const props = defineProps({
  art: { type: String, required: true },
  tier: { type: String, default: 'bronze' },
  size: { type: Number, default: 60 }, // 너비(px)
  off: { type: Boolean, default: false },
})
const disk = computed(() => medalPaths(props.tier))
const icon = computed(() => iconPaths(props.art))
</script>

<template>
  <svg class="medal" :class="{ 'medal--off': off }" :width="size" :height="size * 1.25" viewBox="0 0 20 25" shape-rendering="crispEdges" aria-hidden="true">
    <path v-for="p in disk" :key="p.fill" :fill="p.fill" :d="p.d" />
    <g transform="translate(4 4)"><path v-for="p in icon" :key="p.fill" :fill="p.fill" :d="p.d" /></g>
  </svg>
</template>

<style scoped>
.medal {
  display: block;
  flex: none;
}
.medal--off {
  filter: grayscale(1) contrast(0.6) brightness(1.35);
  opacity: 0.55;
}
</style>
