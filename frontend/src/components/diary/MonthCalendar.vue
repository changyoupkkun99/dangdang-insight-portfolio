<script setup>
// 달력 한 달(한 쪽을 다 쓰는 큰 달력). 칸: 날짜 · 일기 주인공 얼굴(크게, 그날 표정 색 띠) · 걸은 양(작게). 기록 없는 날은 비운다.
// 걸은 양: 구글 지도에 있는 날은 km, 앱 기록만 있는 날은 걸음. 하루하루에 있는 특별한 날은 테두리와 작은 그림으로 표시한다.
// 얼굴은 앱 그림이고 표정은 색 띠로 보여 준다(범례는 색 + 표정 이름).
// 진할수록 많이 걸은 날, 파란 밑줄은 멀리 간 날. 칸을 누르면 그날 쪽으로 간다(jump). 위쪽에 표정 범례를 작게 둔다.
import { computed } from 'vue'
import { amountText } from '../../lib/diary.js'
import { MOCHI_EXPRESSIONS, expressionLabel } from '../../lib/mochi.js'
import HeroFace from './HeroFace.vue'
import { useHero } from './hero.js'
import PixIcon from './PixIcon.vue'

const props = defineProps({
  cal: { type: Object, required: true }, // lib/diary.js monthCalendars의 한 달
  special: { type: Map, default: () => new Map() }, // 날짜 → 특별한 까닭(lib/specialDays.js)
  fileMode: { type: Boolean, default: false }, // 파일을 같이 열었으면 어느 기록에서 온 날인지도 표시한다
})
const emit = defineEmits(['jump'])
const hero = useHero()

const WEEK = ['일', '월', '화', '수', '목', '금', '토']
const num = (n) => Math.round(n).toLocaleString('ko-KR')
const entries = computed(() => props.cal.cells.map((c) => c.entry).filter(Boolean))
/** 이 달에 걸은 양: 있는 것만 말한다(걸음과 km를 서로 바꾸거나 더하지 않는다) */
const amount = computed(() => {
  const steps = entries.value.reduce((n, d) => n + (d.spike ? 0 : (d.steps ?? 0)), 0)
  const google = entries.value.some((d) => d.google !== false)
  const km = Math.round(entries.value.reduce((n, d) => n + d.walkMeters, 0) / 100) / 10
  return [steps > 0 && `${num(steps)}걸음`, google && `${km}km`].filter(Boolean).join(' · ')
})
/** 칸 아래 작은 글: 4.2km 또는 9,100(걸음) */
const small = (d) => (d.google === false ? num(d.steps) : `${d.walkKm}km`)
const SOURCE = { app: '앱 기록만', google: '구글 지도만', both: '앱 + 구글 지도' }
const label = (x) =>
  [
    `${Number(props.cal.month.slice(5))}월 ${x.day}일`,
    amountText(x.entry),
    `${hero.value.name} ${expressionLabel(x.entry.mood)}`,
    x.entry.trip && '멀리 간 날',
    props.special.get(x.date)?.[0].title,
    props.fileMode && SOURCE[x.entry.source],
    '그날 쪽으로',
  ]
    .filter(Boolean)
    .join(' · ')
const rows = computed(() => Math.ceil((props.cal.lead + props.cal.cells.length) / 7))
// 범례: 이 달에 나온 표정만(나온 순서가 아니라 정해진 순서로)
const legend = computed(() => {
  const seen = new Set(props.cal.cells.filter((c) => c.entry).map((c) => c.entry.mood))
  return MOCHI_EXPRESSIONS.filter((e) => seen.has(e.id))
})
</script>

<template>
  <div class="mcal">
    <div class="mcal__head">
      <h2 class="mcal__t hand">{{ Number(cal.month.slice(5)) }}월</h2>
      <span class="mcal__y">{{ cal.month.slice(0, 4) }}</span>
      <span class="mcal__sum">{{ cal.count ? [`${cal.count}일 기록`, amount].filter(Boolean).join(' · ') : '이 달은 기록이 없어요' }}</span>
    </div>
    <ul v-if="legend.length" class="mcal__legend" aria-label="표정 범례">
      <li v-for="e in legend" :key="e.id" :class="`mood--${e.id}`">
        {{ e.label }}
      </li>
    </ul>
    <ul v-if="cal.count" class="mcal__marks tiny">
      <li><span class="mcal__box" aria-hidden="true" />특별한 날</li>
      <template v-if="fileMode">
        <li><span class="src src--app" aria-hidden="true" />앱 기록만</li>
        <li><span class="src src--google" aria-hidden="true" />구글 지도만</li>
        <li><span class="src src--both" aria-hidden="true" />앱 + 구글 지도</li>
      </template>
    </ul>
    <div class="mcal__w" aria-hidden="true">
      <span v-for="w in WEEK" :key="w">{{ w }}</span>
    </div>
    <div class="mcal__g" :style="{ gridTemplateRows: `repeat(${rows}, minmax(64px, 1fr))` }">
      <span v-for="i in cal.lead" :key="`l${i}`" class="mcal__x" />
      <template v-for="x in cal.cells" :key="x.date">
        <button
          v-if="x.entry"
          type="button"
          class="mcal__d"
          :class="[`mcal__d--${x.tone}`, `mood--${x.entry.mood}`, { 'mcal__d--trip': x.entry.trip, 'mcal__d--special': special.has(x.date) }]"
          :aria-label="label(x)"
          @click="emit('jump', x.date)"
        >
          <span class="mcal__n">{{ x.day }}</span>
          <span class="mcal__m">
            <PixIcon v-if="special.has(x.date)" class="mcal__icon" :name="special.get(x.date)[0].art" :size="12" />
            <span v-if="fileMode" class="src" :class="`src--${x.entry.source}`" aria-hidden="true" />
          </span>
          <span class="mcal__band"><HeroFace class="mcal__face" /></span>
          <span class="mcal__km">{{ small(x.entry) }}</span>
        </button>
        <span v-else class="mcal__x mcal__x--day" />
      </template>
    </div>
  </div>
