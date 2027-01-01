<script setup>
// 12×12칸 도트 아이콘(lib/awardArt.js). 옆에 글이 있는 꾸밈 그림이라 읽어 주지 않는다.
import { computed } from 'vue'
import { iconPaths } from '../../lib/awardArt.js'

const props = defineProps({
  name: { type: String, required: true },
  size: { type: Number, default: 24 }, // 12의 배수에서 또렷하다
  color: { type: String, default: null }, // 한 가지 색으로 찍을 때
})
const paths = computed(() => iconPaths(props.name, props.color))
</script>

<template>
  <svg class="pix" :width="size" :height="size" viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true">
    <path v-for="p in paths" :key="p.fill" :fill="p.fill" :d="p.d" />
  </svg>
</template>

<style scoped>
.pix {
  display: block;
  flex: none;
}
</style>
