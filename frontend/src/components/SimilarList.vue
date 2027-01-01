<script setup>
// 가장 비슷한 산책러들의 평균 한 줄(소울메이트도 들어 있다). 닉네임으로 비슷한 정도를 물을 수 있어 한 사람씩은 보이지 않는다.
import { formatNumber } from '../lib/format.js'

defineProps({
  group: { type: Object, required: true }, // { count, avg_steps, peak_day_part }
})
</script>

<template>
  <p class="similar">
    나와 비슷한 {{ group.count }}명은 {{ group.peak_day_part ? `주로 ${group.peak_day_part}에, ` : '' }}하루 평균 약
    <strong class="num">{{ formatNumber(group.avg_steps) }}</strong>걸음 걸어요.
  </p>
</template>

<style scoped>
.similar {
  margin: 0;
  padding: 14px 20px;
  border-radius: 18px;
  background: var(--inset);
  font-size: 15px;
  line-height: 1.6;
  color: var(--ink-2);
}
.similar strong {
  font-size: 19px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--ink);
}
@media (max-width: 860px) {
  .similar {
    padding: 12px 16px;
    font-size: 14px;
  }
}
</style>
