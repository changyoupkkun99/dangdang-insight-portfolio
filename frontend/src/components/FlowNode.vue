<script setup>
// 흐름 그림의 한 단계: 이름, 상태, 큰 숫자, 한 줄 설명. 화면을 열어 둔 동안 늘어난 만큼 옆에 적는다.
import { computed } from 'vue'
import { formatNumber } from '../lib/format.js'
import { STAGE_STATUS } from '../lib/labels.js'

const props = defineProps({
  stage: { type: Object, required: true }, // { key, name, tech, status, count, count_label }
  what: { type: String, default: '' }, // 하는 일
  line: { type: String, default: '' }, // 지금 상황 한 줄
  gain: { type: Number, default: 0 },
})
const has = computed(() => typeof props.stage.count === 'number')
</script>

<template>
  <li class="node" :data-key="stage.key" :data-status="stage.status">
    <p class="node__head">
      <strong>{{ stage.name }}</strong>
      <span class="node__state" :class="`node__state--${stage.status}`"><span class="dot" :class="`dot--${stage.status}`" aria-hidden="true" />{{ STAGE_STATUS[stage.status] ?? stage.status }}</span>
    </p>
    <p class="node__what">{{ what || stage.tech }}</p>
    <p class="node__count num">
      {{ has ? formatNumber(stage.count) : '-' }}<span v-if="gain > 0" class="node__gain">+{{ formatNumber(gain) }}</span>
    </p>
    <p class="node__label">{{ stage.count_label || '지금은 읽을 수 없어요' }}</p>
    <p v-if="line" class="node__line num">{{ line }}</p>
  </li>
</template>

<style scoped>
.node {
  position: relative;
  min-width: 0;
  padding: 20px 22px;
  border-radius: 24px;
  background: var(--inset);
}
.node p {
  margin: 0;
}
.node .node__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 18px;
}
.node__head strong {
  font-weight: 800;
  letter-spacing: -0.02em;
}
.node__state {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  color: var(--ink-2);
  white-space: nowrap;
}
.node__state--down {
  color: var(--down);
}
.node__state--warn,
.node__state--late {
  color: var(--warn);
}
.node__what {
  font-size: 14px;
  color: var(--ink-2);
}
.node .node__count {
  margin-top: 14px;
  font-size: 32px;
  font-weight: 800;
  line-height: 1.2;
  letter-spacing: -0.04em;
}
.node__gain {
  margin-left: 6px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--hit);
  font-size: 14px;
  letter-spacing: 0;
  vertical-align: 6px;
}
.node__label {
  font-size: 13px;
  color: var(--ink-3);
}
.node .node__line {
  margin-top: 10px;
  font-size: 14px;
  color: var(--ink-2);
}
@media (max-width: 860px) {
  .node {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    column-gap: 12px;
    padding: 14px 16px;
    border-radius: 20px;
  }
  .node .node__head {
    grid-column: 1 / -1;
    font-size: 16px;
  }
  .node__what {
    align-self: end;
    font-size: 13px;
  }
  .node .node__count {
    grid-row: 2;
    grid-column: 2;
    margin-top: 0;
    font-size: 22px;
    text-align: right;
  }
  .node__label {
    grid-column: 2;
    grid-row: 3;
    font-size: 12px;
    text-align: right;
  }
  .node .node__line {
    grid-column: 1;
    grid-row: 3;
    margin-top: 0;
    font-size: 13px;
  }
}
</style>
