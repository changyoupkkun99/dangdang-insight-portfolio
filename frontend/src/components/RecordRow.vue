<script setup>
// 검색 결과 한 줄: 날짜 · 걸음 수(막대) · 걸음 수준 · 주로 걷는 때. 찾은 조건과 맞는 칸은 옅은 바탕으로 짚는다.
import { computed } from 'vue'
import { formatDate, formatHour, formatNumber } from '../lib/format.js'
import { shortWeekday } from '../lib/labels.js'

const props = defineProps({
  record: { type: Object, required: true }, // { date, weekday, steps, level, weekend, peak_day_part, peak_hour }
  max: { type: Number, default: 0 },
  hits: { type: Array, default: () => [] }, // 알아들은 조건 이름들
})
const weekday = computed(() => shortWeekday(props.record.weekday))
const width = computed(() => `${props.max > 0 ? Math.min(100, (100 * (props.record.steps ?? 0)) / props.max).toFixed(1) : 0}%`)
const dayHit = computed(() => props.hits.some((h) => h === `${weekday.value}요일` || h === (props.record.weekend ? '주말' : '평일')))
</script>

<template>
  <article class="row">
    <time class="row__date" :datetime="record.date">
      {{ formatDate(record.date) }} <span :class="{ hit: dayHit }">{{ weekday }}</span>
    </time>
    <span class="row__bar" aria-hidden="true"><span :style="{ width }" /></span>
    <strong class="row__steps num">{{ formatNumber(record.steps) }}<small>걸음</small></strong>
    <span class="row__level"><span :class="{ hit: hits.includes(record.level) }">{{ record.level }}</span></span>
    <span class="row__when num">
      <template v-if="record.peak_day_part"><span :class="{ hit: hits.includes(record.peak_day_part) }">{{ record.peak_day_part }}</span><template v-if="typeof record.peak_hour === 'number'">{{ ' ' + formatHour(record.peak_hour) }}</template></template>
    </span>
  </article>
</template>

<style scoped>
.row {
  display: grid;
  grid-template-columns: 112px minmax(0, 1fr) 112px 104px 120px;
  align-items: center;
  gap: 14px;
  padding: 13px 0;
  font-size: 16px;
  color: var(--ink-2);
}
.row__date {
  font-weight: 700;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}
.row__bar {
  height: 10px;
  border-radius: 999px;
  background: var(--inset);
  overflow: hidden;
}
.row__bar span {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: var(--c2);
}
.row__steps {
  text-align: right;
  font-size: 20px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--ink);
}
.row__steps small {
  margin-left: 2px;
  font-size: 13px;
  font-weight: 500;
  color: var(--ink-2);
}
.hit {
  margin: 0 2px 0 -6px;
  padding: 2px 6px;
  border-radius: 8px;
  background: var(--hit);
  color: var(--ink);
  font-weight: 700;
}
/* 날짜 바로 뒤의 요일은 왼쪽으로 당기지 않는다(날짜 끝 글자를 가린다) */
.row__date .hit {
  margin-left: 0;
}
@media (max-width: 860px) {
  .row {
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas:
      'date steps'
      'bar bar'
      'level when';
    gap: 5px 12px;
    padding: 11px 0;
    font-size: 14px;
  }
  .row__date {
    grid-area: date;
    font-size: 16px;
  }
  .row__bar {
    grid-area: bar;
    height: 8px;
  }
  .row__steps {
    grid-area: steps;
  }
  .row__level {
    grid-area: level;
  }
  .row__when {
    grid-area: when;
    text-align: right;
  }
  .hit {
    margin-left: 0;
  }
}
</style>
