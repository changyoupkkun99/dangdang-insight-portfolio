<script setup>
// 세로 막대 그래프(SVG, 라이브러리 없음).
// - tone: strong(검정) · muted(하늘에서 고른 색, 주말 등) · light(그 옅은 색, 강조 막대 외)
// - note: 막대 위에 바로 적는 짧은 글(가장 큰 값 하나 정도만)
// - 마우스를 올리거나, 그래프에 초점을 두고 ←/→ 키로 막대를 옮기면 값이 보인다.
// - selectable이면 막대를 눌러(또는 Enter) 고를 수 있고, 고른 막대 말고는 옅어진다.
import { computed, ref } from 'vue'
import { useWidth } from '../../composables/useWidth.js'
import { axisLabel, niceMax, ticks } from '../../lib/chart.js'
import { formatNumber } from '../../lib/format.js'

const props = defineProps({
  // [{ key, label, value (null 가능), tone?: 'strong'|'muted'|'light', note?: string, tip?: string, axis?: boolean(축 글자 표시) }]
  items: { type: Array, required: true },
  height: { type: Number, default: 200 },
  unit: { type: String, default: '' },
  ariaLabel: { type: String, required: true },
  labelEvery: { type: Number, default: 1 },
  selectable: { type: Boolean, default: false },
  selected: { type: [String, Number], default: null }, // 고른 막대의 key
})
const emit = defineEmits(['select'])

const FILL = { strong: 'var(--ink)', muted: 'var(--c2)', light: 'var(--c2-soft)' }
const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

// 판 폭은 실제 폭에 맞춘다(글자 크기 일정). 재기 전·테스트에서는 막대 수로 정한 기본 폭을 쓴다.
const { el: box, width } = useWidth()
const W = computed(() => (width.value > 0 ? Math.max(240, width.value) : Math.min(720, Math.max(320, props.items.length * 26))))
const PAD = { top: 26, right: 6, bottom: 30, left: 44 }

const scaleMax = computed(() => niceMax(Math.max(0, ...props.items.filter((i) => isNum(i.value)).map((i) => i.value)) * 1.08))
const plotH = computed(() => props.height - PAD.top - PAD.bottom)
const slot = computed(() => (W.value - PAD.left - PAD.right) / Math.max(props.items.length, 1))
const yOf = (v) => PAD.top + plotH.value - (Math.min(Math.max(v, 0), scaleMax.value) / scaleMax.value) * plotH.value

const bars = computed(() =>
  props.items.map((item, i) => {
    const has = isNum(item.value) && item.value > 0
    const h = has ? Math.max(((Math.min(item.value, scaleMax.value)) / scaleMax.value) * plotH.value, 1.5) : 0
    const w = Math.max(2, Math.min(slot.value * 0.66, 34))
    const cx = PAD.left + slot.value * i + slot.value / 2
    return {
      ...item,
      has,
      cx,
      x: cx - w / 2,
      y: PAD.top + plotH.value - h,
      w,
      h,
      fill: FILL[item.tone] ?? FILL.strong,
      showLabel: typeof item.axis === 'boolean' ? item.axis : i % props.labelEvery === 0,
    }
  }),
)
const gridLines = computed(() => ticks(scaleMax.value).map((t) => ({ t, y: yOf(t) })))

// 막대 위 글이 판 밖으로 나가지 않게
const noteX = (cx) => Math.min(W.value - 34, Math.max(PAD.left + 24, cx))

const tipOf = (b) => b.tip || `${b.label} · ${isNum(b.value) ? `${formatNumber(b.value)}${props.unit}` : '기록 없음'}`

