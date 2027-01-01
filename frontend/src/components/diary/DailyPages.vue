<script setup>
// 돌아보기의 일상(펼친 두 쪽). part가 steps면 앱 기록(시간대별 걸음 · 요일 · TOP 5 · 같이 걸은 펫),
// km면 구글 지도 기록(달마다 걸은 거리 · 요일 · TOP 5 · 어떻게 움직였나 · 여행 도장). 파일이 있으면 두 펼침으로 나눠 모두 보여 준다.
import { computed } from 'vue'
import { MODE_COLOR, MODE_LABEL, ga, tripLabel } from '../../lib/diary.js'
import { hourName } from '../../lib/hours.js'
import { expressionLabel } from '../../lib/mochi.js'
import { sceneOf } from '../../lib/scene.js'
import HeroFace from './HeroFace.vue'
import HourBars from './HourBars.vue'
import SceneArt from './SceneArt.vue'
import TierTabs from './TierTabs.vue'

const props = defineProps({
  review: { type: Object, required: true },
  part: { type: String, default: 'steps' }, // steps | km
  fileMode: { type: Boolean, default: false }, // 구글 지도 파일을 같이 열었는지(TOP 5를 걸음과 거리로 나눠 부른다)
})
const emit = defineEmits(['update:tier', 'jump'])

