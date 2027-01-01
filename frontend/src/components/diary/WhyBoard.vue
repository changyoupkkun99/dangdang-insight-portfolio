<script setup>
// "왜 특별할까?" 판: 그날의 사진 + 까닭 목록. 상장이면 그 상장으로 가는 단추를 붙인다.
import { eul } from '../../lib/diary.js'
import PixIcon from './PixIcon.vue'
import PolaCard from './PolaCard.vue'
import WhyPhoto from './WhyPhoto.vue'

defineProps({
  day: { type: Object, required: true },
  why: { type: Array, required: true },
  index: { type: Number, default: 0 },
})
const emit = defineEmits(['award'])
const md = (iso) => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`
</script>

<template>
  <div class="board why">
    <PolaCard as="div" size="big" :index="index" :title="`${md(day.date)}의 우리`"><WhyPhoto :day="day" :why="why[0]" /></PolaCard>
    <div>
      <h3 class="lab" :style="{ '--tp': `var(--tape-${(index + 2) % 5})` }">왜 특별할까?</h3>
      <ul>
        <li v-for="w in why" :key="w.title">
          <PixIcon :name="w.art" :size="24" />
          <span>
            {{ w.title }}<small v-if="w.fact">{{ w.fact }}</small>
            <button v-if="w.award" type="button" class="why__go" :aria-label="`${eul(w.award.name)} 보기`" @click="emit('award', w.award.id)">{{ w.award.name }} 보기 ›</button>
          </span>
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.why {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
  gap: 22px;
  align-items: center;
  margin-bottom: 14px;
  padding: 22px 20px 20px;
}
.why .lab {
  margin-bottom: 12px;
}
.why ul {
  display: grid;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.why li {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  gap: 10px;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.5;
  word-break: keep-all;
  overflow-wrap: anywhere;
}
.why small {
  display: block;
  font-size: 13px;
  font-weight: 500;
  color: var(--pen-2);
}
.why__go {
  display: block;
  padding: 2px 0;
  border: 0;
  background: none;
  color: var(--pen-2);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  text-align: left;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
.why__go:hover {
  color: var(--ink);
}
@media (max-width: 520px) {
  .why {
    grid-template-columns: minmax(0, 1fr);
    gap: 18px;
    padding: 22px 16px 18px;
  }
  .why > :first-child {
    width: 78%;
    max-width: 260px;
    margin: 0 auto;
  }
}
</style>
