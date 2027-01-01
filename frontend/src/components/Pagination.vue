<script setup>
import { computed } from 'vue'

const props = defineProps({
  page: { type: Number, required: true },
  size: { type: Number, required: true },
  total: { type: Number, required: true },
})
const emit = defineEmits(['change'])

const pages = computed(() => Math.max(1, Math.ceil(props.total / props.size)))
const visible = computed(() => {
  const out = []
  const start = Math.max(1, Math.min(props.page - 2, pages.value - 4))
  for (let p = start; p <= Math.min(pages.value, start + 4); p += 1) out.push(p)
  return out
})
</script>

<template>
  <nav v-if="pages > 1" class="pager" aria-label="페이지">
    <button type="button" class="chip" :disabled="page <= 1" @click="emit('change', page - 1)">이전</button>
    <button
      v-for="p in visible"
      :key="p"
      type="button"
      class="chip"
      :class="{ 'chip--on': p === page }"
      :aria-current="p === page ? 'page' : undefined"
      @click="emit('change', p)"
    >
      {{ p }}
    </button>
    <button type="button" class="chip" :disabled="page >= pages" @click="emit('change', page + 1)">다음</button>
    <span class="pager__info">{{ page }} / {{ pages }}쪽</span>
  </nav>
</template>

<style scoped>
.pager {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin-top: 24px;
}
.pager__info {
  margin-left: 8px;
  font-size: 14px;
  color: var(--ink-2);
}
.pager .chip {
  height: 38px;
  background: var(--card);
}
.pager .chip:hover:not(:disabled) {
  background: var(--chip-hover);
}
.pager .chip--on,
.pager .chip--on:hover:not(:disabled) {
  background: var(--ink);
}
@media (max-width: 480px) {
  .pager .chip {
    padding: 0 12px;
  }
  .pager__info {
    flex-basis: 100%;
    margin: 4px 0 0;
    text-align: center;
  }
}
</style>
