<script setup>
// 다이어리에 붙인 사진 한 장: 마스킹테이프 · 흰 테두리 · 손글씨 제목. 기본 슬롯이 사진이다.
// date를 주면 귀퉁이에 뜯어낸 달력을 겹친다(휴대폰에서는 사진을 가려서 숨긴다. 날짜는 아래 글에도 있다).
import { computed } from 'vue'
import LeafCal from './LeafCal.vue'

const props = defineProps({
  as: { type: String, default: 'button' }, // button | div
  index: { type: Number, default: 0 }, // 기울기와 테이프 색
  title: { type: String, default: '' },
  caption: { type: String, default: '' },
  size: { type: String, default: '' }, // '' | big | small
  date: { type: String, default: null },
  empty: { type: Boolean, default: false }, // 아직 붙이지 못한 자리
})
const TILT = [-2, 2.4, -1.6, 1.8, -2.6, 1.2, -1.2, 2.2, -1.8, 2.6, -2.2, 1.5]
const look = computed(() => ({ '--r': `${TILT[props.index % TILT.length]}deg`, '--tp': `var(--tape-${props.index % 5})` }))
</script>

<template>
  <component :is="as" :type="as === 'button' ? 'button' : undefined" class="pola" :class="[size && `pola--${size}`, { 'pola--empty': empty }]" :style="look">
    <span v-if="!empty" class="tape" aria-hidden="true" />
    <LeafCal v-if="date" class="pola__cal" :date="date" />
    <span class="pola__pic"><slot /></span>
    <b class="pola__t hand">{{ title }}</b>
    <span v-if="caption" class="pola__c">{{ caption }}</span>
    <slot name="after" />
  </component>
</template>

<style scoped>
.pola {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  width: 100%;
  min-width: 0;
  padding: 8px 8px 9px;
  border: 0;
  border-radius: 3px;
  background: #fff;
  box-shadow:
    0 1px 1px rgba(58, 46, 38, 0.15),
    0 5px 12px rgba(58, 46, 38, 0.14);
  color: var(--pen);
  font: inherit;
  text-align: center;
  transform: rotate(var(--r, 0deg));
  transition: transform 0.15s;
}
button.pola {
  cursor: pointer;
}
button.pola:hover {
  z-index: 2;
  transform: rotate(0deg) translateY(-3px);
}
.pola__pic {
  display: block;
  width: 100%;
  margin-bottom: 5px;
  overflow: hidden;
  border-radius: 2px;
}
.pola__t {
  max-width: 100%;
  font-size: 15px;
  line-height: 1.35;
  word-break: keep-all;
  overflow-wrap: anywhere;
}
.pola__c {
  font-size: 13px;
  line-height: 1.4;
  color: var(--pen-2);
  word-break: keep-all;
  text-wrap: balance;
}
.pola > .tape {
  position: absolute;
  z-index: 1;
  top: -10px;
  left: 50%;
  width: 62px;
  height: 20px;
  margin-left: -31px;
  transform: rotate(-4deg);
}
.pola__cal {
  position: absolute;
  z-index: 1;
  right: -9px;
  bottom: -12px;
  transform: rotate(7deg);
}
.pola--big {
  padding: 12px 12px 14px;
}
.pola--big .pola__t {
  font-size: 21px;
}
.pola--big .pola__c {
  font-size: 14px;
}
.pola--big > .tape {
  width: 92px;
  height: 24px;
  margin-left: -46px;
}
.pola--small {
  padding: 5px 5px 8px;
}
.pola--small .pola__t {
  font-size: 13px;
}
.pola--small > .tape {
  top: -8px;
  width: 44px;
  height: 16px;
  margin-left: -22px;
}
.pola--empty {
  background: none;
  box-shadow: none;
  outline: 2px dashed #b9a897;
  outline-offset: -2px;
  transform: none;
}
.pola--empty .pola__pic {
  filter: grayscale(1) contrast(0.5) brightness(1.4);
  opacity: 0.5;
}
@media (max-width: 520px) {
  .pola {
    padding: 5px 5px 8px;
  }
  .pola__t {
    font-size: 14px;
  }
  .pola--big {
    padding: 8px 8px 10px;
  }
  .pola--big .pola__t {
    font-size: 16px;
  }
  .pola--big .pola__c {
    font-size: 13px;
  }
  .pola--small .pola__t {
    font-size: 13px;
  }
  .pola__cal {
    display: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .pola {
    transition: none;
  }
}
</style>