const r = computed(() => props.review)
const byKm = computed(() => props.part === 'km')
const md = (iso) => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`
const num = (n) => Math.round(n).toLocaleString('ko-KR')
const multiYear = computed(() => r.value.years.length > 1)
const monthName = (key) => (multiYear.value ? `${key.slice(2, 4)}.${Number(key.slice(5))}` : `${Number(key.slice(5))}월`)

const months = computed(() => r.value.months.filter((m) => m.googleDays > 0))
const maxMonth = computed(() => Math.max(1, ...months.value.map((m) => m.meters)))
const week = computed(() =>
  r.value.weekdays.map((w) => ({
    name: w.name,
    days: byKm.value ? w.days : w.stepDays,
    value: byKm.value ? w.avgKm : w.avgSteps,
    text: byKm.value ? `${w.avgKm}` : num(w.avgSteps),
  })),
)
const maxWd = computed(() => Math.max(0.1, ...week.value.map((w) => w.value)))
const topWd = computed(() => week.value.reduce((a, b) => (b.value > a.value ? b : a)))
const tops = computed(() => (byKm.value ? r.value.topDays : r.value.topSteps))

const PETS_MAX = 6
const mates = computed(() => r.value.pets.slice(0, PETS_MAX))
const maxMate = computed(() => Math.max(1, ...mates.value.map((p) => p.days)))

const totalMin = computed(() => Math.max(1, r.value.modes.reduce((n, m) => n + m.minutes, 0)))
// 여행 도장: 멀리 간 날마다 장소 그림 우표(아주 큰 파일이면 최근 STAMP_MAX장만 그리고 나머지는 수로 알린다)
const STAMP_MAX = 24
const stamps = computed(() => r.value.trips.slice(-STAMP_MAX).map((d) => ({ d, scene: sceneOf(d) })))
const moreStamps = computed(() => Math.max(0, r.value.trips.length - STAMP_MAX))
</script>

<template>
  <section class="leaf leaf--fill">
    <TierTabs class="tabs" tier="daily" @update:tier="(t) => emit('update:tier', t)" />
    <!-- 앱 기록: 시간대별 걸음 -->
    <template v-if="!byKm">
      <template v-if="r.hourly">
        <p class="leaf__kicker">언제 걸었나</p>
        <h2 class="leaf__title hand">{{ ga(hourName(r.hourly.peak)) }} 우리 산책 시간!</h2>
        <h3 class="leaf__sub">시간대별 걸음</h3>
        <HourBars :hourly="r.hourly" />
        <p v-if="r.hourly.exact" class="tiny under">
          {{ hourName(r.hourly.peak) }}에는 평균 {{ num(r.hourly.avg[r.hourly.peak]) }}걸음을 걸어요.<template v-if="r.hourly.left"> 하루 합계와 맞지 않는 {{ r.hourly.left }}일은 뺐어요.</template>
        </p>
        <p v-else class="tiny under">시간대 기록이 하루 합계와 달라서 숫자 없이 많고 적음만 보여 드려요.</p>
      </template>
      <template v-else>
        <p class="leaf__kicker">언제 걸었나</p>
        <h2 class="leaf__title hand">{{ topWd.name }}요일에 제일 많이 걸어요</h2>
      </template>
    </template>
    <!-- 구글 지도 기록: 달마다 걸은 거리 -->
    <template v-else>
      <p class="leaf__kicker">지도에 남은 길</p>
      <h2 class="leaf__title hand">달마다 걸은 거리</h2>
      <ul class="months">
        <li v-for="m in months" :key="m.month" class="months__i">
          <span class="months__k">{{ monthName(m.month) }}</span>
          <span class="months__bar"><span :style="{ width: `${(m.meters / maxMonth) * 100}%` }" /></span>
          <span class="months__v">{{ m.km }}km <small>{{ m.googleDays }}일</small></span>
        </li>
      </ul>
    </template>

    <h3 class="leaf__sub">요일마다 하루 평균 <small class="unit">{{ byKm ? 'km' : '걸음' }}</small></h3>
    <div class="grow">
      <div class="wds">
        <div v-for="w in week" :key="w.name" class="wds__i" :title="`${w.name}요일 ${w.days}일 · 평균 ${w.text}${byKm ? 'km' : '걸음'}`">
          <span class="wds__bar"><span :style="{ height: `${(w.value / maxWd) * 100}%` }" /></span>
          <span class="wds__v">{{ w.days ? w.text : '-' }}</span>
          <span class="wds__k">{{ w.name }}</span>
        </div>
      </div>
    </div>
  </section>

  <section class="leaf leaf--plain leaf--fill">
    <p class="leaf__kicker">{{ byKm ? '지도에 남은 길' : '기록' }}</p>
    <h2 class="leaf__title hand">{{ !fileMode ? '많이 걸은 날 TOP 5' : byKm ? '거리 TOP 5' : '걸음 TOP 5' }}</h2>
    <ol class="tops">
      <li v-for="(d, i) in tops" :key="d.date">
        <span class="tops__n">{{ i + 1 }}</span>
        <button type="button" class="dchip" @click="emit('jump', d.date)">{{ md(d.date) }} <small>{{ d.weekday }}</small></button>
        <span class="tops__v">{{ byKm ? `${d.walkKm}km` : `${num(d.steps)}걸음` }}</span>
        <span class="moodline__chip" :class="`mood--${d.mood}`">{{ expressionLabel(d.mood) }}</span>
      </li>
    </ol>

    <template v-if="!byKm">
      <h3 class="leaf__sub">같이 걸은 펫</h3>
      <ol v-if="mates.length" class="rank">
        <li v-for="p in mates" :key="p.id">
          <img :src="p.portrait" width="64" height="64" alt="" />
          <div>
            <p><b>{{ p.name }}</b><span>{{ p.days }}일, {{ num(p.steps) }}걸음</span></p>
            <span class="rank__bar" aria-hidden="true"><span :style="{ width: `${(p.days / maxMate) * 100}%` }" /></span>
          </div>
        </li>
      </ol>
      <p v-else class="muted">날마다 어느 펫과 걸었는지는 아직 기록이 없어요.</p>
    </template>

    <template v-else>
      <h3 class="leaf__sub">어떻게 움직였나</h3>
      <div class="modebar" role="img" :aria-label="r.modes.map((m) => `${MODE_LABEL[m.mode]} ${m.minutes}분`).join(', ')">
        <span v-for="m in r.modes" :key="m.mode" :style="{ width: `${(m.minutes / totalMin) * 100}%`, background: MODE_COLOR[m.mode] }" />
      </div>
      <ul class="modelegend">
        <li v-for="m in r.modes" :key="m.mode"><i :style="{ background: MODE_COLOR[m.mode] }" />{{ MODE_LABEL[m.mode] }} {{ Math.round(m.minutes / 60) }}시간</li>
      </ul>
      <h3 class="leaf__sub">여행 도장 <small v-if="stamps.length" class="unit">멀리 간 날 {{ r.trips.length }}일{{ moreStamps ? ` · 최근 ${stamps.length}장` : '' }}</small></h3>
      <div v-if="stamps.length" class="grow">
        <div class="stamps">
          <button v-for="s in stamps" :key="s.d.date" type="button" class="pstamp" :title="`${md(s.d.date)} · ${tripLabel(s.d)} · ${s.d.walkKm}km`" @click="emit('jump', s.d.date)">
            <span class="pstamp__pic"><SceneArt :scene="s.scene" :seed="s.d.date" :portrait="s.d.pet.portrait" /></span>
            <span class="pstamp__place">{{ tripLabel(s.d) }}</span>
            <span class="pstamp__date">{{ md(s.d.date) }}</span>
          </button>
        </div>
      </div>
      <div v-else class="grow nostamp">
        <HeroFace />
        <p class="muted">집에서 멀리 간 날은 없었어요. 동네 산책도 충분히 멋져요!</p>
      </div>
    </template>
  </section>
</template>

<style scoped>
.tabs {
  margin-bottom: 16px;
}
.under {
  margin: 6px 0 0;
}
.rank {
  display: grid;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.rank li {
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr);
  gap: 12px;
  align-items: center;
}
.rank img {
  display: block;
  margin: -6px 0;
  image-rendering: pixelated;
}
.rank p {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0 10px;
  margin: 0 0 5px;
  font-size: 14px;
}
.rank p span {
  font-size: 13px;
  color: var(--pen-2);
  font-variant-numeric: tabular-nums;
}
.rank__bar {
  display: block;
  height: 10px;
  border-radius: 5px;
  background: var(--paper-2);
  overflow: hidden;
}
.rank__bar span {
  display: block;
  height: 100%;
  border-radius: 5px;
  background: var(--ink);
}
.months {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 330px; /* 여러 해 치 파일이면 스크롤 */
  margin: 14px 0 0;
  padding: 0 4px 0 0;
  overflow-y: auto;
  list-style: none;
}
.months__i {
  display: grid;
  grid-template-columns: 36px 1fr 96px;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}
.months__k {
  font-weight: 700;
  color: var(--pen-2);
}
.months__bar {
  height: 12px;
  border-radius: 6px;
  background: var(--paper-2);
  overflow: hidden;
}
.months__bar span {
  display: block;
  height: 100%;
  border-radius: 6px;
  background: var(--ink);
}
.months__v {
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}
.months__v small {
  font-weight: 500;
  color: var(--pen-3);
}
.wds {
  display: grid;
  flex: 1 1 auto;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 8px;
  min-height: 140px;
}
.wds__i {
  display: grid;
  grid-template-rows: 1fr auto auto;
  justify-items: center;
  gap: 2px;
  font-size: 12px;
}
.wds__bar {
  display: flex;
  align-items: flex-end;
  width: 22px;
  border-radius: 6px;
  background: var(--paper-2);
  overflow: hidden;
}
.wds__bar span {
  width: 100%;
  border-radius: 6px;
  background: var(--ink);
}
/* 주말(일 · 토)은 내 통계 그래프처럼 두 번째 색 */
.wds__i:is(:first-child, :last-child) .wds__bar span {
  background: var(--c2);
}
.wds__v {
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}
.wds__k {
  color: var(--pen-2);
}

.tops {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 14px 0 0;
  padding: 0;
  list-style: none;
}
.tops li {
  display: flex;
  align-items: center;
  gap: 10px;
}
.tops__n {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--coffee-700);
  color: var(--paper);
  font-size: 12px;
  font-weight: 800;
  text-align: center;
  line-height: 22px;
}
.tops__v {
  margin-left: auto;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}
.modebar {
  display: flex;
  gap: 2px;
  height: 16px;
  border-radius: 8px;
  overflow: hidden;
}
.modelegend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
  font-size: 12px;
  color: var(--pen-2);
}
.modelegend i {
  display: inline-block;
  width: 8px;
  height: 8px;
  margin-right: 4px;
  border-radius: 2px;
}
/* 여행 도장(우표) */
.stamps {
  display: grid;
  flex: 1 1 auto;
  min-height: 0;
  grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
  grid-auto-rows: min-content;
  align-content: start;
  gap: 12px 10px;
  padding: 2px 2px 6px;
  overflow-y: auto;
}
.pstamp {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 5px 5px 6px;
  border: 0;
  border-radius: 12px;
  background: var(--inset);
  font: inherit;
  text-align: left;
  color: var(--pen);
  cursor: pointer;
  transform: rotate(var(--r, 0deg));
}
.pstamp:nth-child(3n + 1) {
  --r: -1.5deg;
}
.pstamp:nth-child(3n + 2) {
  --r: 1.2deg;
}
.pstamp:hover,
.pstamp:focus-visible {
  outline: 2px solid var(--coffee-700);
  transform: rotate(0deg) scale(1.03);
}
.pstamp__pic {
  display: block;
  overflow: hidden;
  border-radius: 8px;
}
.pstamp__place {
  overflow: hidden;
  font-size: 12px;
  font-weight: 800;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.pstamp__date {
  font-size: 10px;
  color: var(--pen-2);
}
.nostamp {
  align-items: center;
  justify-content: center;
  gap: 8px;
  text-align: center;
}

.unit {
  margin-left: 4px;
  font-size: 11px;
  font-weight: 700;
  color: var(--pen-3);
}
.moodline__chip {
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--mood-bg, var(--paper-2));
  font-size: 11px;
  font-weight: 700;
  color: var(--pen);
}
@media (max-width: 520px) {
  .wds {
    gap: 3px;
  }
  .wds__v {
    font-size: 11px;
    letter-spacing: -0.4px;
  }
}
@media (max-width: 380px) {
  .wds__v {
    font-size: 10px;
  }
}
</style>
