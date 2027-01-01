<script setup>
// 하루 흐름: 들른 곳을 산책길처럼 위에서 아래로 잇는다. 시간대마다 옅은 띠, 왼쪽 칸에는 점선 길과 번호 돌,
// 오른쪽에는 도착 시각 | 머문 시간 막대 | 머문 시간. 자리와 글은 모두 dayFlow.js가 기록에서 정한다(상자 높이를 재지 않는다).
// 돌의 번호는 「걸은 길」 카드(RouteWalk.vue)의 핀 번호와 같다. 종류를 아는 곳(집 · 카페 …)은 번호 대신 아이콘.
// 읽어 주는 글은 시간 차례대로 "2번, 14:05, 12분"이고, 점선 · 막대 · 띠는 꾸밈이다. 구간의 거리와 시간은 읽어 주는 글과 title에 있다.
import { computed } from 'vue'
import HeroFace from './HeroFace.vue'
import PixIcon from './PixIcon.vue'
import VisitIcon from './VisitIcon.vue'
import { dayFlow } from './dayFlow.js'

const props = defineProps({
  date: { type: String, required: true }, // 'YYYY-MM-DD'(한국 날짜)
  events: { type: Array, default: () => [] }, // dayFlow.js의 events
  city: { type: String, default: null }, // 여행한 날의 도시
  pet: { type: Object, default: null }, // 그날의 펫 { portrait }
})
const flow = computed(() => dayFlow(props.events, { date: props.date, city: props.city }))
</script>

<template>
  <div class="clock">
    <p v-if="!flow" class="muted clock__none">이날은 머문 곳과 이동 기록이 없어요.</p>
    <template v-else>
      <p class="clock__head">
        <b>{{ flow.title }}</b><span>{{ flow.sub }}</span>
      </p>
      <div class="clock__map" :style="{ height: `${flow.height}px` }">
        <div v-for="b in flow.bands" :key="b.name" class="clock__band" :style="{ top: `${b.top}px`, height: `${b.height}px`, background: b.wash }" aria-hidden="true" />
        <svg class="clock__road" width="80" :height="flow.height" aria-hidden="true">
          <path v-for="r in flow.roads" :key="r.key" :d="r.d" fill="none" :stroke="r.color" :stroke-width="r.width" stroke-linecap="round" stroke-dasharray="0.1 6" />
        </svg>
        <ol class="clock__list" aria-label="하루 흐름">
          <template v-for="x in flow.items" :key="x.key">
            <li v-if="x.kind === 'band'" class="clock__part" :style="{ top: `${x.top + 5}px`, color: x.ink }">
              <PixIcon :name="x.icon" :size="18" />
              <b>{{ x.name }}</b>
              <span v-if="x.text" class="clock__sum">{{ x.text }}</span>
            </li>
            <li v-else-if="x.kind === 'stop'" class="clock__stop" :class="{ 'clock__stop--best': x.best }" :style="{ top: `${x.top}px` }">
              <span class="sr-only">{{ x.read }}</span>
              <span
                class="clock__stone"
                :class="{ 'clock__stone--kind': x.icon }"
                :style="{ left: `${x.x - 12}px`, background: x.icon ? null : x.ink, borderColor: x.ink, boxShadow: `0 0 0 3px ${x.wash}` }"
                aria-hidden="true"
              >
                <VisitIcon v-if="x.icon" :kind="x.icon" :size="18" label="" />
                <template v-else>{{ x.n }}</template>
              </span>
              <span class="clock__row" :class="{ 'clock__row--named': x.name }" aria-hidden="true">
                <span class="clock__t">{{ x.time }}</span>
                <span class="clock__m">
                  <span v-if="x.name" class="clock__name" :title="x.name">{{ x.name }}</span>
                  <span class="clock__bar" :style="{ width: `${x.pct}%`, background: x.ink }" />
                </span>
                <span class="clock__d">{{ x.stay }}</span>
              </span>
            </li>
            <li v-else class="clock__leg" :style="{ top: `${x.top}px`, height: `${x.height}px` }">
              <span class="sr-only">{{ x.read }}</span>
              <span class="clock__hit" :title="x.title" aria-hidden="true" />
              <span v-if="x.far" class="clock__far" :style="{ top: `${x.far.top}px` }" aria-hidden="true">{{ x.far.text }}</span>
            </li>
          </template>
        </ol>
        <HeroFace v-if="flow.pet && pet" class="clock__pet" :pet="pet" :size="36" :style="{ left: `${flow.pet.left}px`, top: `${flow.pet.top}px` }" />
      </div>
    </template>
  </div>
