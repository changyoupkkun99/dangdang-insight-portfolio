<script setup>
// 곧 받을 상장 한 줄: 남은 양과 막대
import { leftText, progressPct, progressText } from '../../lib/awards.js'
import MedalArt from './MedalArt.vue'

defineProps({ award: { type: Object, required: true } })
</script>

<template>
  <div class="next">
    <MedalArt class="next__m" :art="award.art" :tier="award.tier" :size="40" off />
    <b class="next__t">{{ award.name }}까지 {{ leftText(award) }} 남았어요</b>
    <span class="next__bar" aria-hidden="true"><span :style="{ width: `${progressPct(award)}%` }" /></span>
    <span class="tiny next__n">{{ progressText(award) }}</span>
  </div>
</template>

<style scoped>
.next {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 3px 14px;
  align-items: center;
  padding: 12px 16px;
  border-radius: 16px;
  background: var(--inset);
}
.next + .next {
  margin-top: 8px;
}
.next__m {
  grid-row: span 3;
}
.next__t {
  font-size: 14px;
  word-break: keep-all;
}
.next__bar {
  height: 10px;
  border-radius: 5px;
  background: var(--chip);
  overflow: hidden;
}
.next__bar span {
  display: block;
  height: 100%;
  border-radius: 5px;
  background: var(--ink);
}
.next__n {
  font-variant-numeric: tabular-nums;
}
</style>
