<script setup>
// 달력 띠: 한 칸이 하루, 세로로 월~일. 찾은 날만 걸음 수만큼 진하게 칠한다. 칸을 누르면 그날 기록을 연다.
// 같은 내용이 아래 목록에도 있으므로 화면 낭독기에는 한 문장으로만 알린다.
import { computed, ref } from 'vue'
import { formatDate, formatNumber } from '../lib/format.js'

const props = defineProps({
  days: { type: Array, default: () => [] }, // 찾은 날 [{ date, steps }]
  today: { type: String, required: true }, // YYYY-MM-DD
  weeks: { type: Number, default: 26 },
})
const emit = defineEmits(['pick'])

const DAY = 86400000
const iso = (ms) => new Date(ms).toISOString().slice(0, 10)
const WEEK = ['월', '화', '수', '목', '금', '토', '일']
const shade = (steps) => (steps < 5000 ? 1 : steps < 7500 ? 2 : steps < 10000 ? 3 : 4)

const found = computed(() => new Map(props.days.map((d) => [d.date, d.steps])))
const start = computed(() => {
  const t = Date.parse(`${props.today}T00:00:00Z`)
  return t - ((new Date(t).getUTCDay() + 6) % 7) * DAY - (props.weeks - 1) * 7 * DAY
})
const cells = computed(() =>
  Array.from({ length: props.weeks * 7 }, (_, i) => {
    const date = iso(start.value + i * DAY)
    const steps = found.value.get(date)
    return { date, steps, shade: steps === undefined ? 0 : shade(steps), future: date > props.today, col: Math.floor(i / 7) + 1, row: (i % 7) + 1 }
  }),
)
// 달이 바뀌는 첫 주 위에 달 이름
const months = computed(() => {
  const out = []
  for (let w = 0; w < props.weeks; w += 1) {
    const month = Number(iso(start.value + (w * 7 + 6) * DAY).slice(5, 7))
    if (out.at(-1)?.month !== month) out.push({ month, col: w + 1 })
  }
  return out.filter((m, i, a) => !(a[i + 1] && a[i + 1].col - m.col < 2))
})
const shown = computed(() => cells.value.filter((c) => c.shade).length)
const label = computed(() => `최근 ${props.weeks}주 달력. 찾은 날 ${shown.value}일이 칠해져 있어요.`)

const hover = ref(null)
const cellOf = (event) => cells.value[Number(event.target?.dataset?.i)] ?? null
function onMove(event) {
  const c = cellOf(event)
  hover.value = c && !c.future ? c : null
}
function onPick(event) {
  const c = cellOf(event)
  if (c && !c.future) emit('pick', c.date)
}
const tip = computed(() => {
  const c = hover.value
  if (!c) return ''
  const day = `${formatDate(c.date)} ${WEEK[c.row - 1]}요일`
  return c.steps === undefined ? day : `${day} · ${formatNumber(c.steps)}걸음`
})
</script>

<template>
  <div class="cal" :style="{ '--weeks': weeks }">
    <div class="cal__grid" role="img" :aria-label="label" @click="onPick" @mousemove="onMove" @mouseleave="hover = null">
      <span v-for="m in months" :key="`m${m.col}`" class="cal__month" :style="{ gridColumn: `${m.col + 1} / span 3` }">{{ m.month }}월</span>
      <span v-for="r in [1, 3, 5, 7]" :key="`w${r}`" class="cal__week" :style="{ gridRow: r + 1 }">{{ WEEK[r - 1] }}</span>
      <span
        v-for="(c, i) in cells"
        :key="c.date"
        class="cal__cell"
        :class="{ 'cal__cell--future': c.future }"
        :data-i="i"
        :data-shade="c.shade"
        :style="{ gridColumn: c.col + 1, gridRow: c.row + 1 }"
      />
    </div>
    <p class="cal__foot">
      <span class="cal__tip num">{{ tip || '칸을 누르면 그날 기록을 열어요' }}</span>
      <span class="cal__scale" aria-hidden="true">적게<i v-for="s in 4" :key="s" class="cal__cell" :data-shade="s" />많이</span>
    </p>
  </div>
</template>

<style scoped>
.cal__grid {
  display: grid;
  grid-template-columns: 20px repeat(var(--weeks), minmax(0, 1fr));
  grid-template-rows: 20px;
  gap: 4px;
}
.cal__month {
  grid-row: 1;
  font-size: 12px;
  color: var(--ink-3);
  white-space: nowrap;
}
.cal__week {
  grid-column: 1;
  align-self: center;
  font-size: 12px;
  line-height: 1;
  color: var(--ink-3);
}
.cal__cell {
  aspect-ratio: 1;
  border-radius: 28%;
  background: var(--chip);
  cursor: pointer;
}
.cal__cell[data-shade='1'] {
  background: var(--heat-1);
}
.cal__cell[data-shade='2'] {
  background: var(--heat-2);
}
.cal__cell[data-shade='3'] {
  background: var(--heat-3);
}
.cal__cell[data-shade='4'] {
  background: var(--heat-4);
}
.cal__grid .cal__cell:hover {
  box-shadow: 0 0 0 2px var(--card), 0 0 0 4px var(--c2);
}
.cal__cell--future {
  visibility: hidden;
}
.cal__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 10px 0 0;
  font-size: 13px;
  color: var(--ink-3);
}
.cal__scale {
  display: flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
}
.cal__scale i {
  width: 12px;
  cursor: default;
}
@media (max-width: 860px) {
  .cal__grid {
    gap: 3px;
  }
}
</style>