// 값 보기(마우스·키보드)
const active = ref(-1)
const activeBar = computed(() => (active.value >= 0 ? bars.value[active.value] : null))
const tipStyle = computed(() => {
  const b = activeBar.value
  if (!b) return {}
  const left = (b.cx / W.value) * 100
  const top = (Math.min(b.y, PAD.top + plotH.value - 4) / props.height) * 100
  // 왼쪽 끝 막대는 오른쪽으로, 오른쪽 끝 막대는 왼쪽으로 펼쳐 판 밖으로 나가지 않게 한다.
  return { left: `${left}%`, top: `${top}%`, transform: `translate(-${left.toFixed(1)}%, calc(-100% - 8px))` }
})
function onMove(event) {
  const svg = event.currentTarget
  const rect = svg.getBoundingClientRect()
  if (!rect.width) return
  const x = ((event.clientX - rect.left) / rect.width) * W.value
  const i = Math.floor((x - PAD.left) / slot.value)
  active.value = i >= 0 && i < props.items.length ? i : -1
}
function onClick(event) {
  if (!props.selectable) return
  onMove(event)
  if (active.value >= 0) emit('select', props.items[active.value].key)
}
function onKey(event) {
  const n = props.items.length
  if (!n) return
  if (event.key === 'ArrowRight') active.value = active.value < 0 ? 0 : Math.min(n - 1, active.value + 1)
  else if (event.key === 'ArrowLeft') active.value = active.value < 0 ? n - 1 : Math.max(0, active.value - 1)
  else if (event.key === 'Escape') active.value = -1
  else if (props.selectable && (event.key === 'Enter' || event.key === ' ') && active.value >= 0) emit('select', props.items[active.value].key)
  else return
  event.preventDefault()
}
</script>

<template>
  <div ref="box" class="chart-box">
    <svg
      class="chart"
      :class="{ 'chart--pick': selectable }"
      :viewBox="`0 0 ${W} ${height}`"
      role="img"
      :aria-label="ariaLabel"
      tabindex="0"
      @click="onClick"
      @mousemove="onMove"
      @mouseleave="active = -1"
      @keydown="onKey"
      @blur="active = -1"
    >
      <g v-for="g in gridLines" :key="g.t">
        <line :x1="PAD.left" :x2="W - PAD.right" :y1="g.y" :y2="g.y" class="chart__grid" />
        <text :x="PAD.left - 8" :y="g.y + 4" text-anchor="end" class="chart__axis">{{ axisLabel(g.t) }}</text>
      </g>
      <rect
        v-if="activeBar"
        class="chart__hover"
        :x="activeBar.cx - slot / 2"
        :y="PAD.top"
        :width="slot"
        :height="plotH"
        rx="6"
        fill="var(--chip)"
        fill-opacity="0.7"
      />
      <g v-for="b in bars" :key="b.key ?? b.label">
        <title>{{ tipOf(b) }}</title>
        <rect v-if="b.has" class="chart__bar" :x="b.x" :y="b.y" :width="b.w" :height="b.h" :rx="Math.min(6, b.w / 2)" :fill="b.fill" :data-tone="b.tone || 'strong'" :opacity="selected !== null && b.key !== selected ? 0.32 : 1" />
        <text v-if="b.note && b.has" :x="noteX(b.cx)" :y="b.y - 9" text-anchor="middle" class="chart__note">{{ b.note }}</text>
        <text v-if="b.showLabel" :x="b.cx" :y="height - 8" text-anchor="middle" class="chart__axis">{{ b.label }}</text>
      </g>
    </svg>
    <div v-if="activeBar" class="chart-tip" :style="tipStyle" aria-hidden="true">{{ tipOf(activeBar) }}</div>
    <p class="sr-only" aria-live="polite">{{ activeBar ? tipOf(activeBar) : '' }}</p>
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
.chart--pick {
  cursor: pointer;
}
.chart__bar {
  transition: opacity 0.15s ease;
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
.chart__note {
  font-size: 14px;
  font-weight: 700;
  fill: var(--ink);
  font-variant-numeric: tabular-nums;
}
/* 처음 그릴 때 막대가 바닥에서 자란다 */
.chart__bar {
  transform-box: fill-box;
  transform-origin: bottom;
  animation: grow 0.5s cubic-bezier(0.2, 0.8, 0.3, 1) backwards;
}
@keyframes grow {
  from {
    transform: scaleY(0);
  }
}
@media (prefers-reduced-motion: reduce) {
  .chart__bar {
    animation: none;
  }
}
.chart-tip {
  position: absolute;
  transform: translate(-50%, calc(-100% - 8px));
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
