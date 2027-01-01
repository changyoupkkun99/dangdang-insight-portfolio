<script setup>
// 또래 줄 세우기: 또래를 100명으로 보고 적게 걷는 사람부터 세웠을 때 내 자리(눈금 하나 = 2명).
// 나보다 적게 걷는 쪽은 색을 채우고, 아래에는 하위 10%·중간·상위 10%의 하루 평균을 적는다.
import { computed } from 'vue'
import { formatNumber } from '../lib/format.js'

const props = defineProps({
  peers: { type: Object, required: true }, // { peers, avg_steps, p10, p25, p50, p75, p90, snapshot_date }
  mine: { type: Number, default: null },
  percentile: { type: Number, default: null }, // 나보다 적게 걸은 또래의 비율(0~100)
})
const TICKS = 50
const isNum = (v) => typeof v === 'number' && Number.isFinite(v)
const spot = computed(() => (isNum(props.percentile) && isNum(props.mine) ? Math.min(TICKS - 1, Math.max(0, Math.floor((props.percentile / 100) * TICKS))) : -1))
const ticks = computed(() => Array.from({ length: TICKS }, (_, i) => (i === spot.value ? 'me' : i < spot.value ? 'behind' : 'ahead')))
// 끝에 가까운 글자는 안쪽으로 펼친다(판 밖으로 나가지 않게).
const place = (x) => ({ left: `${x}%`, transform: `translateX(-${x.toFixed(1)}%)` })
const mineAt = computed(() => place(((spot.value + 0.5) / TICKS) * 100))
const marks = computed(() =>
  [
    { key: 'p10', name: '하위 10%', value: props.peers.p10, at: 10 },
    { key: 'p50', name: '중간', value: props.peers.p50, at: 50 },
    { key: 'p90', name: '상위 10%', value: props.peers.p90, at: 90 },
  ].filter((m) => isNum(m.value)),
)
const summary = computed(() => {
  const p = props.peers
  const me = spot.value >= 0 ? ` 나는 ${formatNumber(props.mine)}걸음으로, 100명으로 치면 ${formatNumber(Math.round(props.percentile))}명보다 많이 걸어요.` : ''
  return `또래 ${formatNumber(p.peers)}명의 하루 평균 걸음: 하위 10% ${formatNumber(p.p10)}, 25% ${formatNumber(p.p25)}, 중간 ${formatNumber(p.p50)}, 75% ${formatNumber(p.p75)}, 상위 10% ${formatNumber(p.p90)}.${me}`
})
</script>

<template>
  <div class="strip" role="img" :aria-label="summary">
    <div class="strip__me-row" aria-hidden="true">
      <span v-if="spot >= 0" class="strip__me-label" :style="mineAt">나 {{ formatNumber(mine) }}</span>
    </div>
    <div class="strip__ticks" aria-hidden="true">
      <i v-for="(t, i) in ticks" :key="i" :data-side="t" />
    </div>
    <div class="strip__scale" aria-hidden="true">
      <span v-for="m in marks" :key="m.key" class="strip__mark" :style="place(m.at)">{{ m.name }}<b>{{ formatNumber(m.value) }}</b></span>
    </div>
    <div v-if="spot >= 0" class="legend">
      <span class="legend__item"><span class="legend__swatch legend__swatch--light" />나보다 적게 걷는 또래</span>
      <span class="legend__item"><span class="legend__swatch strip__sw-ahead" />더 걷는 또래</span>
    </div>
  </div>
</template>

<style scoped>
.strip {
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: flex-end;
}
.strip__me-row,
.strip__scale {
  position: relative;
}
.strip__me-row {
  height: 38px;
}
.strip__me-label,
.strip__mark {
  position: absolute;
  top: 0;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.strip__me-label {
  padding: 4px 12px;
  border-radius: 999px;
  background: var(--ink);
  color: #fff;
  font-size: 15px;
  font-weight: 700;
}
.strip__ticks {
  display: flex;
  align-items: flex-end;
  gap: 3px;
  height: 76px;
}
.strip__ticks i {
  flex: 1;
  height: 58px;
  border-radius: 3px;
  background: var(--c2-soft);
}
.strip__ticks i[data-side='ahead'],
.strip__sw-ahead {
  background: var(--chip-hover);
}
.strip__ticks i[data-side='me'] {
  height: 76px;
  background: var(--ink);
}
.strip__scale {
  height: 50px;
}
.strip__mark {
  top: 8px;
  display: flex;
  flex-direction: column;
  align-items: center;
  font-size: 13px;
  line-height: 19px;
  color: var(--ink-3);
}
.strip__mark b {
  font-size: 15px;
  font-weight: 700;
  color: var(--ink);
}
@media (max-width: 860px) {
  .strip__ticks {
    gap: 2px;
  }
}
</style>
