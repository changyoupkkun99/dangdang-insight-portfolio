<script setup>
// 하루 언덕길 카드: 가로는 시각, 언덕 높이는 그 시간에 걸은 걸음(lib/hillArt.js). 그날의 펫이 아침부터 밤까지 걷는다.
// 길 기록이 없는 앱 날에도 그릴 수 있다. 실제 장소를 그린 그림이 아니다.
// 시간대 합이 하루 걸음과 다른 날(hoursOk: false)은 중간 걸음 수를 말하지 않는다.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { HILL_H, HILL_W, drawHill, hillShape } from '../../lib/hillArt.js'
import { PARTS, hourName } from '../../lib/hours.js'
import HeroFace from './HeroFace.vue'
import { useFoot } from './foot.js'
import { useHero } from './hero.js'

const props = defineProps({ day: { type: Object, required: true } })

const PET = 64
const TALK_STEPS = 700 // 이만큼 걸은 시간대에서만 멈춰서 한마디
const PAUSE_MS = 1600
const LINE = { 새벽: '아직 깜깜해. 살금살금 걷자.', 아침: '아침 공기 좋다!', 낮: '해가 따뜻해. 더 걷자!', 저녁: '노을이 예뻐!', 밤: '달이 우리를 따라와!' }
const num = (n) => Math.round(n).toLocaleString('ko-KR')

const hero = useHero()
const pet = computed(() => props.day.pet ?? hero.value)
const foot = useFoot(() => pet.value.portrait)
const hours = computed(() => props.day.hours)
const shape = computed(() => (hours.value ? hillShape(hours.value) : null))

// ---- 그림 ----------------------------------------------------------------------------
const canvas = ref(null)
function paint() {
  const g = canvas.value?.getContext?.('2d')
  if (!g || !hours.value) return
  g.putImageData(new ImageData(drawHill(hours.value, props.day.date), HILL_W, HILL_H), 0, 0)
}
onMounted(paint)
watch(() => [props.day.date, hours.value], paint, { flush: 'post' })

// ---- 걷기 ----------------------------------------------------------------------------
const progress = ref(0) // 0~1000
const playing = ref(false)
const talk = ref('')
const spot = computed(() => {
  const x = (progress.value / 1000) * (HILL_W - 1)
  return { left: (x / HILL_W) * 100, top: ((shape.value.ground(x) + 3) / HILL_H) * 100, hour: Math.min(23.99, shape.value.hourAt(x)) }
})
/** 시간대마다 가장 많이 걸은 시각에서 한마디 */
const stops = computed(() => {
  if (!hours.value) return []
  return PARTS.map((p) => {
    let best = p.from
    for (let h = p.from; h < p.to; h += 1) if (hours.value[h] > hours.value[best]) best = h
    const peak = best === props.day.peakHour
    const text = !peak ? LINE[p.name] : props.day.hoursOk ? `여기서 ${num(hours.value[best])}걸음이나 걸었어!` : '이때 제일 많이 걸었어!'
    return { at: ((shape.value.xOf(best + 0.5) / HILL_W) * 1000), steps: hours.value[best], text }
  }).filter((s) => s.steps >= TALK_STEPS)
})
const caption = computed(() => {
  const all = `모두 ${num(props.day.steps)}걸음`
  if (progress.value >= 1000) return all
  const h = spot.value.hour
  const now = hourName(Math.floor(h))
  if (!props.day.hoursOk) return now
  const sofar = hours.value.slice(0, Math.floor(h)).reduce((n, v) => n + v, 0) + hours.value[Math.floor(h)] * (h % 1)
  return `${now}, ${num(sofar)}걸음`
})

