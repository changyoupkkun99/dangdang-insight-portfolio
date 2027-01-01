<script setup>
// 뜯어낸 달력 한 장: 달 · 날 · 요일
import { computed } from 'vue'
import { weekdayOf } from '../../lib/diary.js'

const props = defineProps({ date: { type: String, required: true } })
const month = computed(() => Number(props.date.slice(5, 7)))
const day = computed(() => Number(props.date.slice(8, 10)))
</script>

<template>
  <span class="lcal" aria-hidden="true">
    <span class="lcal__m">{{ month }}월</span>
    <b class="lcal__d hand">{{ day }}</b>
    <span class="lcal__w">{{ weekdayOf(date) }}</span>
  </span>
</template>

<style scoped>
.lcal {
  display: flex;
  flex: none;
  flex-direction: column;
  align-items: center;
  width: 58px;
  padding-bottom: 4px;
  border-radius: 4px;
  overflow: hidden;
  background: #fffdf5;
  box-shadow:
    0 1px 1px rgba(58, 46, 38, 0.2),
    0 4px 9px rgba(58, 46, 38, 0.19);
  line-height: 1.1;
  transform: rotate(-4deg);
}
.lcal__m {
  width: 100%;
  padding: 3px 0;
  background: #b8483c;
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  line-height: 1.2;
  text-align: center;
}
.lcal__d {
  margin-top: 4px;
  font-size: 26px;
}
.lcal__w {
  font-size: 13px;
  color: var(--pen-2);
}
</style>
