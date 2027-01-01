<script setup>
// 하루하루의 첫 장: 기억할 날 목차(펼친 두 쪽). 한 줄에 그날의 사진 · 날짜 · 대표 까닭(+ 다른 까닭). 날이 많으면 목차 쪽이 늘어난다.
import { computed } from 'vue'
import PixIcon from './PixIcon.vue'
import WhyPhoto from './WhyPhoto.vue'

const props = defineProps({
  days: { type: Array, default: () => [] }, // 특별한 날 전부 [{ day, why }]
  page: { type: Number, default: 0 },
  perLeaf: { type: Number, default: 6 },
  total: { type: Number, default: 0 }, // 일기 전체 날 수
  fileMode: { type: Boolean, default: false },
})
const emit = defineEmits(['jump', 'calendar'])

const md = (iso) => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`
const multiYear = computed(() => new Set(props.days.map((x) => x.day.date.slice(0, 4))).size > 1)
const start = computed(() => props.page * props.perLeaf * 2)
const leaves = computed(() => [0, 1].map((i) => props.days.slice(start.value + i * props.perLeaf, start.value + (i + 1) * props.perLeaf)))
const pages = computed(() => Math.max(1, Math.ceil(props.days.length / (props.perLeaf * 2))))
const trips = computed(() => props.days.filter((x) => x.why[0].kind === 'trip').length)
const TILT = [-2, 2.4, -1.6, 1.8, -2.6, 1.2]
</script>

<template>
  <section v-for="(rows, leaf) in leaves" :key="leaf" class="leaf leaf--fill" :class="{ 'leaf--plain': leaf }">
    <template v-if="!leaf">
      <p class="leaf__kicker">하루하루{{ pages > 1 ? ` ${page + 1} / ${pages}` : '' }}</p>
      <h2 class="leaf__title hand">기억할 날 {{ days.length }}장</h2>
      <p class="muted intro">일기 {{ total }}일 가운데 처음, 상장, 새 펫{{ fileMode ? ', 여행' : '' }}이 있는 날만 모았어요.</p>
    </template>
    <div v-if="rows.length || !leaf" class="board idx grow">
      <ol v-if="rows.length">
        <li v-for="(x, i) in rows" :key="x.day.date">
          <button type="button" class="idx__b" @click="emit('jump', x.day.date)">
            <span class="idx__pic" :style="{ '--r': `${TILT[(i + leaf) % TILT.length]}deg` }"><WhyPhoto :day="x.day" :why="x.why[0]" /></span>
            <span class="idx__tx">
              <small>{{ multiYear ? `${x.day.date.slice(0, 4)}년 ` : '' }}{{ md(x.day.date) }} {{ x.day.weekday }}요일</small>
              <b class="hand">{{ x.why[0].title }}</b>
              <span v-for="w in x.why.slice(1)" :key="w.title" class="idx__more"><PixIcon :name="w.art" :size="16" />{{ w.title }}</span>
            </span>
          </button>
        </li>
      </ol>
      <p v-else class="muted idx__none">아직 기억할 날이 없어요.<br />달력에서 하루씩 열어 볼 수 있어요.</p>
    </div>
    <div v-if="leaf" class="more" :class="{ 'more--alone': !rows.length }">
      <span><template v-if="trips">구글 지도 덕분에 여행 {{ trips }}일이 더해졌어요.<br /></template>다른 날은 달력에서 열어 볼 수 있어요.</span>
      <button type="button" class="cbtn cbtn--ghost" @click="emit('calendar')">달력 보기</button>
    </div>
  </section>
</template>

<style scoped>
.intro {
  margin: 6px 0 14px;
  font-size: 13px;
  word-break: keep-all;
}
.idx {
  padding: 12px 12px 14px;
}
.idx ol {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.idx__b {
  display: grid;
  grid-template-columns: 92px minmax(0, 1fr);
  gap: 16px;
  align-items: center;
  width: 100%;
  padding: 7px 10px;
  border: 0;
  border-radius: 12px;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.idx__b:hover {
  background: rgba(255, 255, 255, 0.79);
}
.idx__pic {
  display: block;
  padding: 4px 4px 7px;
  background: #fff;
  box-shadow:
    0 1px 1px rgba(58, 46, 38, 0.15),
    0 4px 9px rgba(58, 46, 38, 0.14);
  transform: rotate(var(--r));
}
.idx__tx {
  display: grid;
  gap: 1px;
  min-width: 0;
}
.idx__tx small {
  font-size: 13px;
  color: var(--pen-2);
}
.idx__tx b {
  font-size: 16px;
  line-height: 1.4;
  word-break: keep-all;
  overflow-wrap: anywhere;
}
.idx__more {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 13px;
  color: var(--pen-2);
  word-break: keep-all;
}
.idx__none {
  margin: auto;
  text-align: center;
}
.more {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  margin-top: 14px;
  font-size: 14px;
  color: var(--pen-2);
  word-break: keep-all;
}
.more .cbtn {
  flex: none;
}
.more--alone {
  margin-block: auto;
}
@media (max-width: 520px) {
  .idx {
    padding: 10px 6px;
  }
  .idx__b {
    grid-template-columns: 78px minmax(0, 1fr);
    gap: 12px;
    padding: 6px 4px;
  }
  .idx__tx b {
    font-size: 15px;
  }
}
</style>
