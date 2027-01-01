<script setup>
// 주인공(또는 그날의 펫) 얼굴: 앱의 64×64 도트 그림. 표정은 그림이 아니라 옆의 색과 글자로 보여 준다.
// 그림의 도트가 2칸씩이라 32의 배수 크기에서 또렷하다. pet을 주지 않으면 일기 주인공을 쓴다.
import { computed } from 'vue'
import { useHero } from './hero.js'

const props = defineProps({
  pet: { type: Object, default: null }, // { id, name, portrait }
  size: { type: Number, default: 64 }, // 한 변(px)
  label: { type: String, default: '' }, // 빈 글이면 꾸밈 그림
})
const hero = useHero()
const who = computed(() => props.pet ?? hero.value)
</script>

<template>
  <img class="hface" :src="who.portrait" :width="size" :height="size" :alt="label" :aria-hidden="label ? undefined : 'true'" />
</template>

<style scoped>
.hface {
  display: block;
  flex: none;
  object-fit: contain;
  image-rendering: pixelated;
}
</style>
