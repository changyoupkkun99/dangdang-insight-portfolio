<script setup>
// 달마다 한 값(앱 걸음 또는 걸은 거리)을 잇는 선 그래프. 한 계열이라 범례 없이 제목으로 무엇인지 말하고,
// 가장 큰 달(점 위)과 마지막 달(점 오른쪽)에만 값을 적는다. 점에 마우스를 올리거나 키보드로 초점을 주면 그 달 값을 보여 준다.
// 상자 크기를 재서 남은 높이를 다 쓴다(못 재면 기본 크기).
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps({
  points: { type: Array, default: () => [] }, // [{ key, label, value, text }]
  name: { type: String, default: '' }, // 읽어 줄 그래프 이름
})

const box = ref(null)
const size = ref({ w: 320, h: 150 })
let ro = null
onMounted(() => {
  if (!box.value || typeof ResizeObserver === 'undefined') return
  ro = new ResizeObserver(([e]) => {
    const { width, height } = e.contentRect
    if (width > 0 && height > 0) size.value = { w: Math.round(width), h: Math.max(110, Math.round(height)) }
  })
  ro.observe(box.value)
})
onBeforeUnmount(() => ro?.disconnect())

// 마지막 달 값은 선이 끝나는 점의 오른쪽에 적는다: 선이 오르든 내리든 겹치지 않는다. 그 글자만큼 오른쪽을 비운다.
const VAL_GAP = 8
const textWidth = (text) => [...text].reduce((n, c) => n + (/[.,]/.test(c) ? 4 : /[0-9]/.test(c) ? 7.5 : 11), 0) // 11px 굵은 글자, 조금 넉넉하게
const PAD = computed(() => ({ l: 14, r: Math.ceil(textWidth(props.points.at(-1)?.text ?? '')) + VAL_GAP + 2, t: 26, b: 24 }))
const max = computed(() => Math.max(1, ...props.points.map((p) => p.value)))
const xy = computed(() => {
  const { w, h } = size.value
  const n = props.points.length
  const { l, r, t, b } = PAD.value
  const iw = w - l - r
  const ih = h - t - b
  return props.points.map((p, i) => ({
    ...p,
    x: l + (n === 1 ? iw / 2 : (i * iw) / (n - 1)),
    y: t + ih - (p.value / max.value) * ih,
  }))
})
const line = computed(() => xy.value.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '))
const base = computed(() => size.value.h - PAD.value.b)
const grid = computed(() => [0.5, 1].map((f) => PAD.value.t + (base.value - PAD.value.t) * (1 - f)))
// 값을 적는 점: 가장 큰 달은 점 위(선은 늘 그 아래에 있다), 마지막 달은 점 오른쪽
const values = computed(() => {
  const pts = xy.value
  if (!pts.length) return []
  const last = pts.at(-1)
  const top = pts.reduce((a, b) => (b.value > a.value ? b : a), pts[0])
  const out = [{ key: last.key, text: last.text, x: last.x + VAL_GAP, y: last.y + 4, anchor: 'start' }]
  if (top.key !== last.key) out.push({ key: top.key, text: top.text, x: top.x, y: top.y - 9, anchor: anchor(top.x) })
  return out
})
// 끝에 가까운 값은 안쪽으로 붙여 잘리지 않게
const anchor = (x) => (x > size.value.w - 34 ? 'end' : x < 34 ? 'start' : 'middle')
// 달이 많으면(여러 해) 아래 달 이름을 건너뛰며 적는다
const plotW = computed(() => size.value.w - PAD.value.l - PAD.value.r)
const every = computed(() => Math.max(1, Math.ceil(props.points.length / Math.max(4, Math.floor(plotW.value / 46)))))
// 마지막 달 이름은 늘 적으므로, 그 바로 앞에 붙는 이름은 뺀다
const named = (i) => i === xy.value.length - 1 || (i % every.value === 0 && xy.value.at(-1).x - xy.value[i].x >= 32)
const active = ref(null)
const tip = computed(() => xy.value.find((p) => p.key === active.value) ?? null)
const tipX = computed(() => (tip.value ? Math.min(size.value.w - 62, Math.max(62, tip.value.x)) : 0))
</script>

<template>
  <div ref="box" class="mline">
    <svg :width="size.w" :height="size.h" :viewBox="`0 0 ${size.w} ${size.h}`" role="img" :aria-label="name">
      <line v-for="(y, i) in grid" :key="i" :x1="PAD.l" :x2="size.w - PAD.r" :y1="y" :y2="y" class="mline__grid" />
      <line :x1="PAD.l" :x2="size.w - PAD.r" :y1="base" :y2="base" class="mline__base" />
      <line v-if="tip" :x1="tip.x" :x2="tip.x" :y1="PAD.t - 6" :y2="base" class="mline__cross" />
      <polyline v-if="xy.length > 1" :points="line" class="mline__line" />
      <g v-for="(p, i) in xy" :key="p.key">
        <circle :cx="p.x" :cy="p.y" r="4" class="mline__dot" :class="{ 'mline__dot--on': p.key === active }" />
        <text v-if="named(i)" :x="p.x" :y="size.h - 7" :text-anchor="anchor(p.x)" class="mline__k">{{ p.label }}</text>
        <circle
          :cx="p.x"
          :cy="p.y"
          r="14"
          class="mline__hit"
          tabindex="0"
          :aria-label="`${p.label} ${p.text}`"
          @mouseenter="active = p.key"
          @mouseleave="active = null"
          @focus="active = p.key"
          @blur="active = null"
        />
      </g>
      <template v-for="v in values" :key="v.key">
        <text v-if="v.key !== active" :x="v.x" :y="v.y" :text-anchor="v.anchor" class="mline__val">{{ v.text }}</text>
      </template>
      <g v-if="tip" class="mline__tip" :transform="`translate(${tipX} ${Math.max(14, tip.y - 14)})`">
        <rect x="-58" y="-16" width="116" height="20" rx="6" />
        <text x="0" y="-2">{{ tip.label }} · {{ tip.text }}</text>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.mline {
  position: relative;
  flex: 1 1 auto;
  min-height: 110px;
  overflow: hidden;
}
.mline svg {
  position: absolute;
  inset: 0;
  display: block;
}
.mline__grid {
  stroke: var(--paper-line);
  stroke-width: 1;
  stroke-dasharray: 2 3;
}
.mline__base {
  stroke: var(--line);
  stroke-width: 1;
}
.mline__cross {
  stroke: var(--ink-4);
  stroke-width: 1;
}
.mline__line {
  fill: none;
  stroke: var(--ink);
  stroke-width: 2;
  stroke-linejoin: round;
  stroke-linecap: round;
}
.mline__dot {
  fill: var(--ink);
  stroke: var(--paper);
  stroke-width: 2;
}
.mline__dot--on {
  r: 5;
}
.mline__val {
  font-size: 11px;
  font-weight: 800;
  fill: var(--pen);
}
.mline__k {
  font-size: 11px;
  fill: var(--pen-2);
}
.mline__hit {
  fill: transparent;
  cursor: default;
  outline: none;
}
.mline__tip rect {
  fill: var(--pen);
}
.mline__tip text {
  font-size: 11px;
  font-weight: 700;
  text-anchor: middle;
  fill: #fff;
}
</style>
