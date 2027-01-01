<script setup>
// 돌아보기 안의 네 단계: 요약 · 상장 · 일상 · 달력
defineProps({ tier: { type: String, default: 'summary' } })
const emit = defineEmits(['update:tier'])
const TIERS = [
  { id: 'summary', label: '요약' },
  { id: 'awards', label: '상장' },
  { id: 'daily', label: '일상' },
  { id: 'calendar', label: '달력' },
]
</script>

<template>
  <div class="tiers" role="tablist" aria-label="돌아보기 단계">
    <button v-for="t in TIERS" :key="t.id" type="button" role="tab" class="tier" :class="{ 'tier--on': tier === t.id }" :aria-selected="tier === t.id" @click="emit('update:tier', t.id)">
      {{ t.label }}
    </button>
  </div>
</template>

<style scoped>
.tiers {
  display: inline-flex;
  align-self: flex-start;
  gap: 2px;
  padding: 3px;
  border-radius: 999px;
  background: var(--paper-2);
}
.tier {
  min-height: 32px;
  padding: 0 16px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--pen-2);
  font: inherit;
  font-size: 13px;
  font-weight: 800;
  cursor: pointer;
}
.tier--on {
  background: var(--ink);
  color: #fff;
}
@media (max-width: 420px) {
  .tier {
    padding: 0 13px;
  }
}
</style>
