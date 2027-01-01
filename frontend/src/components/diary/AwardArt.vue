<script setup>
// 상장 · 처음 만난 날의 사진(80×56칸): 상마다 다른 하늘과 상징, 시상대 위에 그날의 펫. 분위기 그림이고 실제 장소가 아니다.
import { computed } from 'vue'
import { PHOTO_H, PHOTO_PET, PHOTO_W, photoPaths } from '../../lib/awardArt.js'
import { MOCHI_PORTRAIT } from '../../lib/mochi.js'
import { useFoot } from './foot.js'

const props = defineProps({
  id: { type: String, required: true }, // 상장 id 또는 'meet' · 'meet-buddy'
  icon: { type: String, required: true }, // 받침대 위 상징
  portrait: { type: String, default: MOCHI_PORTRAIT },
})
const paths = computed(() => photoPaths(props.id, props.icon))
const foot = useFoot(() => props.portrait)
const P = PHOTO_PET
</script>

<template>
  <svg class="photo" :viewBox="`0 0 ${PHOTO_W} ${PHOTO_H}`" shape-rendering="crispEdges" aria-hidden="true">
    <path v-for="p in paths" :key="p.fill" :fill="p.fill" :d="p.d" />
    <ellipse :cx="P.x" :cy="P.foot" rx="8" ry="1.3" fill="rgba(0,0,0,.2)" shape-rendering="auto" />
    <!-- 앱 펫 그림은 왼쪽을 본다: 상징이 있는 오른쪽을 보게 뒤집는다 -->
    <g :transform="`translate(${P.x} ${P.foot}) scale(-1 1)`">
      <image :href="portrait" :x="-P.size / 2" :y="-P.size * foot" :width="P.size" :height="P.size" class="photo__pet" />
    </g>
  </svg>
</template>

<style scoped>
.photo {
  display: block;
  width: 100%;
  height: auto;
}
.photo__pet {
  image-rendering: pixelated;
}
</style>
