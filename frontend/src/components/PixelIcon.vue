<script setup>
// 메뉴에 쓰는 앱의 도트 그림 아이콘. 장식이라 이름은 옆 글자가 알려 준다.
import collection from '../assets/icons/collection.png'
import emptyMail from '../assets/icons/emptyMail.png'
import home from '../assets/icons/home.png'
import settings from '../assets/icons/settings.png'
import stats from '../assets/icons/stats.png'

const PICTURES = { collection, emptyMail, home, settings, stats }
defineProps({
  name: { type: String, required: true },
  size: { type: Number, default: 28 },
})
</script>

<template>
  <img class="icon" :src="PICTURES[name]" alt="" :style="{ width: `${size}px`, height: `${size}px` }" aria-hidden="true" />
</template>

<style scoped>
.icon {
  display: block;
  flex-shrink: 0;
  object-fit: contain;
}
</style>
