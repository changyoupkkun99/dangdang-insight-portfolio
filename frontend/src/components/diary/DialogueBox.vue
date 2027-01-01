<script setup>
// 게임 대화창 모양: 왼쪽 큰 초상화(+이름표), 오른쪽 한 줄씩 타자 치듯 나오는 말. 누르면 다음 줄.
// 움직임 줄이기 설정이면 글자를 한 번에 보여 준다. 초상화는 앱 펫 그림(64×64)을 정수배로 그리고, 기분은 초상화 바탕색과 읽어 주는 글로 보여 준다.
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { MOCHI_PORTRAIT, expressionLabel, normalizeExpression } from '../../lib/mochi.js'

const props = defineProps({
  lines: { type: Array, default: () => [] },
  expression: { type: String, default: 'neutral' },
  name: { type: String, default: '모찌' },
  portrait: { type: String, default: MOCHI_PORTRAIT },
  compact: { type: Boolean, default: false },
})
const emit = defineEmits(['done'])

const index = ref(0)
const shown = ref(0)
let timer = 0
const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// 큰 대화창은 2배(128px), 작은 대화창은 1배(64px)
const portraitPx = computed(() => (props.compact ? 64 : 128))
const line = computed(() => String(props.lines[index.value] ?? ''))
const typing = computed(() => shown.value < line.value.length)
const last = computed(() => index.value >= props.lines.length - 1)

function type() {
  clearInterval(timer)
  if (reduce) {
    shown.value = line.value.length
    return
  }
  shown.value = 0
  timer = setInterval(() => {
    shown.value += 1
    if (shown.value >= line.value.length) clearInterval(timer)
  }, 26)
}

function advance() {
  if (typing.value) {
    clearInterval(timer)
    shown.value = line.value.length
    return
  }
  if (last.value) {
    emit('done')
    return
  }
  index.value += 1
  type()
}

watch(
  () => props.lines.join('\n'),
  () => {
    index.value = 0
    type()
  },
  { immediate: true },
)
onBeforeUnmount(() => clearInterval(timer))
</script>

<template>
  <div class="dlg" :class="{ 'dlg--compact': compact }">
    <div class="dlg__face">
      <div class="dlg__frame" :class="`mood--${normalizeExpression(expression)}`">
        <img class="dlg__img" :src="portrait" :width="portraitPx" :height="portraitPx" :alt="`${name}, ${expressionLabel(expression)}`" />
      </div>
      <span class="dlg__name">{{ name }}</span>
    </div>
    <button type="button" class="dlg__talk" :aria-label="last && !typing ? '대화 끝' : '다음 말 보기'" @click="advance">
      <span class="dlg__text" aria-live="polite">{{ line.slice(0, shown) }}<span class="dlg__ghost" aria-hidden="true">{{ line.slice(shown) }}</span></span>
      <span class="dlg__foot">
        <span class="dlg__count">{{ lines.length ? `${index + 1}/${lines.length}` : '' }}</span>
        <span v-if="!typing && !last" class="dlg__next" aria-hidden="true">▼</span>
      </span>
    </button>
  </div>
</template>

<style scoped>
.dlg {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 12px;
  align-items: stretch;
  padding: 12px;
  border-radius: var(--radius-inner);
  background: var(--inset);
}
.dlg__face {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}
.dlg__frame {
  display: grid;
  place-items: end center;
  padding: 8px 8px 4px;
  border-radius: 14px;
  background: var(--mood-bg, var(--chip));
}
.dlg__img {
  display: block;
  image-rendering: pixelated;
}
.dlg__name {
  color: var(--ink);
  font-family: 'Galmuri11', var(--font);
  font-size: 12px;
  font-weight: 700;
}
.dlg__talk {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-height: 100%;
  padding: 12px 14px 8px;
  border: 0;
  border-radius: 14px;
  background: var(--card);
  color: var(--pen);
  font: inherit;
  font-size: 15px;
  line-height: 1.6;
  text-align: left;
  cursor: pointer;
}
.dlg__ghost {
  visibility: hidden;
}
.dlg__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 6px;
  font-size: 11px;
  color: var(--pen-3);
}
.dlg__next {
  color: var(--coffee-700);
  animation: blink 0.9s steps(2) infinite;
}
@keyframes blink {
  50% {
    opacity: 0;
  }
}
.dlg--compact .dlg__talk {
  font-size: 14px;
}
@media (max-width: 420px) {
  .dlg {
    gap: 8px;
    padding: 8px;
  }
  .dlg__img {
    width: 64px;
    height: 64px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .dlg__next {
    animation: none;
  }
}
</style>
