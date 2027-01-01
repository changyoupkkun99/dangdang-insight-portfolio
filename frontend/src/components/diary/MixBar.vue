<script setup>
// 앱 · 구글 날짜 띠(파일을 같이 열었을 때): 날마다 어느 기록이 있는지. 기간이 길면 주나 달마다 한 칸
import { computed } from 'vue'
import { sourceStrip } from '../../lib/diary.js'

const props = defineProps({
  days: { type: Array, required: true },
  review: { type: Object, required: true },
})
const strip = computed(() => sourceStrip(props.days))
const UNIT = { day: '한 칸이 하루예요', week: '한 칸이 한 주예요', month: '한 칸이 한 달이에요' }
const kind = (c) => (c.app && c.google ? 'both' : c.app ? 'app' : c.google ? 'google' : 'none')
</script>

<template>
  <div class="mix">
    <b class="mix__t">앱 {{ review.appDays }}일과 구글 지도 {{ review.googleDays }}일이 만나 일기 {{ review.days }}일</b>
    <div class="mix__bar" role="img" :aria-label="`앱 기록 ${review.appDays}일, 구글 지도 ${review.googleDays}일, 둘 다 있는 날 ${review.bothDays}일`">
      <span v-for="c in strip.cells" :key="c.key" class="src" :class="`src--${kind(c)}`" />
    </div>
    <ul class="mix__k">
      <li><span class="src src--app" aria-hidden="true" />앱 기록만 {{ review.appDays - review.bothDays }}일</li>
      <li><span class="src src--google" aria-hidden="true" />구글 지도만 {{ review.googleDays - review.bothDays }}일</li>
      <li><span class="src src--both" aria-hidden="true" />앱 + 구글 지도 {{ review.bothDays }}일</li>
      <li class="mix__u">{{ UNIT[strip.unit] }}</li>
    </ul>
  </div>
</template>

<style scoped>
.mix {
  padding: 12px 16px;
  border-radius: 16px;
  background: var(--inset);
}
.mix__t {
  font-size: 14px;
}
.mix__bar {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  gap: 1px;
  height: 26px;
  margin: 8px 0 6px;
}
.mix__bar .src {
  width: auto;
  height: auto;
}
.mix__bar .src--none {
  background: var(--chip);
}
.mix__k {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 13px;
  color: var(--pen-2);
}
.mix__k li {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.mix__u {
  color: var(--pen-3);
}
</style>
