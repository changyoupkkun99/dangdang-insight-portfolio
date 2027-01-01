<script setup>
// 왜 이 사람이 소울메이트인지: 나와 겹쳐 보는 그래프 세 가지(시간대 대칭 막대, 요일 선, 주말 비중 점).
// 값은 모두 자기 걸음 안에서의 비율(%)이다. 상대의 걸음 수는 서버가 주지 않는다.
import { computed } from 'vue'
import LineChart from './charts/LineChart.vue'

const props = defineProps({
  // { parts: { score, labels, me[], mate[] }, days: { score, labels, me[], mate[] } }
  match: { type: Object, required: true },
  nickname: { type: String, required: true },
})
const pct = (v) => `${Math.round(v * 100)}%`
const topOf = (list) => list.indexOf(Math.max(...list))

// 시간대: 가운데 이름표를 두고 왼쪽이 나, 오른쪽이 상대. 모양이 대칭일수록 닮았다.
const partMax = computed(() => Math.max(1, ...props.match.parts.me, ...props.match.parts.mate))
const partTop = computed(() => {
  const mine = topOf(props.match.parts.me)
  return mine === topOf(props.match.parts.mate) ? mine : -1
})
const parts = computed(() =>
  props.match.parts.labels.map((label, i) => ({
    label,
    me: props.match.parts.me[i],
    mate: props.match.parts.mate[i],
    both: i === partTop.value,
  })),
)
const width = (v) => `${(v / partMax.value) * 100}%`
const partsText = computed(
  () => `시간대별 걸음 비율. ${parts.value.map((p) => `${p.label} 나 ${p.me}% ${props.nickname} ${p.mate}%`).join(', ')}`,
)

// 요일: 두 선이 붙어 있을수록 닮았다.
const days = computed(() =>
  props.match.days.labels.map((label, i) => ({ key: label, label, value: props.match.days.me[i], compare: props.match.days.mate[i] })),
)
const daysText = computed(
  () => `요일별 걸음 비율. ${days.value.map((d) => `${d.label} 나 ${d.value}% ${props.nickname} ${d.compare}%`).join(', ')}`,
)

// 주말 비중: 한 줄 위의 점 두 개. 모든 요일을 똑같이 걸으면 29%.
const EVEN = 29
const weekend = computed(() => {
  const share = (list) => Math.min(100, list[5] + list[6])
  const me = share(props.match.days.me)
  const mate = share(props.match.days.mate)
  return { me, mate, gap: Math.abs(me - mate), max: Math.max(50, Math.ceil((Math.max(me, mate) + 5) / 10) * 10) }
})
const at = (v) => (v / weekend.value.max) * 100
const place = (v) => ({ left: `${at(v)}%`, transform: `translateX(-${at(v).toFixed(1)}%)` })
</script>

<template>
  <div class="match" data-test="soulmate-match">
    <div class="legend match__legend">
      <span class="legend__item"><span class="legend__swatch" />나</span>
      <span class="legend__item"><span class="legend__swatch legend__swatch--muted" />{{ nickname }}</span>
      <span class="legend__item">각자 걸음 전체를 100%로 봤어요</span>
    </div>
    <div class="match__grid">
      <section class="match__card">
        <h3 class="match__title">하루 중 언제 <strong class="num">{{ pct(match.parts.score) }} 비슷</strong></h3>
        <div class="mirror" role="img" :aria-label="partsText">
          <div v-for="p in parts" :key="p.label" class="mirror__row" :class="{ 'mirror__row--both': p.both }" aria-hidden="true">
            <span class="mirror__side mirror__side--me"><span class="mirror__num num">{{ p.me }}%</span><span class="mirror__track"><span class="mirror__bar" :style="{ width: width(p.me) }" /></span></span>
            <span class="mirror__label">{{ p.label }}</span>
            <span class="mirror__side"><span class="mirror__track"><span class="mirror__bar mirror__bar--mate" :style="{ width: width(p.mate) }" /></span><span class="mirror__num num">{{ p.mate }}%</span></span>
          </div>
        </div>
      </section>

      <section class="match__card">
        <h3 class="match__title">무슨 요일에 <strong class="num">{{ pct(match.days.score) }} 비슷</strong></h3>
        <LineChart class="match__fill" :points="days" :height="188" unit="%" all-labels :compare-label="nickname" :aria-label="daysText" />
      </section>

      <section class="match__card">
        <h3 class="match__title">주말에 걷는 비중 <strong class="num">{{ weekend.gap ? `${weekend.gap}%p 차이` : '똑같아요' }}</strong></h3>
        <div class="dots" role="img" :aria-label="`주말 걸음 비중. 나 ${weekend.me}%, ${nickname} ${weekend.mate}%`">
          <div class="dots__line" aria-hidden="true">
            <span class="dots__name" :style="place(weekend.me)">나 <b class="num">{{ weekend.me }}%</b></span>
          </div>
          <div class="dots__track" aria-hidden="true">
            <span class="dots__even" :style="{ left: `${at(EVEN)}%` }" />
            <span class="dots__dot dots__dot--mate" :style="{ left: `${at(weekend.mate)}%` }" />
            <span class="dots__dot" :style="{ left: `${at(weekend.me)}%` }" />
          </div>
          <div class="dots__line" aria-hidden="true">
            <span class="dots__name dots__name--mate" :style="place(weekend.mate)">{{ nickname }} <b class="num">{{ weekend.mate }}%</b></span>
          </div>
          <p class="dots__hint">가는 선은 매일 똑같이 걸을 때({{ EVEN }}%)예요.</p>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.match {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.match p {
  margin: 0;
}
.match__legend {
  margin: 0;
}
.match__grid {
  display: grid;
  /* 왼쪽은 시간대, 오른쪽은 요일 위에 주말 비중 */
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-template-rows: auto auto;
  gap: 12px;
  flex: 1;
}
.match__card:first-child {
  grid-row: span 2;
}
.match__card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  padding: 18px 22px;
  border-radius: 20px;
  background: var(--inset);
}
.match__title {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 2px 8px;
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--ink-2);
}
.match__title strong {
  font-size: 20px;
  font-weight: 800;
  color: var(--ink);
  letter-spacing: -0.02em;
}

