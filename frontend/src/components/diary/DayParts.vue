<script setup>
// 하루 걸음의 시간대 막대. 시간대 합이 하루 합계와 다르면(exact: false) 숫자 없이 막대만 보여 준다.
import PixIcon from './PixIcon.vue'

defineProps({
  parts: { type: Array, required: true }, // dayParts.js dayParts 결과
  exact: { type: Boolean, default: true },
})
const num = (n) => Math.round(n).toLocaleString('ko-KR')
</script>

<template>
  <div>
    <ul class="parts">
      <li v-for="p in parts" :key="p.name">
        <PixIcon :name="p.icon" :size="24" />
        <span>{{ p.name }}</span>
        <span class="parts__bar" aria-hidden="true"><span :style="{ width: `${p.pct}%`, background: p.color }" /></span>
        <b v-if="exact">{{ num(p.steps) }}</b>
      </li>
    </ul>
    <p v-if="!exact" class="tiny parts__note">시간대 기록이 하루 합계와 달라서 숫자 없이 보여 드려요.</p>
  </div>
</template>

<style scoped>
.parts {
  display: grid;
  gap: 7px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.parts li {
  display: grid;
  grid-template-columns: 24px 34px minmax(0, 1fr) auto;
  gap: 10px;
  align-items: center;
  font-size: 13px;
}
.parts__bar {
  height: 12px;
  border-radius: 6px;
  background: var(--paper-2);
  overflow: hidden;
}
.parts__bar span {
  display: block;
  height: 100%;
  border-radius: 6px;
}
.parts b {
  min-width: 48px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.parts__note {
  margin: 6px 0 0;
}
</style>
