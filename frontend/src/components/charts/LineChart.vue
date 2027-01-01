<script setup>
// 선 그래프(SVG). 칸은 순서대로 놓는다(주 단위 등). 내 값은 검정 실선, 비교 값은 하늘에서 고른 색의 점선.
// area를 켜면 내 선 아래를 옅게 채운다(세로축이 0부터라 넓이도 뜻이 맞다).
// 값이 null인 칸에서는 선을 끊는다. 마우스를 올리거나 ←/→ 키로 칸 값을 본다.
import { computed, ref } from 'vue'
import { useWidth } from '../../composables/useWidth.js'
import { axisLabel, niceMax, ticks } from '../../lib/chart.js'
import { formatNumber } from '../../lib/format.js'

const props = defineProps({
  // [{ key, label, value (null 가능), compare (null 가능) }]
  points: { type: Array, required: true },
  height: { type: Number, default: 220 },
  unit: { type: String, default: '' },
  ariaLabel: { type: String, required: true },
  valueLabel: { type: String, default: '나' },
  compareLabel: { type: String, default: '전체 평균' },
  area: { type: Boolean, default: false },
  allLabels: { type: Boolean, default: false }, // 요일처럼 짧은 이름은 건너뛰지 않고 모두 적는다
})

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)
const { el: box, width } = useWidth()
const W = computed(() => (width.value > 0 ? Math.max(260, width.value) : 640))
const PAD = { top: 16, right: 20, bottom: 30, left: 44 }

const max = computed(() =>
  niceMax(Math.max(0, ...props.points.flatMap((p) => [p.value, p.compare]).filter(isNum)) * 1.1),
)
const plotW = computed(() => W.value - PAD.left - PAD.right)
const plotH = computed(() => props.height - PAD.top - PAD.bottom)
const n = computed(() => props.points.length)
const xAt = (i) => PAD.left + (n.value <= 1 ? plotW.value / 2 : (plotW.value * i) / (n.value - 1))
const yAt = (v) => PAD.top + plotH.value - (v / max.value) * plotH.value

function paths(field) {
  const out = []
  let cur = []
  props.points.forEach((p, i) => {
    if (isNum(p[field])) cur.push(`${cur.length ? 'L' : 'M'}${xAt(i).toFixed(1)},${yAt(p[field]).toFixed(1)}`)
    else {
      if (cur.length > 1) out.push(cur.join(' '))
      cur = []
    }
  })
  if (cur.length > 1) out.push(cur.join(' '))
  return out
}
const minePaths = computed(() => paths('value'))
// 끊긴 선마다 바닥까지 닫은 넓이
const areaPaths = computed(() => {
  if (!props.area) return []
  const floor = (PAD.top + plotH.value).toFixed(1)
  return minePaths.value.map((d) => {
    const from = d.slice(1, d.indexOf(','))
    const to = d.slice(d.lastIndexOf('L') + 1).split(',')[0]
    return `${d} L${to},${floor} L${from},${floor} Z`
  })
})
const comparePaths = computed(() => paths('compare'))
const dots = computed(() =>
  props.points.map((p, i) => ({ ...p, i, x: xAt(i), y: isNum(p.value) ? yAt(p.value) : null })).filter((d) => d.y !== null),
)
const labelEvery = computed(() => props.allLabels ? 1 : Math.max(1, Math.ceil(n.value / Math.max(3, Math.floor(W.value / 70)))))
const grid = computed(() => ticks(max.value).map((t) => ({ t, y: yAt(t) })))