</template>

<style scoped>
.mcal {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
}
.mcal__head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 8px;
}
.mcal__t {
  margin: 0;
  font-size: 36px;
  line-height: 1;
  color: var(--coffee-800);
}
.mcal__y {
  font-size: 13px;
  font-weight: 700;
  color: var(--pen-3);
}
.mcal__sum {
  margin-left: auto;
  font-size: 13px;
  font-weight: 700;
  color: var(--pen-2);
}
.mcal__w {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 4px;
  margin-bottom: 4px;
  font-size: 12px;
  font-weight: 700;
  text-align: center;
  color: var(--pen-2);
}
.mcal__w span:first-child {
  color: var(--stamp);
}
.mcal__g {
  display: grid;
  flex: 1 1 auto;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 4px;
}
.mcal__x {
  border-radius: 8px;
}
/* 기록이 없는 날: 달력 모양이 보이게 옅은 칸만 남긴다 */
.mcal__x--day {
  background: color-mix(in srgb, var(--inset) 60%, transparent);
}
.mcal__d {
  position: relative;
  display: grid;
  grid-template-rows: auto 1fr auto;
  justify-items: center;
  align-items: center;
  min-width: 0;
  padding: 3px 2px 4px;
  border: 0;
  border-radius: 8px;
  font: inherit;
  color: var(--pen);
  cursor: pointer;
}
.mcal__d:hover,
.mcal__d:focus-visible {
  outline: 2px solid var(--coffee-700);
  outline-offset: 1px;
}
.mcal__n {
  justify-self: start;
  padding-left: 4px;
  font-size: 12px;
  font-weight: 800;
}
/* 칸 오른쪽 위: 특별한 날 그림 · 어느 기록에서 온 날인지 */
.mcal__m {
  position: absolute;
  top: 4px;
  right: 4px;
  display: flex;
  gap: 2px;
  align-items: center;
}
.mcal__m .src {
  width: 8px;
  height: 8px;
}
.mcal__d--special {
  outline: 2px solid var(--ink);
  outline-offset: -2px;
}
.mcal__marks {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 10px;
  margin: 0 0 6px;
  padding: 0;
  list-style: none;
}
.mcal__marks li {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.mcal__box {
  width: 12px;
  height: 12px;
  border-radius: 3px;
  box-shadow: inset 0 0 0 2px var(--ink);
}
.mcal__km {
  font-size: 11px;
  font-weight: 700;
  color: var(--pen-2);
  font-variant-numeric: tabular-nums;
}
.mcal__d--1 {
  background: var(--inset);
}
.mcal__d--2 {
  background: var(--heat-1);
}
.mcal__d--3 {
  background: color-mix(in srgb, var(--heat-1), var(--heat-2) 55%);
}
.mcal__d--4 {
  background: var(--heat-2);
}
.mcal__d--3 .mcal__km,
.mcal__d--4 .mcal__km {
  color: var(--pen);
}
.mcal__d--trip {
  box-shadow: inset 0 -5px 0 var(--ink);
}
/* 표정 얼굴: 크게, 표정마다 다른 색 띠 위에 */
.mcal__band {
  container-type: inline-size;
  display: grid;
  place-items: center;
  justify-content: center;
  overflow: hidden;
  width: calc(100% - 6px);
  padding: 2px 0;
  border-radius: 6px;
  background: var(--mood-bg, var(--chip));
}
/* 도트가 고르게 1배(64px)로 그린다. 그림 가장자리 빈칸은 띠 밖으로 나가 잘린다. 좁은 칸에서는 절반(32px) */
.mcal__face {
  width: 64px;
  height: 64px;
  margin: -8px 0;
}
@container (max-width: 55px) {
  .mcal__face {
    width: 32px;
    height: 32px;
    margin: -3px 0;
  }
}
.mcal__legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 6px;
  margin: 0 0 6px;
  padding: 0;
  list-style: none;
  font-size: 11px;
  font-weight: 700;
  color: var(--pen-2);
}
.mcal__legend li {
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--mood-bg);
}
@media (max-width: 520px) {
  .mcal__t {
    font-size: 24px;
  }
  .mcal__km {
    font-size: 10px;
    letter-spacing: -0.3px;
  }
  .mcal__icon {
    display: none; /* 좁은 칸에서는 날짜를 가린다. 테두리로 충분하다 */
  }
}
</style>
