<script setup>
// 0시부터 23시까지 시각마다 평균 걸음 막대. 하루 합계와 맞지 않는 기록뿐이면(exact: false) 숫자 없이 막대만 보여 준다.
import { computed } from 'vue'
import { PARTS, hourName, partOf } from '../../lib/hours.js'

const props = defineProps({ hourly: { type: Object, required: true } }) // lib/diary.js yearReview의 hourly
const COLOR = { 새벽: '#8d86bd', 아침: '#d4772a', 낮: '#4a90c9', 저녁: '#db7263', 밤: '#6272c4' }
const num = (n) => Math.round(n).toLocaleString('ko-KR')
const top = computed(() => props.hourly.avg[props.hourly.peak] || 1)
const label = computed(() => `시각마다 평균 걸음. 가장 많은 때는 ${hourName(props.hourly.peak)}${props.hourly.exact ? ` ${num(top.value)}걸음` : ''}`)
</script>

<template>
  <div>
    <div class="hours" role="img" :aria-label="label">
      <span
        v-for="(v, h) in hourly.avg"
        :key="h"
        class="hours__b"
        :style="{ height: `${(v / top) * 100}%`, background: COLOR[partOf(h).name] }"
        :title="hourly.exact ? `${hourName(h)} 평균 ${num(v)}걸음` : hourName(h)"
      />
    </div>
    <div class="hours__x" :style="{ gridTemplateColumns: PARTS.map((p) => `${p.to - p.from}fr`).join(' ') }" aria-hidden="true">
      <span v-for="p in PARTS" :key="p.name" :style="{ '--c': COLOR[p.name] }">{{ p.name }}</span>
    </div>
  </div>
</template>

<style scoped>
.hours {
  display: grid;
  grid-template-columns: repeat(24, minmax(0, 1fr));
  gap: 3px;
  align-items: end;
  height: 170px;
}
.hours__b {
  min-height: 3px;
  border-radius: 4px 4px 0 0;
}
.hours__x {
  display: grid;
  padding-top: 6px;
  border-top: 2px solid var(--line);
  font-size: 13px;
  font-weight: 700;
}
.hours__x span {
  color: color-mix(in srgb, var(--c) 62%, #202020);
}
</style>