let raf = 0
let last = 0
let rest = 0
let done = new Set()
function step(now) {
  if (!playing.value) return
  const dt = Math.min(60, last ? now - last : 0)
  last = now
  if (rest > 0) {
    rest -= dt
    if (rest <= 0) talk.value = ''
  } else if (progress.value >= 1000) return stop()
  else {
    progress.value = Math.min(1000, progress.value + dt / 12) // 약 12초에 하루
    const hit = stops.value.find((s) => !done.has(s.at) && progress.value >= s.at)
    if (hit) {
      done.add(hit.at)
      talk.value = hit.text
      rest = PAUSE_MS
    }
  }
  raf = requestAnimationFrame(step)
}
function play() {
  if (progress.value >= 1000) progress.value = 0
  done = new Set(stops.value.filter((s) => s.at < progress.value).map((s) => s.at))
  rest = 0
  last = 0
  playing.value = true
  raf = requestAnimationFrame(step)
}
function stop() {
  playing.value = false
  talk.value = ''
  cancelAnimationFrame(raf)
}
watch(
  () => props.day.date,
  () => {
    stop()
    progress.value = 0
  },
)
onBeforeUnmount(stop)
</script>

<template>
  <div v-if="hours" class="hill">
    <div class="hill__card">
      <canvas ref="canvas" class="hill__art" :width="HILL_W" :height="HILL_H" role="img" aria-label="하루 언덕길. 왼쪽이 아침, 오른쪽이 밤이고 많이 걸은 시간일수록 언덕이 높아요" />
      <span class="hill__pet" :style="{ left: `clamp(26px, ${spot.left}%, calc(100% - 26px))`, top: `${spot.top}%` }">
        <img :class="{ hill__hop: playing && !talk }" :src="pet.portrait" :width="PET" :height="PET" alt="" :style="{ marginTop: `${-foot * PET}px` }" />
      </span>
      <span v-if="talk" class="hill__say" :style="{ left: `clamp(112px, ${spot.left}%, calc(100% - 112px))`, top: `max(38px, calc(${spot.top}% - ${Math.round(foot * PET)}px))` }">{{ talk }}</span>
    </div>
    <div class="hill__ctrl">
      <button type="button" class="cbtn cbtn--small" @click="playing ? stop() : play()">{{ playing ? '멈추기' : progress >= 1000 ? '다시 걷기' : '같이 걷기' }}</button>
      <input v-model.number="progress" class="hill__range" type="range" min="0" max="1000" step="1" aria-label="하루 언덕길 따라가기" @input="stop()" />
      <span class="hill__now">{{ caption }}</span>
    </div>
    <p class="tiny hill__note">많이 걸은 시간일수록 언덕이 높아요. 실제 장소를 그린 그림은 아니에요.</p>
  </div>
  <div v-else class="hill__none">
    <HeroFace :pet="pet" />
    <p class="muted">이날은 시간대 기록이 없어서 언덕길을 그리지 못했어요.</p>
  </div>
</template>

<style scoped>
.hill__card {
  position: relative;
  border-radius: 12px;
  overflow: hidden;
  background: var(--inset);
}
.hill__art {
  display: block;
  width: 100%;
  height: auto;
  image-rendering: pixelated;
}
.hill__pet {
  position: absolute;
  width: 64px;
  height: 0;
  margin-left: -32px;
}
/* 앱 펫 그림은 왼쪽을 본다: 밤 쪽(오른쪽)으로 걸으니 뒤집는다 */
.hill__pet img {
  display: block;
  image-rendering: pixelated;
  transform: scaleX(-1);
}
.hill__hop {
  animation: hill-hop 0.3s steps(2, jump-none) infinite alternate;
}
@keyframes hill-hop {
  to {
    transform: scaleX(-1) translateY(-4px);
  }
}
.hill__say {
  position: absolute;
  padding: 4px 12px;
  border-radius: 10px;
  background: #fff;
  box-shadow: 0 0 0 2px var(--ink);
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
  transform: translate(-50%, -100%);
}
.hill__ctrl {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  margin-top: 10px;
}
.hill__range {
  flex: 1 1 120px;
  min-width: 0;
  accent-color: var(--ink);
}
.hill__now {
  min-width: 132px;
  margin-left: auto;
  font-size: 13px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  text-align: right;
}
.hill__note {
  margin: 6px 0 0;
}
.hill__none {
  display: grid;
  place-items: center;
  align-content: center;
  gap: 8px;
  min-height: 240px;
  padding: 16px;
  border-radius: 12px;
  background: var(--inset);
  text-align: center;
}
@media (prefers-reduced-motion: reduce) {
  .hill__hop {
    animation: none;
  }
}
</style>
