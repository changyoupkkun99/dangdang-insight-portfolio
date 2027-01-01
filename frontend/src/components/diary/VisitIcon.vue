<script setup>
// 방문한 곳의 종류 아이콘(9×9 도트). 글 목록과 걸은 길 그림에서 같이 쓴다.
import { computed } from 'vue'
import { ICON_SIZE, VISIT_LABEL, iconRects } from '../../lib/visitIcons.js'

const props = defineProps({
  kind: { type: String, default: 'pin' },
  size: { type: Number, default: 18 }, // 화면 크기(px)
  label: { type: String, default: null }, // 읽어 줄 이름. 빈 문자열이면 꾸밈으로 숨긴다
})
const rects = computed(() => iconRects(props.kind))
const name = computed(() => props.label ?? VISIT_LABEL[props.kind] ?? '')
</script>

<template>
  <svg
    class="vicon"
    :width="size"
    :height="size"
    :viewBox="`0 0 ${ICON_SIZE} ${ICON_SIZE}`"
    shape-rendering="crispEdges"
    :role="name ? 'img' : undefined"
    :aria-label="name || undefined"
    :aria-hidden="name ? undefined : 'true'"
  >
    <rect v-for="(r, i) in rects" :key="i" :x="r.x" :y="r.y" :width="r.w" height="1" :fill="r.fill" />
  </svg>
</template>

<style scoped>
.vicon {
  display: inline-block;
  flex: none;
  vertical-align: middle;
}
</style>
