<script setup>
// 펼친 일기장: 커피색 가죽 표지 위에 종이 두 쪽(넓은 화면) 또는 한 쪽(좁은 화면).
// 기본 슬롯에는 .leaf 두 개(왼쪽·오른쪽 쪽)를 넣는다. 장을 넘길 때 종이 한 장이 책등을 축으로 넘어간다.
// 넘기기: 모서리 버튼 · 키보드 ←/→ · 손가락으로 밀기. 책갈피(tabs)로 묶음을 바꾼다.
// back(선택): 왼쪽 위에서 삐져나온 돌아가기 리본("← 달력"). 누르면 back을 알린다.
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps({
  tabs: { type: Array, default: () => [] }, // [{ id, label }]
  tab: { type: String, default: '' },
  pageKey: { type: String, default: '' }, // 바뀌면 넘기는 그림을 보여 준다
  direction: { type: String, default: 'next' }, // next | prev
  canPrev: { type: Boolean, default: false },
  canNext: { type: Boolean, default: false },
  pageLabel: { type: String, default: '' }, // 아래 가운데 쪽 번호
  back: { type: String, default: '' }, // 돌아가기 리본 글자(없으면 안 보임)
})
const emit = defineEmits(['update:tab', 'prev', 'next', 'back'])

const turning = ref('')
let timer = 0
const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

watch(
  () => props.pageKey,
  (now, before) => {
    if (!before || reduce) return
    clearTimeout(timer)
    turning.value = ''
    requestAnimationFrame(() => {
      turning.value = props.direction === 'prev' ? 'prev' : 'next'
      timer = setTimeout(() => (turning.value = ''), 650)
    })
  },
)

function onKey(e) {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
  const t = e.target
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
  if (e.key === 'ArrowLeft' && props.canPrev) emit('prev')
  else if (e.key === 'ArrowRight' && props.canNext) emit('next')
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  clearTimeout(timer)
})

// 손가락으로 밀기(가로로 60px 이상, 세로보다 많이)
let sx = null
let sy = 0
function down(e) {
  if (e.pointerType === 'mouse') return
  sx = e.clientX
  sy = e.clientY
}
function up(e) {
  if (sx == null) return
  const dx = e.clientX - sx
  const dy = e.clientY - sy
  sx = null
  if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy)) return
  if (dx < 0 && props.canNext) emit('next')
  if (dx > 0 && props.canPrev) emit('prev')
}
</script>

<template>
  <div class="book">
    <nav v-if="tabs.length" class="ribbons" aria-label="일기장 책갈피">
      <button
        v-for="t in tabs"
        :key="t.id"
        type="button"
        class="ribbon"
        :class="{ 'ribbon--on': t.id === tab }"
        :aria-current="t.id === tab ? 'page' : undefined"
        @click="emit('update:tab', t.id)"
      >
        {{ t.label }}
      </button>
    </nav>

    <button v-if="back" type="button" class="backmark" @click="emit('back')">← {{ back }}</button>

    <div class="cover">
      <div class="spread" @pointerdown="down" @pointerup="up">
        <slot />
        <div class="spine" aria-hidden="true" />
        <div v-if="turning" :key="pageKey" class="sheet" :class="`sheet--${turning}`" aria-hidden="true" />
      </div>

      <div class="foot">
        <button type="button" class="corner" :disabled="!canPrev" aria-label="앞 장" @click="emit('prev')">◀</button>
        <span class="foot__page">{{ pageLabel }}</span>
        <button type="button" class="corner" :disabled="!canNext" aria-label="다음 장" @click="emit('next')">▶</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.book {
  position: relative;
}
.cover {
  padding: 0 0 14px;
  border-radius: var(--radius-card);
  background: var(--card);
}
.spread {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  min-height: 640px;
  border-radius: var(--radius-card) var(--radius-card) 0 0;
  overflow: hidden;
  perspective: 2200px;
  touch-action: pan-y;
}
.spread > :deep(.leaf:first-child) {
  box-shadow: inset -20px 0 26px -22px rgba(32, 32, 32, 0.14);
}
.spread > :deep(.leaf:nth-child(2)) {
  box-shadow: inset 20px 0 26px -22px rgba(32, 32, 32, 0.14);
}
.spine {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  width: 2px;
  margin-left: -1px;
  background: var(--line);
  pointer-events: none;
}

/* 넘어가는 종이 한 장: 반투명한 그림자 띠로만 그린다.
   (예전에는 불투명한 빈 종이색이라, 뒤로 넘길 때 이미 바뀐 왼쪽 쪽을 0.6초 동안 가려 한 순간 빈 쪽처럼 보였다) */
.sheet {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 50%;
  background: linear-gradient(90deg, rgba(32, 32, 32, 0.12), rgba(255, 255, 255, 0.28) 45%, rgba(32, 32, 32, 0.08));
  transform-style: preserve-3d;
  pointer-events: none;
  z-index: 3;
}
.sheet--next {
  left: 50%;
  transform-origin: left center;
  animation: turn-next 0.62s cubic-bezier(0.45, 0.05, 0.3, 1) forwards;
}
.sheet--prev {
  left: 0;
  transform-origin: right center;
  animation: turn-prev 0.62s cubic-bezier(0.45, 0.05, 0.3, 1) forwards;
}
@keyframes turn-next {
  0% {
    transform: rotateY(0deg);
    filter: brightness(1);
    opacity: 1;
  }
  50% {
    filter: brightness(0.82);
  }
  85% {
    opacity: 1;
  }
  100% {
    transform: rotateY(-180deg);
    filter: brightness(1);
    opacity: 0;
  }
}
@keyframes turn-prev {
  0% {
    transform: rotateY(0deg);
    opacity: 1;
  }
  50% {
    filter: brightness(0.82);
  }
  85% {
    opacity: 1;
  }
  100% {
    transform: rotateY(180deg);
    opacity: 0;
  }
}

.foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 20px 0;
  color: var(--ink-2);
}
.foot__page {
  font-size: 13px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.corner {
  width: 44px;
  height: 40px;
  border: 0;
  border-radius: 999px;
  background: var(--chip);
  color: var(--ink);
  font-size: 13px;
  cursor: pointer;
}
.corner:hover:not(:disabled) {
  background: var(--chip-hover);
}
.corner:disabled {
  opacity: 0.3;
  cursor: default;
}

/* 책갈피: 책 위 한 줄. 고른 쪽은 검정 */
.backmark {
  display: inline-flex;
  align-items: center;
  min-height: 36px;
  margin: 0 0 10px;
  padding: 0 16px;
  border: 0;
  border-radius: 999px;
  background: var(--chip);
  color: var(--ink);
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.backmark:hover {
  background: var(--chip-hover);
}
.ribbons {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 12px;
}
.ribbon {
  min-height: 40px;
  padding: 0 18px;
  border: 0;
  border-radius: 999px;
  background: var(--card);
  color: var(--ink-2);
  font: inherit;
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
}
.ribbon:hover {
  background: var(--chip-hover);
}
.ribbon--on,
.ribbon--on:hover {
  background: var(--ink);
  color: #fff;
}

@media (max-width: 820px) {
  .spread {
    grid-template-columns: minmax(0, 1fr);
    min-height: 0;
  }
  .spine {
    display: none;
  }
  /* 한 쪽씩 이어지는 좁은 화면에는 접힌 자리가 없다 */
  .spread > :deep(.leaf:first-child),
  .spread > :deep(.leaf:nth-child(2)) {
    box-shadow: none;
  }
  .sheet {
    width: 100%;
  }
  .sheet--next {
    left: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .sheet {
    display: none;
  }
}
</style>
