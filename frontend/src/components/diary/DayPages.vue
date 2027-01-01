<script setup>
// 하루 한 장(펼친 두 쪽). 특별한 날이면 "왜 특별할까?"와 그날의 사진, 아니면 "달력에서 꺼낸 날".
// 왼쪽: 날짜 · 기분 도장 · 같이 걸은 펫 · 까닭 · 숫자 · 하루 흐름(시간대 걸음, 들른 곳을 이은 산책길) · 같은 달의 특별한 날 띠.
// 오른쪽: 걸은 길 또는 하루 언덕길(둘 다 있으면 바꿔 본다) + (아래) 오늘의 일기 줄과 펫 한마디.
// 앱 기록만 있는 날에는 km나 타임라인 이야기를 하지 않는다. 그날 앱에서 고른 펫이 있으면 그 펫이 말하고, 없으면 일기 주인공이 말한다.
import { computed, ref } from 'vue'
import { MODE_LABEL, STEP_LABEL, countable, diaryText, ga, rang, tripCity, tripLabel } from '../../lib/diary.js'
import { hourName } from '../../lib/hours.js'
import { expressionLabel } from '../../lib/mochi.js'
import { parentOf, stayPlace } from '../../lib/places.js'
import { dayTalk } from '../../lib/specialDays.js'
import { VISIT_LABEL, visitKind } from '../../lib/visitIcons.js'
import HeroFace from './HeroFace.vue'
import { useHero } from './hero.js'
import DayClock from './DayClock.vue'
import DayParts from './DayParts.vue'
import { dayParts } from './dayParts.js'
import DialogueBox from './DialogueBox.vue'
import HillWalk from './HillWalk.vue'
import LeafCal from './LeafCal.vue'
import MonthStrip from './MonthStrip.vue'
import RouteWalk from './RouteWalk.vue'
import WhyBoard from './WhyBoard.vue'

const props = defineProps({
  ai: { type: Boolean, default: false }, // 장소를 AI 도우미에 보내는 데 동의했는지
  day: { type: Object, required: true },
  why: { type: Array, default: () => [] }, // 특별한 까닭(lib/specialDays.js). 비었으면 달력에서 꺼낸 날
  index: { type: Number, default: -1 }, // 특별한 날 중 몇 번째(0부터, 아니면 -1)
  total: { type: Number, default: 0 }, // 특별한 날 수
  monthDays: { type: Array, default: () => [] }, // 같은 달의 특별한 날들
  days: { type: Array, default: () => [] }, // 일기 전체(순위 · 평소와 비교)
  fileMode: { type: Boolean, default: false },
  nick: { type: String, default: null },
  written: { type: Object, default: null }, // AI가 쓴 { talk, diary }(lib/diaryWrite.js). 없으면 규칙 글
  caption: { type: String, default: null }, // (선택 동의) AI 도우미가 고른 그날의 한마디(걸은 길에서 오래 머문 곳에 띄운다)
})
const emit = defineEmits(['jump', 'award'])

const num = (n) => Math.round(n).toLocaleString('ko-KR')
const dateText = computed(() => {
  const [, m, d] = props.day.date.split('-').map(Number)
  return `${m}월 ${d}일 ${props.day.weekday}요일`
})
const special = computed(() => props.why.length > 0)
const google = computed(() => props.day.google !== false)
const SOURCE = { app: '앱 기록만', google: '구글 지도만', both: '앱 + 구글 지도' }

/** 머문 곳이 있는 도시(잠실 · 남산은 서울). 여행한 날에만 쓴다 */
const townOf = (p) => {
  const hit = props.day.trip ? stayPlace(p) : null
  return hit && parentOf(hit.name)
}
const city = computed(() => (props.day.trip && !props.day.place?.fromAi && townOf(props.day.place)) || (props.day.trip ? tripCity(props.day) : null))
const events = computed(() =>
  [
    // 이름: 파일의 이름 → 집·회사·공항 같은 종류. 둘 다 모르면 비워 둔다(dayFlow.js)
    ...props.day.visits.map((v, i) => {
      const icon = visitKind(v)
      return { kind: 'visit', start: v.start, end: v.end, icon, n: i + 1, label: v.name || (icon === 'pin' ? null : VISIT_LABEL[icon]), city: townOf(v) }
    }),
    ...props.day.moves.map((m) => ({ ...m, kind: 'move' })),
  ].sort((a, b) => a.start - b.start),
)
const diary = computed(() => props.written?.diary ?? diaryText(props.day, { nick: props.nick }))
const talk = computed(() => props.written?.talk ?? dayTalk(props.day, props.why, props.nick))
const moveText = computed(() =>
  Object.entries(props.day.modes)
    .filter(([k, v]) => k !== 'walking' && v >= 1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([k, v]) => `${MODE_LABEL[k] ?? '이동'} ${Math.round(v)}분`)
    .join(' · '),
)
// 그날의 펫(기록이 없는 날은 일기 주인공이 대신 선다)
const hero = useHero()
const speaker = computed(() => props.day.pet ?? hero.value)

