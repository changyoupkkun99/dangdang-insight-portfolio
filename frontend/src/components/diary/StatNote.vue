<script setup>
// 통계 답에 붙는 쪽지: 숫자 칸(tiles)이나 비교 막대(bars). 값은 내 통계 화면과 같은 응답에서 온다(lib/statAsk.js).
import { computed } from 'vue'
import PixIcon from './PixIcon.vue'

const props = defineProps({ note: { type: Object, required: true } })
const max = computed(() => Math.max(1, ...(props.note.bars ?? []).map((b) => b.value)))
const num = (n) => Math.round(n).toLocaleString('ko-KR')
</script>

<template>
  <div class="snote">
    <p class="snote__k"><PixIcon name="hill" :size="16" />내 통계에서 찾았어요<template v-if="note.caption">, {{ note.caption }}</template></p>
    <ul v-if="note.tiles" class="snote__tiles">
      <li v-for="t in note.tiles" :key="t.label"><span>{{ t.label }}</span><b>{{ t.value }}</b></li>
    </ul>
    <ul v-else class="snote__bars">
      <li v-for="b in note.bars" :key="b.label" :class="{ 'snote__bar--on': b.on }">
        <span>{{ b.label }}</span>
        <span class="snote__track" aria-hidden="true"><span :style="{ width: `${(b.value / max) * 100}%` }" /></span>
        <b>{{ num(b.value) }}{{ note.unit }}</b>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.snote {
  margin-top: 10px;
  padding: 11px 13px 12px;
  border-radius: 12px;
  background: var(--card);
  box-shadow: inset 0 0 0 1px var(--chip-hover);
}
.snote__k {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 0 9px;
  font-size: 13px;
  font-weight: 700;
  color: var(--pen-2);
  word-break: keep-all;
}
.snote ul {
  display: grid;
  gap: 7px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.snote .snote__tiles {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 16px;
}
.snote__tiles span {
  display: block;
  font-size: 13px;
  color: var(--pen-2);
}
.snote__tiles b {
  font-size: 17px;
  word-break: keep-all;
}
.snote__bars li {
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr) 76px;
  gap: 10px;
  align-items: center;
  font-size: 13px;
}
.snote__track {
  height: 12px;
  border-radius: 4px;
  background: var(--inset);
  overflow: hidden;
}
.snote__track span {
  display: block;
  height: 100%;
  border-radius: 4px;
  background: #b9bdc7;
}
.snote__bar--on .snote__track span {
  background: var(--c2);
}
.snote__bars b {
  text-align: right;
  font-variant-numeric: tabular-nums;
}
@media (max-width: 520px) {
  .snote__bars li {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 3px 10px;
  }
  .snote__track {
    grid-row: 2;
    grid-column: 1 / -1;
  }
}
</style>