const active = ref(-1)
const activePoint = computed(() => (active.value >= 0 ? props.points[active.value] : null))
const tipText = computed(() => {
  const p = activePoint.value
  if (!p) return ''
  const mine = isNum(p.value) ? `${formatNumber(p.value)}${props.unit}` : '기록 없음'
  const cmp = isNum(p.compare) ? ` · ${props.compareLabel} ${formatNumber(p.compare)}${props.unit}` : ''
  return `${p.label} · ${props.valueLabel} ${mine}${cmp}`
})
const tipStyle = computed(() => {
  if (active.value < 0) return {}
  const p = activePoint.value
  const left = (xAt(active.value) / W.value) * 100
  const yv = Math.max(isNum(p.value) ? p.value : 0, isNum(p.compare) ? p.compare : 0)
  const top = (yAt(yv) / props.height) * 100
  return { left: `${left}%`, top: `${top}%`, transform: `translate(-${left.toFixed(1)}%, calc(-100% - 10px))` }
})
function onMove(event) {
  const rect = event.currentTarget.getBoundingClientRect()
  if (!rect.width || !n.value) return
  const x = ((event.clientX - rect.left) / rect.width) * W.value
  const step = n.value <= 1 ? plotW.value : plotW.value / (n.value - 1)
  active.value = Math.min(n.value - 1, Math.max(0, Math.round((x - PAD.left) / step)))
}
function onKey(event) {
  if (!n.value) return
  if (event.key === 'ArrowRight') active.value = active.value < 0 ? 0 : Math.min(n.value - 1, active.value + 1)
  else if (event.key === 'ArrowLeft') active.value = active.value < 0 ? n.value - 1 : Math.max(0, active.value - 1)
  else if (event.key === 'Escape') active.value = -1
  else return
  event.preventDefault()
}
</script>

<template>
  <div ref="box" class="chart-box">
    <svg
      class="chart"
      :viewBox="`0 0 ${W} ${height}`"
      role="img"
      :aria-label="ariaLabel"
      tabindex="0"
      @mousemove="onMove"
      @mouseleave="active = -1"
      @keydown="onKey"
      @blur="active = -1"
    >
      <g v-for="g in grid" :key="g.t">
        <line :x1="PAD.left" :x2="W - PAD.right" :y1="g.y" :y2="g.y" class="chart__grid" />
        <text :x="PAD.left - 8" :y="g.y + 4" text-anchor="end" class="chart__axis">{{ axisLabel(g.t) }}</text>
      </g>
      <path v-for="(d, i) in areaPaths" :key="`a${i}`" :d="d" fill="var(--hit)" fill-opacity="0.6" />
      <line
        v-if="active >= 0"
        :x1="xAt(active)"
        :x2="xAt(active)"
        :y1="PAD.top"
        :y2="PAD.top + plotH"
        stroke="var(--ink-4)"
        stroke-width="1"
      />
      <path
        v-for="(d, i) in comparePaths"
        :key="`c${i}`"
        class="chart__compare"
        :d="d"
        fill="none"
        stroke="var(--c2)"
        stroke-width="3"
        stroke-dasharray="5 8"
        stroke-linecap="round"
      />
      <path
        v-for="(d, i) in minePaths"
        :key="`m${i}`"
        class="chart__mine"
        :d="d"
        fill="none"
        stroke="var(--ink)"
        stroke-width="3"
        stroke-linejoin="round"
        stroke-linecap="round"
      />
      <circle v-for="p in dots" :key="p.key" :cx="p.x" :cy="p.y" :r="p.i === active ? 7 : 5" fill="var(--ink)" stroke="var(--card)" stroke-width="2">
        <title>{{ p.label }} · {{ formatNumber(p.value) }}{{ unit }}</title>
      </circle>
      <template v-for="(p, i) in points" :key="`l${p.key}`">
        <text v-if="(n - 1 - i) % labelEvery === 0" :x="xAt(i)" :y="height - 8" text-anchor="middle" class="chart__axis">
          {{ p.label }}
        </text>
      </template>
    </svg>
    <div v-if="active >= 0" class="chart-tip" :style="tipStyle" aria-hidden="true">{{ tipText }}</div>
    <p class="sr-only" aria-live="polite">{{ tipText }}</p>
  </div>
</template>

<style scoped>
.chart-box {
  position: relative;
  width: 100%;
  min-width: 0;
}
.chart {
  display: block;
  width: 100%;
  height: auto;
  overflow: visible;
  border-radius: 8px;
}
.chart__axis {
  font-size: 13px;
  fill: var(--ink-3);
  font-variant-numeric: tabular-nums;
}
.chart__grid {
  stroke: var(--line);
  stroke-width: 1;
}
.chart-tip {
  position: absolute;
  padding: 7px 12px;
  border-radius: 12px;
  background: var(--ink);
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
  pointer-events: none;
  font-variant-numeric: tabular-nums;
  z-index: 2;
}
</style>