.mirror {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  flex: 1;
  gap: 8px;
  min-height: 188px;
}
.mirror__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 46px minmax(0, 1fr);
  align-items: center;
}
.mirror__side {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.mirror__track {
  display: flex;
  flex: 1;
  min-width: 0;
}
.mirror__side--me .mirror__track {
  justify-content: flex-end;
}
.mirror__bar {
  height: 32px;
  min-width: 2px;
  border-radius: 8px 2px 2px 8px;
  background: var(--ink);
}
.mirror__bar--mate {
  border-radius: 2px 8px 8px 2px;
  background: var(--c2);
}
.mirror__num {
  flex: none;
  width: 34px;
  font-size: 13px;
  color: var(--ink-2);
}
.mirror__side--me .mirror__num {
  text-align: right;
}
.mirror__label {
  justify-self: center;
  font-size: 14px;
  color: var(--ink-2);
}
.mirror__row--both .mirror__label {
  padding: 2px 9px;
  border-radius: 999px;
  background: var(--ink);
  color: #fff;
  font-weight: 700;
}
.mirror__row--both .mirror__num {
  color: var(--ink);
  font-weight: 700;
}

.dots {
  display: flex;
  flex-direction: column;
  justify-content: center;
  flex: 1;
  gap: 4px;
}
.dots__line {
  position: relative;
  height: 24px;
}
.dots__name {
  position: absolute;
  font-size: 15px;
  white-space: nowrap;
}
.dots__name--mate {
  color: var(--ink-2);
}
.dots__track {
  position: relative;
  height: 12px;
  margin: 10px 0;
  border-radius: 999px;
  background: var(--line);
}
.dots__dot {
  position: absolute;
  top: 50%;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--ink);
  transform: translate(-50%, -50%);
}
/* 상대 점을 더 크게 깔아 두 점이 겹쳐도 둘 다 보인다 */
.dots__dot--mate {
  width: 34px;
  height: 34px;
  background: var(--c2);
  box-shadow: 0 0 0 3px var(--inset);
}
.dots__even {
  position: absolute;
  /* 상대 점(34px) 뒤에 와도 위아래 끝이 보이는 길이 */
  top: -17px;
  bottom: -17px;
  width: 2px;
  background: var(--ink-3);
  transform: translateX(-50%);
}
.dots .dots__hint {
  margin-top: 6px;
  font-size: 13px;
  color: var(--ink-3);
}
/* 휴대폰: 세 그래프를 옆으로 넘겨 본다 */
@media (max-width: 760px) {
  .match__grid {
    grid-template-columns: repeat(3, min(84%, 340px));
    grid-template-rows: auto;
    gap: 10px;
    margin: 0 -18px;
    padding: 0 18px;
    overflow-x: auto;
    scroll-snap-type: x mandatory;
    scroll-padding: 0 18px;
    scrollbar-width: none;
  }
  .match__grid::-webkit-scrollbar {
    display: none;
  }
  .match__card {
    padding: 16px;
    scroll-snap-align: start;
  }
  .match__card:first-child {
    grid-row: auto;
  }
  .mirror__bar {
    height: 20px;
  }
}
</style>
