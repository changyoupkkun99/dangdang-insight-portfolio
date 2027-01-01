<script setup>
// '올해의 장면' 도트 그림(80×56칸): lib/scene.js가 지역·계절·낮밤으로 그린 배경 위에 그날 같이 걸은 펫을 땅에 세운다.
// 오른쪽 아래에는 실제로 걸은 길을 작은 도장처럼 얹는다.
// 펫 자리·방향·자세는 lib/scene.js petPlacement: AI가 목록에서 고른 값(placement)이 맞으면 그것, 아니면 시드 고정 규칙.
import { computed } from 'vue'
import { MOCHI_PORTRAIT } from '../../lib/mochi.js'
import { SCENE_FOOT, SCENE_H, SCENE_W, drawScene, petPlacement } from '../../lib/scene.js'
import { useFoot } from './foot.js'

const props = defineProps({
  scene: { type: Object, required: true }, // { theme, season, night }
  seed: { type: String, default: '' }, // 같은 날은 같은 그림이 나오게(꽃잎·별 위치)
  portrait: { type: String, default: MOCHI_PORTRAIT }, // 펫 그림(64×64 PNG, 그림이 칸 가운데, 왼쪽을 본다)
  track: { type: Array, default: () => [] },
  placement: { type: Object, default: null }, // (선택) AI가 고른 { slot, direction, pose, caption }
})

const PET = 26 // 펫 그림 한 변(칸)
const SIT = 0.86 // 앉은 자세: 발끝을 땅에 둔 채 키를 줄인다

const rects = computed(() => drawScene(props.scene, props.seed))
const pl = computed(() => petPlacement(props.scene, props.seed, props.placement))
// 발끝(x, SCENE_FOOT)을 기준으로 뒤집기(원래 왼쪽을 보니 오른쪽을 볼 때 뒤집는다)와 앉기를 한다
const pose = computed(() => {
  const { x, direction, pose: p } = pl.value
  return `translate(${x} ${SCENE_FOOT}) scale(${direction === 'right' ? -1 : 1} ${p === 'sit' ? SIT : 1})`
})

// 펫 그림의 발끝 줄을 찾아 땅에 맞춘다(foot.js)
const foot = useFoot(() => props.portrait)

// 아래 좌표는 발끝(0, 0) 기준
const petY = computed(() => -foot.value * PET)

// 걸은 길 도장(오른쪽 아래 16×16칸 안)
const stamp = computed(() => {
  const t = props.track
  if (!t || t.length < 3) return ''
  let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity
  for (const p of t) {
    minLat = Math.min(minLat, p.lat); maxLat = Math.max(maxLat, p.lat)
    minLon = Math.min(minLon, p.lon); maxLon = Math.max(maxLon, p.lon)
  }
  const k = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180)
  const s = 12 / Math.max((maxLon - minLon) * k, maxLat - minLat, 1e-6)
  return t.map((p) => `${(64 + (p.lon - minLon) * k * s).toFixed(2)},${(52 - (p.lat - minLat) * s).toFixed(2)}`).join(' ')
})
</script>

<template>
  <svg class="scene" :viewBox="`0 0 ${SCENE_W} ${SCENE_H}`" shape-rendering="crispEdges" aria-hidden="true">
    <rect v-for="(b, i) in rects" :key="i" :x="b.x" :y="b.y" :width="b.w" :height="b.h" :fill="b.fill" />
    <ellipse :cx="pl.x" :cy="SCENE_FOOT" rx="7" ry="1.4" fill="rgba(0,0,0,.2)" shape-rendering="auto" />
    <g :transform="pose" :data-slot="pl.slot" :data-pose="pl.pose" :data-direction="pl.direction">
      <g :class="{ scene__walk: pl.pose === 'walk' }">
        <image :href="portrait" :x="-PET / 2" :y="petY" :width="PET" :height="PET" class="scene__pet" />
      </g>
    </g>
    <g v-if="stamp">
      <rect x="62" y="38" width="16" height="16" rx="2" fill="rgba(255,255,255,.88)" shape-rendering="auto" />
      <polyline :points="stamp" fill="none" stroke="#202020" stroke-width="0.8" stroke-linejoin="round" stroke-linecap="round" shape-rendering="auto" />
    </g>
  </svg>
</template>

<style scoped>
.scene {
  display: block;
  width: 100%;
  height: auto;
  image-rendering: pixelated;
}
.scene__pet {
  image-rendering: pixelated;
}
/* 걷는 자세: 1칸씩 통통 */
.scene__walk {
  animation: scene-hop 0.6s steps(1) infinite;
}
@keyframes scene-hop {
  50% {
    transform: translateY(-1px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .scene__walk {
    animation: none;
  }
}
</style>
