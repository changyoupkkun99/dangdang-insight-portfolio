<script setup>
// 로딩(스켈레톤) · 결과 없음 · 오류(+다시 시도) 세 상태를 그리는 공통 블록.
// state가 'ready'이면 기본 슬롯을 그린다. 오류 문구는 서버 message를 그대로 쓴다.
import { computed } from 'vue'
import { errorDetail, errorText, isCalmError } from '../lib/errors.js'

const props = defineProps({
  state: { type: String, required: true }, // loading | empty | error | ready | idle
  error: { type: Object, default: null },
  emptyText: { type: String, default: '보여 드릴 기록이 없어요.' },
  messages: { type: Object, default: () => ({}) },
  rows: { type: Number, default: 3 },
  retry: { type: Boolean, default: true },
})
const emit = defineEmits(['retry'])

const text = computed(() => errorText(props.error, props.messages))
const detail = computed(() => errorDetail(props.error))
const calm = computed(() => isCalmError(props.error))
const widths = computed(() => Array.from({ length: props.rows }, (_, i) => `${92 - ((i * 17) % 40)}%`))
</script>

<template>
  <div v-if="state === 'loading'" class="state state--loading" role="status" aria-live="polite" aria-busy="true">
    <span class="sr-only">불러오는 중이에요.</span>
    <span v-for="(w, i) in widths" :key="i" class="skeleton" :style="{ width: w }" />
  </div>
  <div v-else-if="state === 'empty'" class="state state--empty" role="status">
    <slot name="empty">
      <p class="state__text">{{ emptyText }}</p>
    </slot>
  </div>
  <div
    v-else-if="state === 'error'"
    class="state state--error"
    :class="{ 'state--calm': calm }"
    :role="calm ? 'status' : 'alert'"
    :data-code="error?.code"
  >
    <p class="state__text">{{ text }}</p>
    <p v-if="detail" class="state__detail">{{ detail }}</p>
    <button v-if="retry" type="button" class="btn btn--small" @click="emit('retry')">다시 시도</button>
  </div>
  <slot v-else-if="state === 'ready'" />
</template>

<style scoped>
.state {
  padding: 16px 2px;
}
.state--loading {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.state--empty,
.state--error {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
}
.state__text {
  margin: 0;
  color: var(--ink-2);
  font-size: 16px;
}
.state--error .state__text {
  color: var(--ink);
  font-weight: 600;
}
.state--calm .state__text {
  font-weight: 500;
}
.state__detail {
  margin: 0;
  color: var(--ink-3);
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.state--error .btn {
  margin-top: 6px;
}
</style>