// ---- 앱 걸음 숫자 -------------------------------------------------------------------
const app = computed(() => props.days.filter(countable))
/** 앱 기록이 있는 날 중 몇 번째로 많이 걸었는지(하루 8만 보를 넘은 날은 순위에 없다) */
const rank = computed(() => (countable(props.day) ? app.value.filter((d) => d.steps > props.day.steps).length + 1 : null))
const parts = computed(() => dayParts(props.day.hours))
/** 머문 곳이 많아 왼쪽이 길어지는 날은 시간대 막대를 오른쪽 아래에 둔다(한쪽만 비지 않게) */
const partsRight = computed(() => google.value && parts.value.length > 0 && props.day.visits.length >= 5)
const stripRight = computed(() => !partsRight.value && props.day.visits.length >= 7)
/** 평소와 비교(앱 기록만 있는 평범한 날): 이날 · 같은 요일 평균 · 모든 날 평균 */
const compare = computed(() => {
  if (special.value || google.value || !countable(props.day)) return []
  const mean = (list) => list.reduce((n, d) => n + d.steps, 0) / list.length
  const same = app.value.filter((d) => d.weekday === props.day.weekday)
  if (app.value.length < 2) return []
  const rows = [
    { label: '이날', value: props.day.steps, on: true },
    ...(same.length > 1 ? [{ label: `평소 ${props.day.weekday}요일`, value: mean(same) }] : []),
    { label: '모든 날 평균', value: mean(app.value) },
  ]
  const max = Math.max(...rows.map((x) => x.value))
  return rows.map((x) => ({ ...x, pct: (x.value / max) * 100 }))
})

/** 평범한 앱 날에는 그날까지 쌓인 걸음도 보여 준다 */
const sofar = computed(() => (special.value || google.value ? 0 : app.value.filter((d) => d.date <= props.day.date).reduce((n, d) => n + d.steps, 0)))

// ---- 걸은 길 / 하루 언덕길 -------------------------------------------------------------
const view = ref('route') // 둘 다 있는 날에 고른 그림. 다음 날로 넘겨도 그대로 둔다
const canSwap = computed(() => google.value && props.day.hasRoute && Boolean(props.day.hours))
const show = computed(() => {
  if (canSwap.value) return view.value
  if (!google.value || (!props.day.hasRoute && props.day.hours)) return 'hill'
  return 'route'
})
</script>

