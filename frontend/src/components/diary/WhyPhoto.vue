<script setup>
// 특별한 날의 사진 한 장: 여행이면 그날 장소 그림(올해의 장면과 같은 그림), 아니면 상장 · 처음 만난 날의 분위기 그림.
import { sceneOf } from '../../lib/scene.js'
import AwardArt from './AwardArt.vue'
import SceneArt from './SceneArt.vue'

defineProps({
  day: { type: Object, required: true },
  why: { type: Object, required: true }, // lib/specialDays.js의 까닭 하나
})
</script>

<template>
  <SceneArt v-if="why.kind === 'trip'" :scene="sceneOf(day)" :seed="day.date" :portrait="day.pet.portrait" />
  <AwardArt v-else :id="why.award?.id ?? (why.buddy ? 'meet-buddy' : 'meet')" :icon="why.art" :portrait="day.pet.portrait" />
</template>
