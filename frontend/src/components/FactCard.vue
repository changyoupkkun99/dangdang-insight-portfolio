<script setup>
// 답의 근거 숫자: 큰 숫자 하나와 작은 막대. 두 개는 가로로 견주고, 셋 넘으면 세로로 늘어놓는다.
import { computed } from 'vue'
import { formatNumber } from '../lib/format.js'

const props = defineProps({
  facts: { type: Object, required: true }, // { label, value, unit, bars: [{ label, value, strong }], bar_unit }
})
const text = (v) => (typeof v === 'number' ? formatNumber(v) : v)
const bars = computed(() => props.facts.bars ?? [])
const max = computed(() => Math.max(1, ...bars.value.map((b) => b.value)))
const size = (v) => `${Math.max(v > 0 ? 3 : 0, (100 * v) / max.value).toFixed(1)}%`
const all = computed(() => `${props.facts.label} ${text(props.facts.value)}${props.facts.unit}. ${bars.value.map((b) => `${b.label} ${formatNumber(b.value)}${props.facts.bar_unit}`).join(', ')}`)
</script>

<template>
  <figure class="fact" :class="{ 'fact--alone': !bars.length }" role="img" :aria-label="all">
    <figcaption class="fact__big" aria-hidden="true">
      <span>{{ facts.label }}</span>
      <strong class="num">{{ text(facts.value) }}<small>{{ facts.unit }}</small></strong>
    </figcaption>
    <div v-if="bars.length === 2" class="pair" aria-hidden="true">
      <template v-for="b in bars" :key="b.label">
        <span class="pair__name">{{ b.label }}</span>
        <span class="pair__track"><span :class="{ on: b.strong }" :style="{ width: size(b.value) }" /></span>
        <b class="num">{{ formatNumber(b.value) }}<small>{{ facts.bar_unit }}</small></b>
      </template>
    </div>
    <div v-else-if="bars.length" class="cols" aria-hidden="true">
      <div v-for="b in bars" :key="b.label" class="cols__one" :class="{ 'cols__one--on': b.strong }">
        <span class="cols__value num">{{ formatNumber(b.value) }}{{ facts.bar_unit === '%' ? '%' : '' }}</span>
        <span class="cols__track"><span :style="{ height: size(b.value) }" /></span>
        <span class="cols__name">{{ b.label }}</span>
      </div>
    </div>
  </figure>
</template>

<style scoped>
.fact {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: 36px;
  margin: 14px 0 0;
  padding: 20px 24px;
  border-radius: 22px;
  background: var(--inset);
}
.fact--alone {
  grid-template-columns: minmax(0, 1fr);
}
.fact__big {
  display: flex;
  flex-direction: column;
  font-size: 15px;
  color: var(--ink-2);
}
.fact__big strong {
  font-size: 40px;
  font-weight: 800;
  line-height: 1.2;
  letter-spacing: -0.04em;
  color: var(--ink);
  white-space: nowrap;
}
.fact__big small {
  margin-left: 2px;
  font-size: 18px;
  letter-spacing: -0.02em;
}
.pair {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px 12px;
  font-size: 15px;
}
.pair__name {
  color: var(--ink-2);
}
.pair__track span {
  display: block;
  height: 22px;
  border-radius: 8px;
  background: var(--c2-soft);
}
.pair__track .on,
.cols__one--on .cols__track span {
  background: var(--ink);
}
.pair b {
  text-align: right;
}
.pair small {
  margin-left: 1px;
  font-weight: 500;
  color: var(--ink-2);
}
.cols {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.cols__one {
  display: flex;
  flex: 1 1 0;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  min-width: 0;
  max-width: 72px;
  font-size: 13px;
  color: var(--ink-2);
}
.cols__one--on {
  color: var(--ink);
  font-weight: 700;
}
.cols__track {
  display: flex;
  align-items: flex-end;
  width: 100%;
  max-width: 34px;
  height: 84px;
}
.cols__track span {
  width: 100%;
  border-radius: 8px 8px 3px 3px;
  background: var(--c2-soft);
}
/* 닉네임은 10자까지라 막대 밑에서는 줄이고, 전체 이름은 왼쪽 큰 숫자 위에 있다 */
.cols__name {
  overflow: hidden;
  max-width: 100%;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cols__value {
  font-size: 12px;
  letter-spacing: -0.03em;
}
@media (max-width: 860px) {
  .fact {
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
    padding: 16px;
  }
  .fact__big strong {
    font-size: 32px;
  }
  .cols {
    justify-content: space-between;
    gap: 4px;
  }
  .cols__value {
    font-size: 11px;
  }
}
</style>
