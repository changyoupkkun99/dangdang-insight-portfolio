<script setup>
// 새벽 배치 다섯 작업이 언제 시작해 얼마나 걸렸는지. 시작 시각이 없으면 이름과 건수만 보인다.
import { computed } from 'vue'
import { formatDate, formatNumber, formatTime } from '../lib/format.js'

const props = defineProps({ tasks: { type: Array, default: () => [] } }) // [{ task, status, rows_out, started_at, finished_at }]

const NAMES = { load_hdfs: 'HDFS에 저장', aggregate: '평균·또래 집계', trend: '주별 추세', recommend: '비슷한 산책러', compact: '파일 합치기' }
const ORDER = Object.keys(NAMES)
const ms = (v) => (v ? Date.parse(v) : NaN)
const secs = (s) => (s < 1 ? '1초 안' : s < 60 ? `${Math.round(s)}초` : `${Math.floor(s / 60)}분 ${Math.round(s % 60)}초`)

const rows = computed(() => {
  const list = props.tasks
    .filter((t) => NAMES[t.task])
    .map((t) => ({ ...t, name: NAMES[t.task], from: ms(t.started_at), to: ms(t.finished_at) }))
    .sort((a, b) => ORDER.indexOf(a.task) - ORDER.indexOf(b.task))
  const timed = list.filter((t) => t.from <= t.to)
  const start = Math.min(...timed.map((t) => t.from))
  const span = Math.max(...timed.map((t) => t.to)) - start
  // 한 작업만 따로 다시 돌린 날은 같은 줄에 놓을 수 없으니 막대를 그리지 않는다
  const draw = timed.length === list.length && span > 0 && span < 2 * 3600000
  return list.map((t) => ({
    ...t,
    took: t.from <= t.to ? secs((t.to - t.from) / 1000) : '',
    bar: draw ? { left: `min(calc(100% - 6px), ${(100 * (t.from - start)) / span}%)`, width: `max(6px, ${(100 * (t.to - t.from)) / span}%)` } : null,
  }))
})
const summary = computed(() => {
  const from = Math.min(...rows.value.map((t) => t.from))
  const to = Math.max(...rows.value.map((t) => t.to))
  if (!Number.isFinite(from) || !Number.isFinite(to)) return Number.isFinite(to) ? `${formatDate(new Date(to))} ${formatTime(new Date(to))}에 끝났어요` : ''
  return `${formatDate(new Date(from))} ${formatTime(new Date(from))}에 시작해 ${secs((to - from) / 1000)} 걸렸어요`
})
</script>

<template>
  <div v-if="rows.length" class="batch">
    <p v-if="summary" class="batch__sum num">{{ summary }}</p>
    <ol class="batch__list">
      <li v-for="t in rows" :key="t.task" class="batch__row" :class="{ 'batch__row--bad': t.status === 'failed' }">
        <span class="batch__name">{{ t.name }}</span>
        <span class="batch__track" aria-hidden="true"><span v-if="t.bar" :style="t.bar" /></span>
        <span class="batch__took num">{{ t.status === 'failed' ? '실패' : t.took }}</span>
        <span class="batch__rows num">{{ t.rows_out ? `${formatNumber(t.rows_out)}건` : '할 일 없음' }}</span>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.batch__sum {
  margin: 0 0 12px;
  font-size: 15px;
  color: var(--ink-2);
}
.batch__list {
  margin: 0;
  padding: 0;
  list-style: none;
}
.batch__row {
  display: grid;
  grid-template-columns: 124px minmax(0, 1fr) 80px 90px;
  align-items: center;
  gap: 16px;
  min-height: 34px;
  font-size: 15px;
}
.batch__name {
  font-weight: 600;
}
.batch__track {
  position: relative;
  height: 16px;
  border-radius: 6px;
  background: var(--inset);
}
.batch__track span {
  position: absolute;
  top: 0;
  bottom: 0;
  border-radius: 6px;
  background: var(--ink);
}
.batch__row--bad .batch__track span {
  background: var(--down);
}
.batch__row--bad .batch__took {
  color: var(--down);
  font-weight: 700;
}
.batch__took,
.batch__rows {
  text-align: right;
  color: var(--ink-2);
}
@media (max-width: 860px) {
  .batch__row {
    grid-template-columns: 92px minmax(0, 1fr) 62px 68px;
    gap: 8px;
    font-size: 13px;
  }
}
</style>