<template>
  <section class="leaf leaf--fill">
    <div class="leaf__head head">
      <div class="when">
        <LeafCal :date="day.date" />
        <div>
          <p class="leaf__kicker">{{ special ? `특별한 날 ${index + 1} / ${total}` : '달력에서 꺼낸 날' }} · {{ day.date.slice(0, 4) }}년{{ special ? ` ${dateText}` : '' }}</p>
          <h2 class="leaf__title hand">{{ special ? why[0].title : dateText }}</h2>
        </div>
      </div>
      <span class="stamp" :class="`mood--${day.mood}`" :title="`오늘의 ${speaker.name}: ${expressionLabel(day.mood)}`">
        <HeroFace class="stamp__face" :pet="speaker" :size="32" />
        {{ expressionLabel(day.mood) }}
      </span>
    </div>

    <div class="tags">
      <span v-if="fileMode" class="tag tag--src"><span class="src" :class="`src--${day.source}`" aria-hidden="true" />{{ SOURCE[day.source] }}</span>
      <span v-if="day.pet && !day.pet.assumed" class="tag tag--pet">
        <img :src="day.pet.portrait" width="32" height="32" alt="" class="tag__img" />
        {{ rang(day.pet.name) }} 걸었어요
      </span>
      <span v-if="day.trip" class="tag tag--trip">{{ tripLabel(day) }}</span>
      <span v-else-if="day.place?.name && day.place.fromFile" class="tag">{{ day.place.name }}</span>
      <span v-if="day.run > 1" class="tag">{{ day.run }}일째 이어 걷기</span>
      <span v-if="day.weekend" class="tag">주말</span>
    </div>

    <WhyBoard v-if="special" :day="day" :why="why" :index="Math.max(0, index)" @award="(id) => emit('award', id)" />

    <div class="stats">
      <div v-if="google" class="stat">
        <span class="stat__k">걸은 거리</span>
        <span class="stat__v">{{ day.walkKm }}<small>km</small></span>
      </div>
      <div class="stat" :class="{ 'stat--none': day.steps == null }">
        <span class="stat__k">앱 걸음</span>
        <span v-if="day.steps != null" class="stat__v">{{ num(day.steps) }}<small>걸음</small></span>
        <span v-else class="stat__v stat__v--none">{{ STEP_LABEL[day.stepState] ?? STEP_LABEL.unknown }}</span>
      </div>
      <div v-if="google" class="stat">
        <span class="stat__k">들른 곳</span>
        <span class="stat__v">{{ day.places }}<small>곳</small></span>
      </div>
      <div v-if="day.peakHour != null" class="stat">
        <span class="stat__k">많이 걸은 때</span>
        <span class="stat__v">{{ hourName(day.peakHour) }}</span>
      </div>
      <div v-if="!google && rank && app.length > 1" class="stat">
        <span class="stat__k">{{ app.length }}일 중</span>
        <span class="stat__v">{{ rank }}<small>번째로 많이</small></span>
      </div>
    </div>
    <p v-if="day.spike" class="tiny moves">하루 8만 걸음을 넘은 날이라 합계와 상장에서는 뺐어요.</p>
    <p v-if="moveText" class="tiny moves">그 밖에 {{ moveText }}</p>

    <template v-if="parts.length || google">
      <h3 class="leaf__sub">하루 흐름</h3>
      <DayParts v-if="parts.length && !partsRight" :parts="parts" :exact="day.hoursOk" />
      <DayClock v-if="google" :class="{ after: parts.length && !partsRight }" :date="day.date" :events="events" :city="city" :pet="speaker" />
    </template>

    <div v-if="sofar" class="sofar">
      <HeroFace :pet="speaker" />
      <p><b>이날까지 모두 {{ num(sofar) }}걸음</b><span class="tiny">차곡차곡 쌓이고 있어요</span></p>
    </div>
    <template v-if="compare.length">
      <h3 class="leaf__sub">평소와 비교</h3>
      <ul class="flow">
        <li v-for="c in compare" :key="c.label">
          <span>{{ c.label }}</span>
          <span class="flow__bar" aria-hidden="true"><span :style="{ width: `${c.pct}%`, background: c.on ? 'var(--ink)' : 'var(--c2)' }" /></span>
          <b>{{ num(c.value) }}</b>
        </li>
      </ul>
    </template>

    <MonthStrip v-if="!stripRight" :date="day.date" :days="monthDays" @jump="(d) => emit('jump', d)" />
  </section>

  <section class="leaf leaf--plain leaf--fill">
    <div class="leaf__head">
      <div>
        <p class="leaf__kicker">{{ show === 'hill' ? '하루 언덕길' : '걸은 길' }}</p>
        <h2 class="leaf__title hand">{{ rang(speaker.name) }} 다시 걷기</h2>
      </div>
      <span v-if="special" class="tiny">{{ index + 1 }} / {{ total }}</span>
    </div>
    <div v-if="canSwap" class="swap" role="group" aria-label="다시 걷는 길">
      <button type="button" class="swap__b" :class="{ 'swap__b--on': show === 'route' }" :aria-pressed="String(show === 'route')" @click="view = 'route'">걸은 길</button>
      <button type="button" class="swap__b" :class="{ 'swap__b--on': show === 'hill' }" :aria-pressed="String(show === 'hill')" @click="view = 'hill'">하루 언덕길</button>
    </div>
    <HillWalk v-if="show === 'hill'" :day="day" />
    <RouteWalk v-else :day="day" :caption="caption" />

    <div class="grow">
      <h3 class="leaf__sub">오늘의 일기 <small v-if="nick" class="by">{{ ga(speaker.name) }} 썼어요</small></h3>
      <ol class="note hand" aria-label="오늘의 일기">
        <li v-for="(t, i) in diary" :key="i">{{ t }}</li>
      </ol>
      <template v-if="partsRight">
        <h3 class="leaf__sub parts__t">시간대별 걸음</h3>
        <DayParts class="parts" :parts="parts" :exact="day.hoursOk" />
      </template>
      <MonthStrip v-if="stripRight" class="strips" :date="day.date" :days="monthDays" @jump="(d) => emit('jump', d)" />
      <DialogueBox class="talk" :lines="talk" :expression="day.mood" :name="speaker.name" :portrait="speaker.portrait" compact />
    </div>
    <p v-if="!google" class="tiny privacy">{{ written ? '그림은 이 브라우저 안에서 그리고, 글은 걸음 기록 요약을 보고 AI가 썼어요.' : '앱 기록으로 이 브라우저 안에서 그린 장이에요.' }} 위치는 쓰지 않았어요.</p>
    <p v-else-if="day.place?.fromAi" class="tiny privacy">길은 이 브라우저 안에서만 그려요. 장소 이름은 약 10km 칸으로 AI 도우미에게 물어봤고, 걸은 거리 같은 요약도 보냈어요.{{ written ? ' 글은 그 요약을 보고 AI가 썼어요.' : '' }}</p>
    <p v-else-if="ai" class="tiny privacy">길은 이 브라우저 안에서만 그려요. 도시 이름과 걸은 거리 같은 요약만 AI 도우미에게 보냈어요.{{ written ? ' 글은 그 요약을 보고 AI가 썼어요.' : '' }}</p>
    <p v-else class="tiny privacy">길과 장소는 이 브라우저 안에서만 그려요. 서버로 보내지 않아요.</p>
  </section>
