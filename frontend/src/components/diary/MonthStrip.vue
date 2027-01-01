<script setup>
// 하루 장 아래의 날짜 띠: 같은 달의 특별한 날만. 누르면 그날 장으로 간다.
defineProps({
  date: { type: String, required: true }, // 지금 보는 날
  days: { type: Array, default: () => [] }, // 같은 달의 특별한 날들
})
const emit = defineEmits(['jump'])
</script>

<template>
  <div v-if="days.length">
    <h3 class="leaf__sub">{{ Number(date.slice(5, 7)) }}월의 특별한 날</h3>
    <div class="strip">
      <button
        v-for="d in days"
        :key="d.date"
        type="button"
        class="strip__d"
        :class="{ 'strip__d--on': d.date === date, 'strip__d--trip': d.trip }"
        :aria-current="d.date === date ? 'date' : undefined"
        :aria-label="`${Number(d.date.slice(5, 7))}월 ${Number(d.date.slice(8))}일`"
        @click="emit('jump', d.date)"
      >
        {{ Number(d.date.slice(8)) }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.strip {
  display: flex;
  margin-bottom: 2px;
  flex-wrap: wrap;
  gap: 4px;
}
.strip__d {
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 8px;
  background: var(--paper-2);
  color: var(--pen-2);
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.strip__d:hover {
  background: var(--latte);
}
.strip__d--trip {
  box-shadow: inset 0 -3px 0 var(--c2);
}
.strip__d--on,
.strip__d--on:hover {
  background: var(--coffee-700);
  color: var(--paper);
}
</style>