</template>

<style scoped>
.clock {
  container-type: inline-size;
}
.clock__none {
  margin: 12px 0;
}
.clock__head {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  height: 20px;
  margin: 0 0 8px;
  font-size: 14px;
  line-height: 20px;
  white-space: nowrap;
}
.clock__head b {
  overflow: hidden;
  font-weight: 800;
  text-overflow: ellipsis;
}
.clock__head span {
  flex: none;
  font-size: 12px;
  color: var(--pen-2);
}
.clock__head,
.clock__map {
  font-variant-numeric: tabular-nums;
}
.clock__map {
  position: relative;
}
.clock__band {
  position: absolute;
  left: 0;
  right: 0;
  border-radius: 12px;
}
.clock__road {
  position: absolute;
  top: 0;
  left: 0;
}
.clock__list {
  margin: 0;
  padding: 0;
  list-style: none;
}
/* 띠 첫 줄: 시간대 그림과 이름, 오른쪽 끝에 "4곳 · 4.7km" */
.clock__part {
  position: absolute;
  left: 84px;
  right: 12px;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  line-height: 18px;
  white-space: nowrap;
}
.clock__sum {
  margin-left: auto;
  font-size: 11px;
}
.clock__stop {
  position: absolute;
  left: 0;
  right: 0;
  height: 24px;
}
.clock__stone {
  position: absolute;
  top: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 8px;
  color: #fff;
  font-size: 12px;
  font-weight: 700;
}
.clock__stone--kind {
  border: 2px solid;
  background: var(--paper);
}
.clock__row {
  position: absolute;
  left: 84px;
  right: 12px;
  display: flex;
  align-items: center;
  gap: 10px;
  height: 24px;
}
.clock__t {
  flex: none;
  min-width: 36px;
  font-size: 13px;
}
.clock__m {
  flex: 1;
  min-width: 0;
}
.clock__name {
  display: block;
  overflow: hidden;
  font-size: 12px;
  line-height: 15px;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.clock__bar {
  display: block;
  height: 6px;
  border-radius: 3px;
  opacity: 0.55;
}
.clock__name + .clock__bar {
  height: 4px;
  margin-top: 3px;
}
.clock__d {
  flex: none;
  width: 70px;
  font-size: 12px;
  color: var(--pen-2);
  text-align: right;
  white-space: nowrap;
}
.clock__stop--best .clock__bar {
  opacity: 1;
}
.clock__stop--best .clock__d {
  font-weight: 700;
  color: var(--pen);
}
/* 좁은 칸(휴대폰, 두 쪽으로 펼친 작은 창): 이름은 윗줄을 끝까지 쓰고, 막대와 머문 시간은 아랫줄에. 한 곳의 높이는 그대로다 */
@container (max-width: 380px) {
  .clock__part,
  .clock__row {
    right: 8px;
  }
  .clock__row {
    gap: 8px;
  }
  .clock__d {
    width: 66px;
  }
  .clock__row--named {
    top: -2px;
    height: 28px;
  }
  .clock__row--named .clock__name {
    position: absolute;
    top: 0;
    left: 44px;
    right: 0;
    line-height: 14px;
  }
  .clock__row--named .clock__bar {
    margin: 0 0 5px;
  }
  .clock__row--named .clock__m,
  .clock__row--named .clock__d {
    align-self: flex-end;
    line-height: 14px;
  }
}
/* 두 돌 사이: 가리키면 거리와 시간이 뜨는 자리 */
.clock__leg {
  position: absolute;
  left: 0;
  right: 0;
  pointer-events: none;
}
.clock__hit {
  position: absolute;
  inset: 0 auto 0 0;
  width: 80px;
  pointer-events: auto;
}
.clock__far {
  position: absolute;
  left: 84px;
  font-size: 11px;
  font-weight: 700;
  line-height: 14px;
  color: #8a5a00;
  white-space: nowrap;
}
.clock__pet {
  position: absolute;
  animation: clock-bob 0.5s steps(2, jump-none) 8 alternate; /* 몇 번 까딱이고 멈춘다 */
}
@keyframes clock-bob {
  to {
    transform: translateY(-2px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .clock__pet {
    animation: none;
  }
}
</style>