</template>

<style scoped>
.leaf__head.head {
  align-items: center;
}
/* 뜯어낸 달력 + 제목 */
.when {
  display: flex;
  gap: 16px;
  align-items: center;
  min-width: 0;
}
.when .leaf__title {
  word-break: keep-all;
  overflow-wrap: anywhere;
}
.leaf__head .stamp {
  flex: none;
}
.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  min-height: 0;
  margin: 0 0 12px;
}
.tags:empty {
  display: none;
}
.tag {
  padding: 2px 10px;
  border-radius: 999px;
  background: var(--paper-2);
  color: var(--pen-2);
  font-size: 12px;
  font-weight: 700;
}
.tag--src {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.tag--pet {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding-left: 2px;
  background: var(--latte);
  color: var(--coffee-800);
}
.tag__img {
  width: 32px;
  height: 32px;
  margin: -8px 0;
  image-rendering: pixelated;
  object-fit: cover;
}
/* 도장 안 얼굴: 그림 위아래 빈칸만큼 당긴다 */
.stamp__face {
  margin: -8px 0;
}
.tag--trip {
  background: var(--ink);
  color: #fff;
}
.stat__v--none {
  font-size: 14px;
  font-weight: 700;
  color: var(--pen-3);
  padding: 3px 0;
}
.moves {
  margin: 8px 2px 0;
}
.talk {
  margin-top: auto;
}
.note {
  margin: 0 0 12px;
  padding: 0 0 0 4px;
  list-style: none;
  font-size: 15px;
  line-height: 32px;
  color: var(--pen);
  background: linear-gradient(transparent 31px, var(--paper-line) 32px) 0 0 / 100% 32px;
}
.by {
  margin-left: 4px;
  font-size: 12px;
  font-weight: 600;
  color: var(--pen-3);
}
.sofar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 16px;
  padding: 6px 16px 6px 8px;
  border-radius: 16px;
  background: var(--paper-2);
}
.sofar p {
  display: grid;
  gap: 2px;
  margin: 0;
}
/* 평소와 비교 */
.flow {
  display: grid;
  gap: 7px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.flow li {
  display: grid;
  grid-template-columns: 84px minmax(0, 1fr) 58px;
  gap: 10px;
  align-items: center;
  font-size: 13px;
}
.flow__bar {
  height: 12px;
  border-radius: 6px;
  background: var(--paper-2);
  overflow: hidden;
}
.flow__bar span {
  display: block;
  height: 100%;
  border-radius: 6px;
}
.flow b {
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.parts__t {
  margin-top: 4px;
}
.parts {
  margin-bottom: 14px;
}
.after {
  margin-top: 14px;
}
/* 걸은 길 / 하루 언덕길 */
.swap {
  display: inline-flex;
  align-self: flex-start;
  gap: 2px;
  margin-bottom: 10px;
  padding: 3px;
  border-radius: 999px;
  background: var(--paper-2);
}
.swap__b {
  min-height: 32px;
  padding: 0 16px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--pen-2);
  font: inherit;
  font-size: 13px;
  font-weight: 800;
  cursor: pointer;
}
.swap__b--on {
  background: var(--ink);
  color: #fff;
}
.strips {
  margin-bottom: 14px;
}
.privacy {
  margin: 14px 0 0;
}
@media (max-width: 520px) {
  .leaf__head {
    flex-wrap: wrap;
  }
  .when {
    flex: 1 1 100%;
    gap: 12px;
  }
}
</style>
