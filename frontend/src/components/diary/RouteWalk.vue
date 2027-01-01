<script setup>
// 하루 걸은 길 카드. 길 주변을 위에서 본 도트 땅(lib/routeArt.js, 분위기 그림)으로 깔고, 그날의 펫 한 마리가 길을 따라 걷는다
// (재생 · 멈추기 · 직접 옮기기). 걷는 동안 그 지점의 실제 시각에 맞춰 새벽 · 아침 · 낮 · 오후 · 노을 · 밤 빛으로 이어서 바뀐다.
// 도시 그림(도로 격자)에서는 걸은 길을 도로 위로 옮겨 그려 길이 한 가지로 보이게 한다(모양은 대략, 분위기 그림).
// 머문 곳에는 종류 아이콘(종류를 모르면 순서 번호 핀, 첫 곳은 출발 · 마지막은 도착, 집 · 회사는 이름 없이 아이콘만).
// 20분 넘게 머문 곳을 지나면 잠깐 멈춰 한마디(caption이 있으면 그 말, 없으면 장소 종류별 규칙 한 줄)를 보여 준다. 한 번 걷는 동안 같은 말은 다시 하지 않는다. 멈춤은 끌 수 있다.
// 지도 타일을 받지 않으므로 좌표가 브라우저 밖으로 나가지 않는다.
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { formatTime } from '../../lib/format.js'
import { PART_LABEL, artKindOf, buildRouteArt, fitRoute, roadGridOf, snapPoint, snapToRoads, tintAt } from '../../lib/routeArt.js'
import { stayText } from '../../lib/diary.js'
import { clipStay } from '../../lib/timeline.js'
import { mentionsKind, mentionsLandmark, visitKind } from '../../lib/visitIcons.js'
import HeroFace from './HeroFace.vue'
import VisitIcon from './VisitIcon.vue'
import { useHero } from './hero.js'

const props = defineProps({
  day: { type: Object, required: true }, // buildDiary의 한 장
  caption: { type: String, default: null }, // (선택) AI 도우미가 고른 그날의 한마디. 가장 오래 머문 곳에서 쓴다
})

const W = 600
const H = 384
const PET = 48 // 펫 그림 한 변(px)
const PET_TOP = PET * 0.86 // 펫 그림 위 끝에서 발끝 자리까지
const PAUSE_MS = 1600
const STAY_MS = 20 * 60000 // 이만큼 머문 곳에서 멈춘다
// 장소 종류별 규칙 한마디(사실을 지어내지 않는 짧은 말)
const STOP_LINE = {
  cafe: '커피 냄새! 잠깐 쉬어 가자.',
  food: '맛있는 냄새가 나… 나도 한 입!',
  park: '풀 냄새 좋다. 조금만 더 놀자!',
  station: '기차 소리가 들려. 어디 가는 거야?',
  airport: '비행기다! 엄청 커.',
  hotel: '오늘은 여기서 쉬는 거야?',
  shop: '구경할 게 많다! 금방 나오는 거지?',
  home: '집이다! 물 마시고 올게.',
  work: '여기서 기다릴게. 힘내!',
}
const LEAVE_HOME = '산책 가자! 오늘은 어디로 갈까?'
// 장소 종류를 모르는 곳(과 같은 종류가 또 나온 곳)의 한마디. 어떤 곳인지는 말하지 않는다. 여기에 실제 머문 시간을 말하는 한 줄이 더 있다
const ANY_LINES = [
  '킁킁, 무슨 냄새지?',
  '여기 마음에 들어. 조금 더 있자!',
  '잠깐 쉬었더니 발이 가벼워!',
  '나 얌전히 잘 기다렸지?',
  '꼬리 흔들면서 기다렸어!',
  '한참 놀았다! 이제 또 걸을까?',
  '이 자리에 내 발자국 콕!',
  '간식 하나만 주면 안 돼?',
]
const stayLine = (ms) => `여기서 ${stayText(Math.round(ms / 60000))}이나 있었네!`
/** 날짜로 정해지는 순서(같은 날은 늘 같은 말) */
function linesOf(date) {
  const start = [...String(date)].reduce((n, ch) => n * 31 + ch.charCodeAt(0), 7) % ANY_LINES.length
  return ANY_LINES.map((_, i) => ANY_LINES[(start + i * 3) % ANY_LINES.length])
}
/** 멈춰서 말할 곳들에 한마디를 나눠 준다. 한 번 나온 말은 다시 쓰지 않고, 더 할 말이 없으면 그냥 지나간다. */
function giveLines(stops, date, caption, captionAt) {
  const spare = linesOf(date)
  const used = new Set()
  // 길 위의 같은 점에서는 한 번만 멈춘다(AI 한마디가 있는 곳 먼저)
  const byAt = new Map()
  for (const s of stops) if (s.talks && (!byAt.has(s.at) || (caption && s.i === captionAt))) byAt.set(s.at, s)
  const talkers = stops.filter((s) => byAt.get(s.at) === s)
  if (caption) for (const s of talkers) if (s.i === captionAt) s.line = caption
  for (const s of talkers) if (s.line) used.add(s.line)
  // 실제 머문 시간은 종류를 모르는 곳 중 가장 오래 머문 곳에서 말한다
  const longest = talkers.filter((s) => !s.line && s.kind === 'pin').sort((a, b) => b.stay - a.stay)[0]
  for (const s of talkers) {
    if (s.line) continue
    const first = s === longest ? stayLine(s.stay) : s.leaving ? LEAVE_HOME : STOP_LINE[s.kind]
    s.line = [first, ...spare, stayLine(s.stay)].find((t) => t && !used.has(t)) ?? null
    if (s.line) used.add(s.line)
  }
}

const TURN_M = 60 // 이만큼(m)도 안 갔다 온 것은 GPS 흔들림으로 본다

/** 길의 토막마다 오른쪽으로 가는지. 위아래로만 가는 토막에서는 바로 앞에서 보던 쪽을 그대로 본다(첫 토막이면 다음에 갈 쪽) */
function goesRight(pts) {
  const dx = pts.slice(1).map((p, i) => p.x - pts[i].x)
  let right = (dx.find((v) => Math.abs(v) > 0.5) ?? 0) > 0
  return dx.map((v) => (right = Math.abs(v) > 0.5 ? v > 0 : right))
}

const drawn = computed(() => {
  const t = props.day?.track
  if (!t || t.length < 3) return null
  const fit = fitRoute(t, { width: W, height: H })
  const { xy } = fit
  const kind = artKindOf(props.day)
  const grid = roadGridOf(props.day.date, kind, { width: W, height: H })
  const { pts, index } = snapToRoads(fit.pts, grid, TURN_M * fit.perM)
  if (pts.length < 2) return null // 도로에 맞추니 한 점뿐이면 걸을 길이 없다
  // 길 둘레(조금 넉넉히) 밖의 머문 곳은 그리지 않는다(카드 가장자리에 붙어 엉뚱한 자리에 보이지 않게)
  let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity
  for (const p of t) {
    minLat = Math.min(minLat, p.lat); maxLat = Math.max(maxLat, p.lat)
    minLon = Math.min(minLon, p.lon); maxLon = Math.max(maxLon, p.lon)
  }
  const mLat = (maxLat - minLat) * 0.05
  const mLon = (maxLon - minLon) * 0.05
  const inBox = (v) => v.lat >= minLat - mLat && v.lat <= maxLat + mLat && v.lon >= minLon - mLon && v.lon <= maxLon + mLon
  const list = (props.day.visits ?? []).map((v, i) => ({ v, i })).filter(({ v }) => inBox(v))
  // AI 한마디는 집 · 회사를 뺀 곳 중 그날 가장 오래 머문 곳에서만 쓴다
  let captionAt = -1
  let captionStay = 0
  ;(props.day.visits ?? []).forEach((v, i) => {
    const stay = v.place === 'home' || v.place === 'work' ? 0 : clipStay(v, props.day.date)
    if (stay > captionStay) {
      captionStay = stay
      captionAt = i
    }
  })
  // 장소 종류(공원 · 카페 …)나 큰 건물 · 다리를 말하는 한마디는 쓰지 않는다(그런 곳이었는지 파일이 알려 주지 않는다)
  const caption = props.caption && !mentionsKind(props.caption) && !mentionsLandmark(props.caption) ? props.caption : null
  const stops = list.map(({ v, i }, order) => {
    const raw = xy(v)
    // 원래 길에서 가장 가까운 점(잠깐 멈출 자리). 도로 위로 옮긴 길이면 그 점의 새 자리로 핀도 옮긴다
    let near = 0
    let best = Infinity
    fit.pts.forEach((q, j) => {
      const d = Math.hypot(q.x - raw.x, q.y - raw.y)
      if (d < best) {
        best = d
        near = j
      }
    })
    const at = index[near]
    const p = !grid ? raw : best < 28 ? { x: pts[at].x, y: pts[at].y } : snapPoint(raw, grid)
    const kind = visitKind(v)
    const stay = clipStay(v, props.day.date) // 자정을 넘긴 시간은 그날 머문 시간이 아니다
    const onRoute = best < 28
    return {
      ...p, i, kind, n: i + 1, stay, // 번호는 그날 들른 차례(「하루 흐름」의 돌과 같다)
      name: kind === 'home' || kind === 'work' ? null : v.name ?? null,
      badge: list.length > 1 && order === 0 ? '출발' : list.length > 1 && order === list.length - 1 ? '도착' : null,
      at: onRoute ? at : null,
      talks: onRoute && stay >= STAY_MS,
      leaving: kind === 'home' && at === 0, // 집에서 출발하는 자리면 '집이다!' 대신 나가는 말
      line: null,
    }
  })
  giveLines(stops, props.day.date, caption, captionAt)
  const art = buildRouteArt({ pts, stops, kind, seed: props.day.date, width: W, height: H })
  return { pts, stops, art, right: goesRight(pts), line: pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ') }
})

// ---- 걷기 ------------------------------------------------------------------------------
const progress = ref(0) // 0~1000
const playing = ref(false)
const pauses = ref(true) // 머문 곳에서 멈춰서 한마디(끌 수 있다)
const talk = ref(null) // 멈춰서 하는 한마디 { text, x, y }
let raf = 0
let last = 0
let pauseUntil = 0
let said = new Set()
let reached = -1 // 이번 재생에서 지나온 마지막 점 번호(처음부터면 -1이라 출발점도 검사한다)

const marker = computed(() => {
  const d = drawn.value
  if (!d) return null
  const f = (progress.value / 1000) * (d.pts.length - 1)
  const i = Math.min(Math.floor(f), d.pts.length - 2)
  const r = f - i
  const a = d.pts[i]
  const b = d.pts[i + 1]
  return { x: a.x + (b.x - a.x) * r, y: a.y + (b.y - a.y) * r, t: a.t + (b.t - a.t) * r, i, right: d.right[i] }
})
// 지나온 길만 굵게
const walked = computed(() => {
  const d = drawn.value
  const m = marker.value
  if (!d || !m || progress.value <= 0) return ''
  const n = Math.floor((progress.value / 1000) * (d.pts.length - 1))
  return [...d.pts.slice(0, n + 1), m].map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
})
const tint = computed(() => tintAt(marker.value?.t))

// 그날의 펫(기록이 없으면 일기 주인공)
const hero = useHero()
const pet = computed(() => props.day.pet ?? hero.value)
// 펫을 그리는 자리: 길이 카드 가장자리 도로에 붙어도 그림이 카드 밖으로 잘리지 않게 안쪽으로 당긴다(길은 그대로)
const petSpot = computed(() => {
  const m = marker.value
  if (!m) return null
  const half = PET / 2
  const x = Math.min(W - half - 2, Math.max(half + 2, m.x))
  const y = Math.min(H - 6, Math.max(Math.ceil(PET_TOP) + 1, m.y + 4))
  return { x: Math.round(x), y: Math.round(y), right: m.right }
})

// 20분 넘게 머문 곳: 그 자리를 지나면 한 번 멈춘다(멈춤을 끄면 그냥 지나간다)
const stopAt = computed(() => {
  const out = new Map()
  const d = drawn.value
  if (!d || !pauses.value) return out
  for (const s of d.stops) if (s.at != null && s.line && !out.has(s.at)) out.set(s.at, { text: s.line.slice(0, 40), x: s.x, y: s.y })
  return out
})

function step(now) {
  if (!playing.value) return
  if (now < pauseUntil) {
    raf = requestAnimationFrame(step)
    return
  }
  if (talk.value) {
    talk.value = null
    last = now
  }
  // 끝에 닿았으면(도착점 한마디까지 마쳤으면) 멈춘다
  if (progress.value >= 1000 && reached >= lastIndex()) return stop()
  const dt = last ? now - last : 0
  last = now
  progress.value = Math.min(1000, progress.value + dt / 10) // 약 10초에 한 바퀴
  // 이번에 지난 점들: 출발점(0번)과 도착점(마지막 번호)도 포함한다
  const after = progress.value >= 1000 ? lastIndex() : marker.value?.i ?? 0
  for (let j = reached + 1; j <= after; j += 1) {
    reached = j
    const c = stopAt.value.get(j)
    if (c && !said.has(j)) {
      said.add(j)
      talk.value = c
      pauseUntil = now + PAUSE_MS
      break
    }
  }
  raf = requestAnimationFrame(step)
}
const lastIndex = () => (drawn.value ? drawn.value.pts.length - 1 : 0)
function play() {
  if (!drawn.value) return
  if (progress.value >= 1000) {
    progress.value = 0
    said = new Set()
  }
  // 처음부터면 출발점부터 검사, 중간(멈췄다 다시 · 직접 옮김)이면 지금 자리 다음부터
  reached = progress.value <= 0 ? -1 : marker.value?.i ?? -1
  playing.value = true
  last = 0
  pauseUntil = 0
  raf = requestAnimationFrame(step)
}
function stop() {
  playing.value = false
  talk.value = null
  cancelAnimationFrame(raf)
}
watch(pauses, (on) => {
  if (!on) {
    talk.value = null
    pauseUntil = 0
  }
})
watch(
  () => props.day?.date,
  () => {
    stop()
    progress.value = 0
    said = new Set()
    reached = -1
  },
)
onBeforeUnmount(stop)
defineExpose({ play, stop })
</script>

<template>
  <div class="walk">
    <template v-if="drawn">
      <div class="walk__card">
        <svg class="walk__map" :viewBox="`0 0 ${W} ${H}`" shape-rendering="crispEdges" role="img" :aria-label="`${day.date}에 걸은 길(분위기 그림) · ${pet.name} 다시 걷기`">
          <rect v-for="(b, i) in drawn.art.ground" :key="`g${i}`" :x="b.x" :y="b.y" :width="b.w" :height="b.h" :fill="b.fill" />
          <rect v-for="(b, i) in drawn.art.path" :key="`p${i}`" :x="b.x" :y="b.y" :width="b.w" :height="b.h" :fill="b.fill" />
          <rect v-for="(b, i) in drawn.art.props" :key="`o${i}`" :x="b.x" :y="b.y" :width="b.w" :height="b.h" :fill="b.fill" />
          <!-- 아직 걷지 않은 길: 땅과 구분되는 진한 점선(밝은 테두리) · 걸어 온 길: 굵은 실선 -->
          <polyline :points="drawn.line" class="walk__todo-edge" fill="none" stroke-linecap="round" stroke-linejoin="round" shape-rendering="auto" />
          <polyline :points="drawn.line" class="walk__todo" fill="none" stroke-linecap="round" stroke-linejoin="round" shape-rendering="auto" />
          <polyline v-if="walked" :points="walked" class="walk__done-edge" fill="none" stroke-linecap="round" stroke-linejoin="round" shape-rendering="auto" />
          <polyline v-if="walked" :points="walked" class="walk__done" fill="none" stroke-linecap="round" stroke-linejoin="round" shape-rendering="auto" />
          <!-- 출발 깃발 -->
          <g :transform="`translate(${Math.round(drawn.pts[0].x)}, ${Math.round(drawn.pts[0].y)})`">
            <rect x="-1" y="-26" width="2" height="26" fill="#202020" />
            <rect x="1" y="-26" width="14" height="10" fill="#c0533f" />
          </g>
          <!-- 머문 곳: 종류 아이콘, 종류를 모르면 순서 번호 핀. 집 · 회사는 이름 없이 -->
          <g v-for="s in drawn.stops" :key="`s${s.i}`" :transform="`translate(${Math.round(s.x - 13)}, ${Math.round(s.y - 13)})`" class="walk__stop">
            <template v-if="s.kind === 'pin'">
              <rect x="0" y="0" width="26" height="26" rx="13" fill="#202020" stroke="#ffffff" stroke-width="2" shape-rendering="auto" />
              <text x="13" y="18" class="walk__num">{{ s.n }}</text>
            </template>
            <template v-else>
              <rect x="0" y="0" width="26" height="26" rx="6" fill="#ffffff" shape-rendering="auto" />
              <g transform="translate(4 4)"><VisitIcon :kind="s.kind" :size="18" label="" /></g>
            </template>
            <g v-if="s.badge" transform="translate(13 -8)">
              <rect x="-16" y="-10" width="32" height="14" rx="7" fill="#202020" shape-rendering="auto" />
              <text x="0" y="1" class="walk__badge">{{ s.badge }}</text>
            </g>
            <text v-if="s.name" x="13" y="38" class="walk__name">{{ s.name.length > 12 ? `${s.name.slice(0, 12)}…` : s.name }}</text>
          </g>
          <!-- 시각에 따른 빛 -->
          <rect class="walk__tint" :width="W" :height="H" :style="{ fill: tint.fill, opacity: tint.opacity }" pointer-events="none" />
          <!-- 밤 · 노을: 가로등 불빛과 달 -->
          <g v-if="tint.glow > 0" class="walk__glow" pointer-events="none">
            <g v-for="(l, i) in drawn.art.lights" :key="`l${i}`">
              <rect :x="l.x - 9" :y="l.y - 9" width="18" height="18" fill="#ffe9a8" :opacity="0.22 * tint.glow" />
              <rect :x="l.x - 3" :y="l.y - 3" width="6" height="6" fill="#fff3c4" :opacity="0.9 * tint.glow" />
            </g>
            <g v-if="tint.part === 'night'" :transform="`translate(${W - 46}, 14)`">
              <rect x="6" y="0" width="16" height="4" fill="#fff3c4" />
              <rect x="2" y="4" width="20" height="16" fill="#fff3c4" />
              <rect x="6" y="20" width="16" height="4" fill="#fff3c4" />
              <rect x="12" y="4" width="14" height="16" fill="#3d4670" />
            </g>
          </g>
          <!-- 걷는 펫 -->
          <g v-if="petSpot" :transform="`translate(${petSpot.x}, ${petSpot.y})`" class="walk__petspot">
            <ellipse cx="0" cy="-2" rx="18" ry="3" fill="rgba(58,46,38,.25)" shape-rendering="auto" />
            <!-- 앱 펫 그림은 왼쪽을 본다: 오른쪽으로 갈 때 뒤집는다 -->
            <g :transform="petSpot.right ? 'scale(-1 1)' : undefined" class="walk__facing">
              <g :class="{ walk__hop: playing && !talk }">
                <image :href="pet.portrait" :x="-PET / 2" :y="-PET_TOP" :width="PET" :height="PET" class="walk__pet" />
              </g>
            </g>
          </g>
          <!-- 멈춰서 하는 한마디(있을 때만) -->
          <g v-if="talk" :transform="`translate(${Math.min(W - 130, Math.max(130, talk.x))}, ${Math.max(40, talk.y - 54)})`" class="walk__talk">
            <rect x="-126" y="-26" width="252" height="30" rx="10" fill="#ffffff" shape-rendering="auto" />
            <text x="0" y="-6">{{ talk.text }}</text>
          </g>
        </svg>
        <span class="walk__mood">분위기 그림이에요</span>
      </div>
      <div class="walk__ctrl">
        <button type="button" class="cbtn cbtn--small" @click="playing ? stop() : play()">{{ playing ? '멈추기' : progress >= 1000 ? '다시 걷기' : '같이 걷기' }}</button>
        <input v-model.number="progress" class="walk__range" type="range" min="0" max="1000" step="1" aria-label="걸은 길 따라가기" @input="stop()" />
        <label class="walk__pause tiny"><input v-model="pauses" type="checkbox" /> 멈춰서 한마디</label>
        <span class="walk__time">{{ marker ? `${PART_LABEL[tint.part]} ${formatTime(marker.t)}` : '' }}</span>
      </div>
    </template>
    <div v-else class="walk__none">
      <HeroFace :pet="pet" />
      <p class="muted">이날은 길을 그릴 만큼 위치가 남지 않았어요.</p>
    </div>
  </div>
</template>

<style scoped>
.walk__card {
  position: relative;
}
.walk__map {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 12px;
  background: var(--inset);
}
.walk__tint {
  transition:
    fill 0.6s,
    opacity 0.6s;
}
.walk__pet {
  image-rendering: pixelated;
}
.walk__name {
  font-size: 11px;
  font-weight: 800;
  text-anchor: middle;
  fill: var(--pen);
  paint-order: stroke;
  stroke: #ffffff;
  stroke-width: 3px;
}
.walk__todo-edge {
  stroke: #ffffff;
  stroke-width: 6;
  opacity: 0.85;
}
.walk__todo {
  stroke: #202020;
  stroke-width: 3;
  stroke-dasharray: 8 6;
}
.walk__done-edge {
  stroke: #ffffff;
  stroke-width: 10;
}
.walk__done {
  stroke: var(--c2);
  stroke-width: 6;
}
.walk__num {
  font-size: 13px;
  font-weight: 900;
  text-anchor: middle;
  fill: #ffffff;
}
.walk__badge {
  font-size: 9px;
  font-weight: 800;
  text-anchor: middle;
  fill: #ffffff;
}
.walk__pause {
  display: flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
  color: var(--pen-2);
}
.walk__talk text {
  font-size: 13px;
  font-weight: 700;
  text-anchor: middle;
  fill: var(--pen);
}
.walk__mood {
  position: absolute;
  right: 8px;
  bottom: 8px;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.88);
  font-size: 11px;
  font-weight: 700;
  color: var(--pen-2);
}
.walk__hop {
  animation: hop 0.3s steps(2, jump-none) infinite alternate;
}
@keyframes hop {
  to {
    transform: translateY(-4px);
  }
}
.walk__ctrl {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  margin-top: 10px;
}
.walk__ctrl .cbtn,
.walk__pause,
.walk__time {
  white-space: nowrap;
}
.walk__range {
  flex: 1 1 120px;
  min-width: 0;
  accent-color: var(--coffee-700);
}
.walk__time {
  margin-left: auto;
  min-width: 72px;
  text-align: right;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  color: var(--pen-2);
}
.walk__none {
  display: grid;
  place-items: center;
  gap: 8px;
  min-height: 240px;
  border-radius: 12px;
  background: var(--inset);
  text-align: center;
}
@media (prefers-reduced-motion: reduce) {
  .walk__hop {
    animation: none;
  }
  .walk__tint {
    transition: none;
  }
}
</style>
