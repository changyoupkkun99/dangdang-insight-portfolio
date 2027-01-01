// '올해의 장면': 그날 어디쯤이었는지(지역·바닷가·섬·외국·동네), 계절, 낮·밤을 정하고 80×56칸 도트 그림으로 그린다.
// 지도 서비스에 묻지 않고, 아래의 대략적인 지역 표만으로 브라우저 안에서 정한다(위치가 밖으로 나가지 않게).
import { dayPlace } from './places.js'
import { haversineMeters } from './timeline.js'
import { mentionsKind } from './visitIcons.js'

export const SCENE_W = 80
export const SCENE_H = 56
const W = SCENE_W
const H = SCENE_H
const HORIZON = 34
/** 펫이 서는 땅(발끝) 높이. 그림마다 이 줄은 걷는 길 위다. */
export const SCENE_FOOT = 50

// 제주를 대략 감싸는 상자
const JEJU = { s: 33.1, n: 33.6, w: 126.1, e: 127.0 }

// 바닷가로 볼 대표 지점(해수욕장·항구 근처). 이 지점에서 6km 안이면 바닷가로 본다.
const COAST = [
  [35.159, 129.16], [35.153, 129.118], [35.178, 129.199], [35.05, 128.96], // 부산
  [37.805, 128.908], [37.89, 128.83], [38.19, 128.6], [38.07, 128.63], [37.52, 129.11], // 강릉·속초·양양·동해
  [36.03, 129.38], [35.5, 129.43], // 포항·울산
  [34.74, 127.74], [34.84, 128.43], [34.88, 128.62], [34.8, 127.89], // 여수·통영·거제·남해
  [34.79, 126.38], [37.45, 126.37], [37.25, 126.58], [36.79, 126.14], [36.31, 126.51], [35.98, 126.71], // 서해안
]
const COAST_KM = 6

const inBox = (p, b) => p.lat >= b.s && p.lat <= b.n && p.lon >= b.w && p.lon <= b.e

export const PLACE_LABEL = { park: '동네 산책길', sea: '바닷가', island: '섬', city: '낯선 도시', abroad: '먼 나라' }
export const SEASON_LABEL = { spring: '봄', summer: '여름', autumn: '가을', winter: '겨울' }

const FLIP = { spring: 'autumn', summer: 'winter', autumn: 'spring', winter: 'summer' }

/**
 * 달(1~12) → 계절. lat(위도)을 주면 남반구(음수)는 계절을 뒤집고, 열대(|위도| < 20)는 봄 · 가을 · 겨울 없이 늘 여름으로 본다.
 * lat이 없으면 북반구(한국) 기준.
 */
export function seasonOfMonth(m, lat = null) {
  if (Number.isFinite(lat) && Math.abs(lat) < 20) return 'summer'
  let s = m >= 3 && m <= 5 ? 'spring' : m >= 6 && m <= 8 ? 'summer' : m >= 9 && m <= 11 ? 'autumn' : 'winter'
  if (Number.isFinite(lat) && lat < 0) s = FLIP[s]
  return s
}

export function seasonOf(iso, lat = null) {
  return seasonOfMonth(Number(iso.slice(5, 7)), lat)
}

function center(day) {
  const pts = day.track?.length ? day.track : day.visits ?? []
  if (!pts.length) return null
  let lat = 0
  let lon = 0
  for (const p of pts) {
    lat += p.lat
    lon += p.lon
  }
  return { lat: lat / pts.length, lon: lon / pts.length }
}

const kstHour = (ms) => (new Date(ms).getUTCHours() + 9) % 24

/** 걷기를 시작한 시각이 저녁 6시 반 이후거나 새벽이면 밤 그림 */
function isNight(day) {
  const walk = day.moves?.find((m) => m.mode === 'walking') ?? null
  const t = walk?.start ?? day.track?.[0]?.t
  if (t == null) return false
  const d = new Date(t)
  const h = kstHour(t) + d.getUTCMinutes() / 60
  return h >= 18.5 || h < 5
}

// 대표 건물 → 그 장소 전용 그림
const LANDMARK_THEME = {
  namsan: 'seoul', lotte: 'jamsil', gwangan: 'busan', bridge: 'busan', hallasan: 'jeju',
  hanok: 'hanok', osaka_castle: 'osaka', pagoda: 'kyoto', tokyo_tower: 'tokyo',
}
// 대표 건물이 없을 때 그림 종류 → 공통 그림
const KIND_THEME = { sea: 'sea', mountain: 'country', hanok: 'hanok', japan: 'japan', city: 'city', abroad: 'abroad' }
/** 어느 그림에나 얹는 공통 대표 건물 */
export const SCENE_LANDMARKS = ['tower', 'eiffel', 'dome', 'stupa', 'skyscraper', 'clocktower', 'castle', 'palm', 'lighthouse']

/**
 * 일기 한 장 → { place, theme, landmark, color, region, season, night, label }
 * place: park(동네) · sea · island · city(멀리 간 국내) · abroad
 * theme: 그릴 그림(park · city · seoul · jamsil · busan · hanok · country · sea · jeju · osaka · kyoto · tokyo · japan · abroad)
 * 장소 이름·분위기는 day.place(lib/places.js)를 쓰고, 없으면 여기서 찾는다.
 */
export function sceneOf(day) {
  const c = center(day)
  const where = day.place ?? dayPlace(day, null)
  let place = 'park'
  if (where && where.country !== '한국') place = 'abroad'
  else if (c && inBox(c, JEJU)) place = 'island'
  else if (c && (COAST.some(([lat, lon]) => haversineMeters(c, { lat, lon }) <= COAST_KM * 1000) || (where?.kind === 'sea' && where.km <= 12))) place = 'sea'
  else if (day.trip) place = 'city'

  let theme = 'park'
  if (place === 'island') theme = 'jeju'
  else if (place !== 'park') {
    theme = LANDMARK_THEME[where?.landmark] ?? KIND_THEME[where?.kind] ?? (place === 'abroad' ? 'abroad' : 'city')
    if (place === 'sea' && !['sea', 'busan', 'jeju'].includes(theme)) theme = 'sea'
  }
  const landmark = SCENE_LANDMARKS.includes(where?.landmark) ? where.landmark : null
  const name = place === 'park' ? PLACE_LABEL.park : where?.name ?? PLACE_LABEL[place]
  const season = seasonOf(day.date, c?.lat ?? where?.lat ?? null)
  const night = isNight(day)
  return {
    place, theme, landmark, color: where?.color ?? null, region: name, season, night,
    label: `${name} · ${SEASON_LABEL[season]}${night ? ' 밤' : ''}`,
  }
}

/**
 * '올해의 장면' 카드로 쓸 날을 고른다: 제일 긴 길을 걸은 날, 바닷가·섬·먼 나라·국내 여행지에서 걸은 날, 밤 산책,
 * 가장 많이 걸은 달의 하루. 되도록 장소가 겹치지 않게, 그다음엔 그림이 겹치지 않게 n장을 고른다. → [{ d, title, scene }]
 */
export function pickScenes(days, review, n = 3) {
  if (!days?.length || !review) return []
  const withScene = days.map((d) => ({ d, scene: sceneOf(d) }))
  const byWalk = [...withScene].sort((a, b) => b.d.walkMeters - a.d.walkMeters)
  const cands = []
  const best = withScene.find((x) => x.d.date === review.bestDay?.date)
  if (best && best.d.walkMeters > 0) cands.push({ ...best, title: '제일 긴 길을 걸은 날' })
  for (const place of ['abroad', 'island', 'sea', 'city']) {
    const seen = new Set()
    for (const x of byWalk) {
      if (x.scene.place !== place || seen.has(x.scene.theme)) continue
      seen.add(x.scene.theme)
      cands.push({ ...x, title: `${x.scene.region}에서` })
    }
  }
  const night = byWalk.find((x) => x.scene.night && x.d.walkMeters > 0)
  if (night) cands.push({ ...night, title: '밤 산책' })
  const month = withScene.find((x) => x.d.date === review.topMonth?.best?.date)
  if (month) cands.push({ ...month, title: `${Number(review.topMonth.month.slice(5))}월의 하루` })
  // 그래도 모자라면 많이 걸은 순서로 채운다
  for (const x of byWalk) cands.push({ ...x, title: `${Number(x.d.date.slice(5, 7))}월 ${Number(x.d.date.slice(8))}일 산책` })

  const out = []
  const dates = new Set()
  const places = new Set()
  const themes = new Set()
  for (const pass of ['place', 'theme', 'any']) {
    for (const c of cands) {
      if (out.length >= n || dates.has(c.d.date)) continue
      if (pass === 'place' && places.has(c.scene.place)) continue
      if (pass === 'theme' && themes.has(c.scene.theme)) continue
      out.push(c)
      dates.add(c.d.date)
      places.add(c.scene.place)
      themes.add(c.scene.theme)
    }
  }
  return out
}

// ── 그림(80×56칸) ──────────────────────────────────────────────────
// 칸 하나 = 사각형 하나. 같은 날은 같은 그림이 나오게 날짜로 난수를 고정한다.

function rng(str) {
  let s = 2166136261
  for (const ch of str) s = Math.imul(s ^ ch.charCodeAt(0), 16777619)
  return () => {
    s = Math.imul(s ^ (s >>> 15), 2246822507) >>> 0
    s = (s + 0x6d2b79f5) >>> 0
    return s / 2 ** 32
  }
}

const SKY = { spring: '#d7ecf7', summer: '#bfe3f7', autumn: '#f4e2c4', winter: '#e3ecf2' }
const SKY_LOW = { spring: '#eaf5ea', summer: '#dcf1fb', autumn: '#f8ecd6', winter: '#f1f5f8' }
const NIGHT_SKY = '#27304f'
const NIGHT_LOW = '#323d63'
const GRASS = { spring: '#9cc46a', summer: '#6f9f4e', autumn: '#b9a55a', winter: '#eef2f4' }
const LEAF = { spring: '#f6b7c8', summer: '#4f8a3c', autumn: '#e08a3c', winter: '#cfd8de' }
const LEAF_HI = { spring: '#fbd7e1', summer: '#6fae55', autumn: '#f2aa62', winter: '#ffffff' }
const LIT = '#ffd970'
const LAMP = '#ffe9a8'

// 해·달을 왼쪽에 둘 그림(오른쪽에 큰 건물이 있는 곳)
const SUN_LEFT = new Set(['seoul', 'jamsil', 'osaka', 'kyoto', 'tokyo', 'busan', 'jeju'])

function line(ctx, x0, y0, x1, y1, c) {
  const dx = Math.abs(x1 - x0)
  const dy = -Math.abs(y1 - y0)
  const sx = x0 < x1 ? 1 : -1
  const sy = y0 < y1 ? 1 : -1
  let err = dx + dy
  for (let i = 0; i < 200; i += 1) {
    ctx.add(x0, y0, 1, 1, c)
    if (x0 === x1 && y0 === y1) break
    const e2 = 2 * err
    if (e2 >= dy) {
      err += dy
      x0 += sx
    }
    if (e2 <= dx) {
      err += dx
      y0 += sy
    }
  }
}

/** 둥근 언덕: 가운데가 top, 양 끝이 base */
function hill(ctx, x0, x1, top, base, c) {
  const mid = (x0 + x1) / 2
  const half = (x1 - x0) / 2
  for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x += 1) {
    const t = (x - mid) / half
    const y = Math.round(top + (base - top) * t * t)
    ctx.add(x, y, 1, base - y + 1, c)
  }
}

/** 뾰족한 산: 꼭대기 (cx, top), 바닥 반폭 half */
function peak(ctx, cx, top, half, base, c, cap) {
  for (let y = top; y <= base; y += 1) {
    const w = Math.round(((y - top) / Math.max(1, base - top)) * half)
    ctx.add(cx - w, y, w * 2 + 1, 1, cap && y < top + 3 ? cap : c)
  }
}

function roundTree(ctx, cx, baseY, h, leafOverride) {
  const { add, season, night } = ctx
  const trunk = night ? '#3f3326' : '#7a5a3c'
  const th = Math.max(2, Math.round(h * 0.4))
  add(cx - 1, baseY - th, 2, th, trunk)
  const top = baseY - h
  if (season === 'winter' && !leafOverride) {
    add(cx - 1, top + 1, 2, h - th, trunk)
    add(cx - 3, top + 2, 2, 1, trunk)
    add(cx + 2, top + 1, 2, 1, trunk)
    add(cx - 3, top + 1, 2, 1, '#ffffff')
    add(cx + 2, top, 2, 1, '#ffffff')
    add(cx - 1, top, 2, 1, '#ffffff')
    return
  }
  const leaf = leafOverride ?? (night ? '#2f4a2c' : LEAF[season])
  const rw = Math.max(2, Math.round(h * 0.38))
  const body = Math.max(2, h - th)
  add(cx - rw + 1, top, rw * 2 - 2, 1, leaf)
  add(cx - rw, top + 1, rw * 2, body - 1, leaf)
  if (!night && !leafOverride) add(cx - rw + 1, top + 1, 2, 2, LEAF_HI[season])
}

function pine(ctx, cx, baseY, h) {
  const c = ctx.night ? '#22382a' : '#3f6b45'
  ctx.add(cx, baseY - 2, 1, 2, ctx.night ? '#3f3326' : '#6b4f35')
  peak(ctx, cx, baseY - h, Math.round(h / 3), baseY - 2, c, ctx.season === 'winter' ? '#ffffff' : null)
}

/** 아무렇게나 늘어선 건물들 */
function skyline(ctx, x0, x1, minH, maxH, baseY, tones, { lit = 0.45, minW = 6, maxW = 11 } = {}) {
  const { add, r, night } = ctx
  let x = x0
  while (x < x1) {
    const w = minW + Math.floor(r() * (maxW - minW + 1))
    const h = minH + Math.floor(r() * (maxH - minH + 1))
    const top = baseY - h
    add(x, top, w, h, tones[Math.floor(r() * tones.length)])
    for (let wy = top + 2; wy < baseY - 1; wy += 3) {
      for (let wx = x + 1; wx < x + w - 1; wx += 2) if (r() < lit) add(wx, wy, 1, 1, night ? LIT : '#e9f3f8')
    }
    x += w + 1
  }
}

function sky(ctx, theme) {
  const { add, r, night, season } = ctx
  add(0, 0, W, HORIZON + 2, night ? NIGHT_SKY : SKY[season])
  add(0, 22, W, HORIZON - 20, night ? NIGHT_LOW : SKY_LOW[season])
  const left = SUN_LEFT.has(theme)
  const sx = left ? 6 : 64
  if (night) {
    add(sx, 5, 6, 6, '#f6e7a1')
    add(sx + 2, 5, 4, 2, NIGHT_SKY) // 초승달 모양
    for (let i = 0; i < 16; i += 1) add(Math.floor(r() * W), Math.floor(r() * 24), 1, 1, i % 4 ? '#fff7d6' : '#b9c4ff')
  } else {
    const sun = season === 'winter' ? '#fff3c4' : '#ffd25e'
    add(sx + 1, 4, 5, 7, sun)
    add(sx, 5, 7, 5, sun)
    const cx = left ? 52 : 12
    add(cx, 8, 12, 3, '#ffffff')
    add(cx + 3, 6, 6, 2, '#ffffff')
    add(cx + 22 > W ? cx - 30 : cx + 20, 13, 8, 2, '#ffffff')
  }
}

function weather(ctx) {
  const { add, r, season } = ctx
  const fall = { spring: '#f6b7c8', autumn: '#e08a3c', winter: '#ffffff' }[season]
  if (!fall) return
  for (let i = 0; i < 12; i += 1) add(Math.floor(r() * W), Math.floor(r() * 44), 1, 1, fall)
}

/** 걷는 길(발끝 줄 SCENE_FOOT가 길 가운데쯤) */
function path(ctx, color, edge) {
  ctx.add(0, 45, W, 9, color)
  ctx.add(0, 45, W, 1, edge)
}

/** '#rrggbb' 색을 f(0~1)만큼 어둡게 */
function shade(hex, f = 0.25) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex ?? '')
  if (!m) return hex
  const n = parseInt(m[1], 16)
  const c = (v) => Math.max(0, Math.round(v * (1 - f))).toString(16).padStart(2, '0')
  return `#${c((n >> 16) & 255)}${c((n >> 8) & 255)}${c(n & 255)}`
}

// 공통 대표 건물: 오른쪽(가운데 x=64)에 바닥 base로 세운다. 색은 그 도시의 대표 색.
const SPRITES = {
  // 전망탑(기둥 + 전망대 + 안테나)
  tower(ctx, base, color) {
    const { add, night } = ctx
    const c = night ? '#c9c7da' : '#e9e4d8'
    add(63, base - 27, 2, 27, c)
    add(64, base - 27, 1, 27, night ? '#a9a7bd' : '#cfc9bd')
    add(60, base - 24, 8, 3, night ? LIT : color)
    add(61, base - 21, 6, 1, shade(color, 0.3))
    add(64, base - 33, 1, 6, night ? '#ff8a7a' : '#c0533f')
    add(61, base - 3, 6, 3, c)
  },
  // 격자탑(아래가 넓은 A자와 가운데 아치)
  eiffel(ctx, base, color) {
    const { add, night } = ctx
    const c = night ? '#b08a5a' : color
    const top = base - 31
    for (let y = top; y <= base; y += 1) {
      const w = Math.max(1, Math.round(1 + (y - top) * 0.5))
      add(64 - Math.floor(w / 2), y, w, 1, c)
      if (y > base - 7) {
        const hole = Math.round((y - (base - 7)) * 1.3)
        add(64 - Math.floor(hole / 2), y, hole, 1, night ? NIGHT_LOW : SKY_LOW[ctx.season])
      }
    }
    add(60, base - 18, 9, 1, shade(c, 0.3))
    add(58, base - 9, 13, 1, shade(c, 0.3))
    if (night) for (let y = top + 2; y < base; y += 4) add(64, y, 1, 1, LIT)
  },
  // 둥근 지붕 건물(성당·사원·의사당)
  dome(ctx, base, color) {
    const { add, night } = ctx
    const wall = night ? '#8a8270' : '#f3ecdd'
    add(54, base - 10, 21, 10, wall)
    for (let x = 56; x < 74; x += 3) add(x, base - 8, 1, 7, night ? '#6b6255' : '#d9cdb4')
    add(53, base - 11, 23, 1, shade(wall, 0.15))
    const d = night ? shade(color, 0.35) : color
    for (let y = 0; y < 7; y += 1) {
      const half = Math.round(Math.sqrt(49 - (6 - y) ** 2))
      add(64 - half, base - 18 + y, half * 2 + 1, 1, d)
    }
    add(63, base - 21, 3, 3, d)
    add(64, base - 24, 1, 3, night ? LIT : '#e0b23c')
  },
  // 불탑(금빛 종 모양 + 첨탑)
  stupa(ctx, base, color) {
    const { add, night } = ctx
    const g = night ? '#b08a3a' : color
    add(54, base - 3, 21, 3, shade(g, 0.25))
    add(56, base - 6, 17, 3, g)
    for (let y = 0; y < 9; y += 1) {
      const half = Math.round(2 + y * 0.75)
      add(64 - half, base - 15 + y, half * 2 + 1, 1, g)
    }
    for (let y = 0; y < 8; y += 1) add(64 - (y < 3 ? 1 : 0), base - 23 + y, y < 3 ? 3 : 1, 1, shade(g, 0.15))
    add(64, base - 26, 1, 3, night ? LIT : '#fff3c4')
  },
  // 고층 빌딩 둘
  skyscraper(ctx, base, color) {
    const { add, r, night } = ctx
    const glass = night ? '#4a5578' : color
    const glass2 = shade(glass, 0.2)
    add(55, base - 30, 7, 30, glass)
    add(57, base - 33, 3, 3, glass)
    add(58, base - 36, 1, 3, glass2)
    add(65, base - 24, 9, 24, glass2)
    add(66, base - 27, 7, 3, glass2)
    for (let y = base - 28; y < base - 1; y += 3) {
      for (let x = 56; x < 61; x += 2) if (r() < 0.6) add(x, y, 1, 1, night ? LIT : '#e9f3f8')
      for (let x = 66; x < 73; x += 2) if (r() < 0.5) add(x, y + 1, 1, 1, night ? LIT : '#e9f3f8')
    }
  },
  // 시계탑
  clocktower(ctx, base, color) {
    const { add, night } = ctx
    const c = night ? '#7a6a55' : color
    add(60, base - 24, 8, 24, c)
    add(59, base - 25, 10, 1, shade(c, 0.25))
    add(62, base - 21, 4, 4, night ? LIT : '#fbf4e6')
    add(63, base - 20, 1, 2, '#3b3a3d')
    // 뾰족 지붕: 위가 좁고 아래가 넓다
    for (let y = 0; y < 8; y += 1) {
      const w = 1 + Math.floor(y * 1.3)
      add(64 - Math.floor(w / 2), base - 33 + y, w, 1, shade(c, 0.35))
    }
    for (let y = base - 14; y < base - 2; y += 4) add(62, y, 4, 2, night ? LIT : shade(c, 0.4))
  },
  // 성(성벽과 고깔 지붕 탑 둘)
  castle(ctx, base, color) {
    const { add, night } = ctx
    const wall = night ? '#6b6672' : '#d6cdbf'
    add(52, base - 10, 25, 10, wall)
    for (let x = 52; x < 77; x += 3) add(x, base - 12, 2, 2, wall)
    add(62, base - 6, 5, 6, night ? '#3b3a44' : '#7a5a3c')
    for (const tx of [53, 70]) {
      add(tx, base - 19, 6, 19, shade(wall, 0.08))
      for (let y = 0; y < 6; y += 1) add(tx + 3 - Math.floor(y / 2) - 1, base - 25 + y, Math.floor(y / 2) * 2 + 2, 1, night ? shade(color, 0.4) : color)
      add(tx + 2, base - 15, 2, 3, night ? LIT : '#3b3a3d')
    }
  },
  // 등대(빨강·하양 줄무늬)
  lighthouse(ctx, base) {
    const { add, night } = ctx
    add(59, base - 3, 11, 3, night ? '#4a4a55' : '#8f8a82')
    for (let y = base - 23; y < base - 3; y += 1) add(62, y, 5, 1, Math.floor((y - (base - 23)) / 4) % 2 ? '#ffffff' : '#d1473a')
    add(61, base - 26, 7, 3, night ? '#3b3b44' : '#5a5a62')
    add(63, base - 25, 3, 2, night ? LAMP : '#fff3c4')
  },
  // 야자수 둘
  palm(ctx, base) {
    const { add, night } = ctx
    const leaf = night ? '#2f4a2c' : '#4f8a3c'
    for (const [x, h] of [[62, 18], [71, 14]]) {
      for (let y = 0; y < h; y += 1) add(x + Math.floor(y / 6), base - y, 2, 1, night ? '#5a4636' : '#8a6a45')
      const tx = x + Math.floor(h / 6)
      add(tx - 6, base - h - 1, 14, 2, leaf)
      add(tx - 4, base - h - 3, 10, 2, leaf)
      add(tx - 7, base - h + 1, 3, 1, leaf)
      add(tx + 6, base - h + 1, 3, 1, leaf)
      add(tx, base - h + 1, 2, 2, night ? '#5a4636' : '#a0783c')
    }
  },
}

/** 그 장소의 공통 대표 건물을 그린다. 그렸으면 true */
function landmarkSprite(ctx, base) {
  const fn = SPRITES[ctx.landmark]
  if (!fn) return false
  fn(ctx, base, ctx.color ?? '#9fb0bd')
  return true
}

const THEMES = {
  // 동네 산책길: 아파트, 가로수, 벤치, 가로등
  park(ctx) {
    const { add, r, night, season } = ctx
    const wall = night ? '#4a4d66' : '#efe6d6'
    const side = night ? '#3b3e55' : '#d9ccb6'
    const band = night ? '#55607d' : '#8fb0c9'
    for (const [x, w, h] of [[2, 14, 24], [17, 10, 18], [53, 12, 22], [66, 12, 16]]) {
      const top = HORIZON - h
      add(x, top, w, h, wall)
      add(x + w - 2, top, 2, h, side)
      add(x, top, w, 2, band)
      for (let wy = top + 4; wy < HORIZON - 1; wy += 3) {
        for (let wx = x + 1; wx < x + w - 3; wx += 2) add(wx, wy, 1, 1, night ? (r() < 0.45 ? LIT : '#3b3e55') : '#b7c9d6')
      }
    }
    add(0, HORIZON, W, H - HORIZON, night ? '#3d5236' : GRASS[season])
    for (const tx of [30, 38, 46]) roundTree(ctx, tx, HORIZON + 2, 10)
    path(ctx, night ? '#6b5d48' : season === 'winter' ? '#e4e0d8' : '#d9c39a', night ? '#5a4d3a' : '#c4ab7e')
    // 벤치
    add(5, 38, 12, 1, '#8a6a45')
    add(5, 41, 12, 2, '#8a6a45')
    add(6, 43, 1, 2, '#5a4636')
    add(15, 43, 1, 2, '#5a4636')
    // 가로등
    const pole = night ? '#2b2e3a' : '#5a5f6b'
    add(57, 22, 1, 24, pole)
    add(55, 21, 5, 2, pole)
    add(56, 23, 3, 1, night ? LAMP : '#e7e3d4')
    if (night) {
      for (let y = 24; y < 52; y += 1) {
        const w = Math.round((y - 24) * 0.45)
        add(57 - w, y, w * 2 + 1, 1, 'rgba(255,233,168,0.16)')
      }
    }
    // 길가 꽃·풀
    for (let i = 0; i < 8; i += 1) add(Math.floor(r() * W), 54 + Math.floor(r() * 2), 1, 1, season === 'spring' ? '#f6b7c8' : night ? '#4d6644' : '#5e8a42')
  },

  // 낯선 도시: 빌딩, 차도·건널목, 신호등, 인도
  city(ctx) {
    const { add, night } = ctx
    const tones = night ? ['#3b3f5c', '#454a6b', '#32364f'] : ['#b8a48d', '#c9b8a3', '#a8957e', '#9fb0bd']
    skyline(ctx, 0, W, 10, 24, HORIZON, tones)
    landmarkSprite(ctx, HORIZON)
    add(0, HORIZON, W, 9, night ? '#3f3f49' : '#8f8a82')
    for (let i = 2; i < W; i += 10) add(i, HORIZON + 4, 5, 1, '#f2e6c9')
    for (let x = 6; x < 22; x += 3) add(x, HORIZON, 2, 9, night ? '#9a98a6' : '#f4f1ea') // 건널목
    // 버스
    add(46, HORIZON - 3, 16, 7, night ? shade(ctx.color ?? '#5fa36b', 0.35) : ctx.color ?? '#5fa36b')
    add(47, HORIZON - 2, 14, 2, night ? LIT : '#d8eef5')
    add(48, HORIZON + 4, 3, 2, '#2b2b2b')
    add(57, HORIZON + 4, 3, 2, '#2b2b2b')
    // 인도(보도블록)
    add(0, 43, W, H - 43, night ? '#5b5866' : '#d6cdbf')
    for (let y = 46; y < H; y += 4) add(0, y, W, 1, night ? '#504d5a' : '#c8beae')
    add(0, 43, W, 1, night ? '#6d6a78' : '#efe8dc')
    // 신호등
    add(24, 22, 1, 22, '#4a4d57')
    add(23, 19, 3, 6, '#2f3138')
    add(24, 20, 1, 1, night ? '#ff6b5e' : '#b54a3f')
    add(24, 23, 1, 1, '#7fd18b')
  },

  // 서울: 남산과 N서울타워, 한강 다리, 강변 산책길
  seoul(ctx) {
    const { add, r, night, season } = ctx
    hill(ctx, 30, 86, 17, 30, night ? '#2e4a33' : season === 'autumn' ? '#9b8f4a' : season === 'winter' ? '#b9c6c0' : '#5f9447')
    const tower = night ? '#d8d6e6' : '#f4f1ea'
    add(57, 5, 2, 13, tower)
    add(58, 5, 1, 13, night ? '#a9a7bd' : '#cfc9bd')
    add(55, 8, 6, 3, night ? LIT : '#e2ddd2')
    add(55, 10, 6, 1, night ? '#c89b3c' : '#b9b2a4')
    add(56, 11, 4, 1, tower)
    add(57, 0, 1, 5, night ? '#ff8a7a' : '#c0533f')
    const tones = night ? ['#3b3f5c', '#454a6b', '#32364f'] : ['#c9b8a3', '#b8a48d', '#d8cbb8', '#a9b7c2']
    skyline(ctx, 0, 30, 4, 9, 30, tones, { lit: 0.35, minW: 4, maxW: 7 })
    skyline(ctx, 66, W, 3, 7, 30, tones, { lit: 0.35, minW: 4, maxW: 7 })
    skyline(ctx, 30, 66, 2, 4, 30, tones, { lit: 0.35, minW: 3, maxW: 6 })
    // 한강과 다리
    add(0, 30, W, 7, night ? '#2c4466' : '#6fa8cf')
    for (let i = 0; i < 9; i += 1) add(Math.floor(r() * 74), 32 + Math.floor(r() * 4), 4, 1, night ? 'rgba(255,217,112,0.7)' : '#b9dcf0')
    add(0, 28, W, 2, night ? '#55586a' : '#9a9a9a')
    for (let x = 4; x < W; x += 13) add(x, 30, 2, 6, night ? '#4a4d5e' : '#8a8a8a')
    if (night) for (let x = 1; x < W; x += 4) add(x, 27, 1, 1, LIT)
    // 강변 공원
    add(0, 37, W, H - 37, night ? '#3d5236' : GRASS[season])
    path(ctx, night ? '#6b6a72' : '#cfc9bd', night ? '#5a5962' : '#b7b0a2')
    for (let x = 2; x < W; x += 9) add(x, 49, 4, 1, night ? '#8a8a92' : '#e8e2d6') // 자전거길 줄
    roundTree(ctx, 8, 44, 7)
    roundTree(ctx, 70, 44, 7)
  },

  // 잠실: 롯데월드타워, 석촌호수, 호숫가 길
  jamsil(ctx) {
    const { add, r, night, season } = ctx
    const tones = night ? ['#3b3f5c', '#454a6b', '#32364f'] : ['#c9b8a3', '#b8a48d', '#a9b7c2']
    skyline(ctx, 0, W, 6, 15, 31, tones, { lit: 0.4, minW: 5, maxW: 9 })
    const glass = night ? '#6f7a9c' : '#a9b9c7'
    const seam = night ? '#9aa6c4' : '#d7e1e9'
    for (let y = 2; y <= 31; y += 1) {
      const w = Math.max(1, Math.round(1 + (y - 2) * 0.3))
      add(56 - Math.floor(w / 2), y, w, 1, glass)
    }
    add(56, 2, 1, 2, night ? NIGHT_SKY : SKY[season]) // 갈라진 꼭대기
    add(55, 1, 1, 2, glass)
    add(57, 1, 1, 2, glass)
    for (let y = 6; y < 31; y += 1) add(56, y, 1, 1, seam)
    if (night) {
      add(55, 1, 3, 1, '#ff8a7a')
      for (let y = 8; y < 30; y += 3) add(54 + (y % 2), y, 1, 1, LIT)
    }
    // 석촌호수
    add(0, 31, W, 6, night ? '#2c4466' : '#7cb6d6')
    for (let i = 0; i < 7; i += 1) add(Math.floor(r() * 74), 32 + Math.floor(r() * 4), 4, 1, night ? 'rgba(255,217,112,0.6)' : '#c4e2f2')
    add(0, 37, W, H - 37, night ? '#3d5236' : GRASS[season])
    path(ctx, night ? '#6b5d48' : '#e2d3b4', night ? '#5a4d3a' : '#c9b68f')
    for (const tx of [6, 16, 68]) roundTree(ctx, tx, 44, 8, season === 'spring' ? (night ? '#7a5a73' : '#f6b7c8') : null)
  },

  // 부산: 광안대교와 해운대 빌딩, 모래사장
  busan(ctx) {
    const { add, r, night } = ctx
    const tones = night ? ['#3b3f5c', '#454a6b', '#2f3550'] : ['#8fa3b3', '#a3b3bf', '#7f93a4']
    skyline(ctx, 0, 34, 12, 24, 28, tones, { lit: 0.5, minW: 4, maxW: 6 })
    const sea = night ? '#2f4f7a' : '#5aa6d6'
    add(0, 28, W, 17, sea)
    for (let i = 0; i < 12; i += 1) add(Math.floor(r() * 74), 30 + Math.floor(r() * 13), 4, 1, night ? '#5d7fa8' : '#d8f0fb')
    // 광안대교
    const steel = night ? '#9aa0b8' : ctx.color && ctx.landmark === 'bridge' && ctx.color !== '#5aa6d6' ? ctx.color : '#7d8790'
    add(0, 26, W, 2, night ? '#55586a' : '#6f777e')
    for (const tx of [36, 60]) add(tx, 13, 2, 13, steel)
    line(ctx, 37, 13, 48, 25, steel)
    line(ctx, 61, 13, 49, 25, steel)
    line(ctx, 36, 13, 26, 25, steel)
    line(ctx, 61, 13, 72, 25, steel)
    if (night) for (let x = 2; x < W; x += 3) add(x, 25, 1, 1, x % 2 ? '#7fd0ff' : '#c58bff')
    for (let x = 6; x < W; x += 14) add(x, 28, 2, 4, night ? '#4a4d5e' : '#9aa0a6')
    // 모래사장
    add(0, 45, W, H - 45, night ? '#b9a77e' : '#f1dfb0')
    add(0, 45, W, 1, night ? '#5d7fa8' : '#ffffff')
    for (let i = 0; i < 10; i += 1) add(Math.floor(r() * W), 47 + Math.floor(r() * 8), 1, 1, night ? '#a8966e' : '#e2cc96')
  },

  // 바닷가: 등대, 돛단배, 모래사장
  sea(ctx) {
    const { add, r, night } = ctx
    const sea = night ? '#2f4f7a' : '#6fb3d9'
    add(0, 30, W, 15, sea)
    for (let i = 0; i < 12; i += 1) add(Math.floor(r() * 74), 32 + Math.floor(r() * 12), 4, 1, night ? '#5d7fa8' : '#d8f0fb')
    // 돛단배
    add(10, 28, 10, 2, '#8a6a45')
    add(14, 20, 1, 8, '#5a4636')
    add(15, 21, 4, 6, '#fbf4e6')
    const lm = ctx.landmark && ctx.landmark !== 'lighthouse' && ctx.landmark !== 'palm'
    if (lm) {
      // 언덕 위 대표 건물
      add(50, 33, 30, 12, night ? '#4a4a55' : '#b9ab92')
      add(53, 31, 26, 2, night ? '#4a4a55' : '#b9ab92')
      landmarkSprite(ctx, 31)
    } else if (ctx.landmark !== 'palm') {
      // 바위와 등대
      add(60, 36, 16, 9, night ? '#4a4a55' : '#8f8a82')
      add(62, 34, 11, 2, night ? '#4a4a55' : '#8f8a82')
      for (let y = 14; y < 34; y += 1) add(65, y, 5, 1, Math.floor((y - 14) / 4) % 2 ? '#ffffff' : '#d1473a')
      add(64, 11, 7, 3, night ? '#3b3b44' : '#5a5a62')
      add(66, 12, 3, 2, night ? LAMP : '#fff3c4')
      if (night) {
        for (let i = 0; i < 18; i += 1) add(48 - i, 12 + Math.floor(i / 6), 1, 1, 'rgba(255,233,168,0.5)')
      }
    }
    add(0, 45, W, H - 45, night ? '#b9a77e' : '#f1dfb0')
    if (ctx.landmark === 'palm') landmarkSprite(ctx, 47)
    add(0, 45, W, 1, night ? '#5d7fa8' : '#ffffff')
    for (let i = 0; i < 8; i += 1) add(Math.floor(r() * W), 47 + Math.floor(r() * 8), 1, 1, night ? '#a8966e' : '#e2cc96')
  },

  // 제주: 한라산, 바다, 돌담, 돌하르방, 귤나무
  jeju(ctx) {
    const { add, r, night, season } = ctx
    peak(ctx, 40, 12, 40, 31, night ? '#2b3d3a' : '#7d9b86', season === 'winter' ? '#ffffff' : null)
    add(0, 29, W, 3, night ? '#2f4f7a' : '#6fb3d9')
    add(0, 32, W, H - 32, night ? '#3d5236' : season === 'spring' ? '#c9d65a' : GRASS[season])
    if (season === 'spring' && !night) for (let i = 0; i < 30; i += 1) add(Math.floor(r() * W), 33 + Math.floor(r() * 8), 2, 1, '#f3d23c') // 유채꽃
    // 돌담(검은 현무암)
    for (let x = 0; x < W; x += 3) add(x, 40 + (x % 2), 3, 3 - (x % 2), x % 6 ? '#3a3a3f' : '#2a2a2e')
    path(ctx, night ? '#6b5d48' : '#d9c39a', night ? '#5a4d3a' : '#c4ab7e')
    // 돌하르방
    const stone = night ? '#4a4a52' : '#7d7a74'
    const dark = night ? '#35353b' : '#5d5a55'
    add(9, 24, 8, 2, stone)
    add(10, 22, 6, 2, stone)
    add(10, 26, 6, 6, stone)
    add(11, 28, 1, 1, dark)
    add(14, 28, 1, 1, dark)
    add(12, 29, 2, 2, dark)
    add(9, 32, 8, 12, stone)
    add(10, 34, 6, 1, dark)
    add(9, 44, 8, 2, dark)
    // 귤나무
    roundTree(ctx, 67, 44, 12, night ? '#2f4a2c' : '#4f8a3c')
    for (const [x, y] of [[63, 35], [66, 37], [70, 34], [68, 40], [64, 39], [71, 38]]) add(x, y, 2, 2, night ? '#b8722e' : '#f39a2b')
  },

  // 한옥 마을(경주·전주): 기와지붕, 흙담, 감나무
  hanok(ctx) {
    const { add, r, night, season } = ctx
    hill(ctx, -20, 100, 18, HORIZON, night ? '#2c3f33' : '#9db57f')
    add(0, HORIZON, W, H - HORIZON, night ? '#4d4a44' : '#d6c7a6')
    for (const [x, w] of [[1, 28], [50, 29]]) {
      const roof = night ? '#2f2f36' : '#4b4a52'
      add(x + 2, 31, w - 4, 9, night ? '#8a8270' : '#f3ecdd') // 흰 벽
      for (let px = x + 3; px < x + w - 3; px += 6) add(px, 31, 1, 9, night ? '#5a4030' : '#8a5a3c') // 나무 기둥
      for (let px = x + 5; px < x + w - 5; px += 6) add(px, 33, 3, 4, night ? (r() < 0.6 ? LIT : '#6b6255') : '#d9cdb4') // 창호
      add(x, 27, w, 4, roof)
      add(x - 1, 26, 2, 1, roof) // 처마 끝이 살짝 들림
      add(x + w - 1, 26, 2, 1, roof)
      add(x + 3, 25, w - 6, 2, roof)
      add(x + 3, 25, w - 6, 1, night ? '#55555f' : '#76757d')
      add(x + 2, 25, 1, 1, '#ffffff')
      add(x + w - 3, 25, 1, 1, '#ffffff')
    }
    // 돌담
    add(0, 40, W, 4, night ? '#5d5a55' : '#a49c8c')
    for (let x = 0; x < W; x += 4) add(x + (x % 8 ? 2 : 0), 41, 2, 1, night ? '#4a4844' : '#8d8576')
    add(0, 39, W, 1, night ? '#2f2f36' : '#4b4a52')
    path(ctx, night ? '#6b5d48' : '#d9c39a', night ? '#5a4d3a' : '#c4ab7e')
    // 감나무
    roundTree(ctx, 40, 39, 14, season === 'winter' ? null : night ? '#3a4a2c' : season === 'autumn' ? '#c98a3a' : '#5f8a3c')
    if (season === 'autumn' || season === 'winter') {
      for (const [x, y] of [[36, 28], [39, 30], [43, 27], [41, 33], [37, 32]]) add(x, y, 2, 2, night ? '#b05a2a' : '#ef6b2b')
    }
  },

  // 산과 들(지역 표에 없는 여행지): 겹친 산, 논밭, 시골집
  country(ctx) {
    const { add, r, night, season } = ctx
    peak(ctx, 18, 14, 26, HORIZON - 2, night ? '#34445e' : '#a9c2cf', season === 'winter' ? '#ffffff' : null)
    peak(ctx, 58, 10, 30, HORIZON - 2, night ? '#2f3d55' : '#97b4c2', season === 'winter' ? '#ffffff' : null)
    hill(ctx, -10, 50, 22, HORIZON, night ? '#2c3f33' : season === 'autumn' ? '#b48a4a' : season === 'winter' ? '#dfe6e3' : '#6f9f4e')
    hill(ctx, 30, 95, 24, HORIZON, night ? '#26382c' : season === 'autumn' ? '#a3713c' : season === 'winter' ? '#d3dcd8' : '#5f8f44')
    // 논밭
    const field = night ? '#3d5236' : { spring: '#9cc46a', summer: '#79a957', autumn: '#e0c160', winter: '#eef2f4' }[season]
    add(0, HORIZON, W, H - HORIZON, field)
    for (let y = HORIZON + 2; y < 44; y += 3) add(0, y, W, 1, night ? '#344832' : season === 'autumn' ? '#cfae4c' : season === 'winter' ? '#dde3e6' : '#6a9a4a')
    // 시골집
    add(62, 28, 12, 7, night ? '#8a8270' : '#f3ecdd')
    add(60, 25, 16, 3, night ? '#5a3a30' : ctx.color && ctx.color !== '#5f8f44' ? shade(ctx.color, 0.1) : '#b5573e')
    add(66, 30, 3, 5, night ? LIT : '#8a5a3c')
    path(ctx, night ? '#6b5d48' : season === 'winter' ? '#e4e0d8' : '#cdb48a', night ? '#5a4d3a' : '#b89f74')
    for (let i = 0; i < 8; i += 1) add(Math.floor(r() * W), 54 + Math.floor(r() * 2), 1, 1, night ? '#4d6644' : '#5e8a42')
  },

  // 오사카: 오사카성(돌 기단·흰 벽·초록 지붕), 해자, 돌길
  osaka(ctx) {
    const { add, r, night, season } = ctx
    const far = night ? ['#353a55', '#3b3f5c'] : ['#cfc3b2', '#c3b6a4', '#b9c4cc']
    skyline(ctx, 0, W, 3, 8, 30, far, { lit: 0.3, minW: 4, maxW: 7 })
    for (const tx of [6, 14, 24, 72]) pine(ctx, tx, 31, 9)
    // 돌 기단
    const stone = night ? '#5b5a66' : '#a49c8c'
    for (let y = 22; y <= 31; y += 1) {
      const inset = Math.round((31 - y) * 0.45)
      add(40 + inset, y, 32 - inset * 2, 1, stone)
    }
    for (let i = 0; i < 14; i += 1) add(42 + Math.floor(r() * 28), 24 + Math.floor(r() * 7), 2, 1, night ? '#4d4c57' : '#8d8576')
    // 성: 흰 벽 + 초록 지붕 세 층
    const wall = night ? '#e9dfc4' : '#f7f3ea'
    const roof = night ? '#2f4b44' : '#4f7f6a'
    const gold = '#e0b23c'
    const win = night ? LIT : '#3b3a3d'
    add(46, 17, 20, 5, wall)
    add(44, 15, 24, 2, roof)
    add(43, 14, 1, 1, roof)
    add(68, 14, 1, 1, roof)
    for (let x = 48; x < 64; x += 3) add(x, 19, 1, 1, win)
    add(49, 12, 14, 3, wall)
    add(47, 10, 18, 2, roof)
    add(46, 9, 1, 1, roof)
    add(65, 9, 1, 1, roof)
    for (let x = 51; x < 61; x += 3) add(x, 13, 1, 1, win)
    add(52, 7, 8, 3, wall)
    add(50, 5, 12, 2, roof)
    add(53, 4, 6, 1, roof)
    add(52, 3, 1, 1, gold)
    add(59, 3, 1, 1, gold)
    add(55, 8, 2, 1, gold)
    // 해자
    add(0, 32, W, 5, night ? '#2c4466' : '#6e9fb8')
    for (let i = 0; i < 6; i += 1) add(Math.floor(r() * 74), 33 + Math.floor(r() * 3), 4, 1, night ? 'rgba(255,217,112,0.6)' : '#b7d6e6')
    // 돌길
    add(0, 37, W, H - 37, night ? '#4d4a44' : season === 'winter' ? '#eceae4' : '#cfc6b6')
    path(ctx, night ? '#6b6a72' : '#e2dccf', night ? '#5a5962' : '#bdb4a3')
    for (let x = 0; x < W; x += 6) add(x, 48 + ((x / 6) % 2) * 3, 1, 1, night ? '#5a5962' : '#c9c1b1')
  },

  // 교토: 오층탑, 기와집, 토리이, 돌길
  kyoto(ctx) {
    const { add, night, season } = ctx
    hill(ctx, -20, 100, 16, HORIZON, night ? '#2c3f33' : season === 'autumn' ? '#c98a4a' : season === 'spring' ? '#cfb7b9' : '#86a86a')
    // 오층탑
    const wood = night ? '#4a2c24' : '#7b3f2a'
    const roof = night ? '#26262b' : '#3b3a3d'
    for (let i = 0; i < 5; i += 1) {
      const ry = 31 - i * 5
      const hw = 9 - i
      add(56 - (hw - 3), ry - 3, (hw - 3) * 2 + 1, 3, wood)
      if (night && i < 2) add(55, ry - 2, 3, 1, LIT)
      add(56 - hw, ry, hw * 2 + 1, 1, roof)
      add(56 - hw - 1, ry - 1, 1, 1, roof)
      add(56 + hw + 1, ry - 1, 1, 1, roof)
    }
    add(56, 3, 1, 8, roof)
    add(55, 5, 3, 1, roof)
    add(55, 8, 3, 1, roof)
    add(54, 32, 5, 2, wood)
    // 기와집
    for (const x of [2, 20]) {
      add(x + 1, 27, 15, 7, night ? '#6b5d4a' : '#c9a57a')
      add(x + 3, 29, 3, 3, night ? LIT : '#efe6d0')
      add(x + 10, 29, 3, 3, night ? LIT : '#efe6d0')
      add(x, 25, 17, 2, roof)
      add(x + 2, 24, 13, 1, roof)
    }
    // 단풍·벚나무
    const tint = season === 'autumn' ? (night ? '#7a3324' : '#d4552f') : season === 'spring' ? (night ? '#7a5a73' : '#f6b7c8') : null
    roundTree(ctx, 74, 34, 10, tint)
    // 돌길
    add(0, HORIZON, W, H - HORIZON, night ? '#4d4a44' : season === 'winter' ? '#eceae4' : '#cfc6b6')
    path(ctx, night ? '#6b6a72' : '#e2dccf', night ? '#5a5962' : '#bdb4a3')
    for (let x = 1; x < W; x += 5) add(x, 47 + ((x * 7) % 5), 2, 1, night ? '#5a5962' : '#c9c1b1')
    // 토리이(앞쪽 왼편)
    const red = night ? '#a8402f' : '#d9542f'
    add(6, 26, 18, 2, night ? '#26262b' : '#2f2f33')
    add(5, 25, 2, 1, night ? '#26262b' : '#2f2f33')
    add(23, 25, 2, 1, night ? '#26262b' : '#2f2f33')
    add(7, 28, 16, 1, red)
    add(8, 31, 14, 1, red)
    add(9, 28, 2, 23, red)
    add(19, 28, 2, 23, red)
    add(9, 50, 2, 1, '#2f2f33')
    add(19, 50, 2, 1, '#2f2f33')
  },

  // 도쿄: 붉은 탑, 빌딩, 인도
  tokyo(ctx) {
    const { add, night } = ctx
    const tones = night ? ['#3b3f5c', '#454a6b', '#32364f'] : ['#c9b8a3', '#b8a48d', '#a9b7c2']
    skyline(ctx, 0, W, 8, 20, HORIZON, tones, { lit: 0.4 })
    const red = night ? '#c8553f' : '#e2583c'
    const white = night ? '#d8d6e6' : '#f7f3ea'
    for (let y = 3; y <= 33; y += 1) {
      const w = Math.max(1, Math.round(1 + (y - 3) * 0.36))
      const c = (y >= 12 && y <= 13) || (y >= 22 && y <= 23) ? white : red
      add(58 - Math.floor(w / 2), y, w, 1, c)
      if (y > 26) add(58 - Math.floor((y - 27) * 0.4), y, Math.max(1, Math.round((y - 27) * 0.8)), 1, night ? NIGHT_LOW : SKY_LOW[ctx.season])
    }
    add(55, 14, 7, 2, white)
    add(56, 8, 5, 1, white)
    if (night) add(57, 1, 2, 2, '#ff8a7a')
    add(0, HORIZON, W, H - HORIZON, night ? '#5b5866' : '#d6cdbf')
    for (let y = 38; y < H; y += 4) add(0, y, W, 1, night ? '#504d5a' : '#c8beae')
    path(ctx, night ? '#6b6a72' : '#e2dccf', night ? '#5a5962' : '#bdb4a3')
  },

  // 일본 동네: 2층집, 전봇대와 전선, 자판기
  japan(ctx) {
    const { add, r, night } = ctx
    const lm = landmarkSprite(ctx, HORIZON)
    for (const [x, w, h] of lm ? [[0, 18, 16], [20, 16, 13]] : [[0, 18, 16], [20, 16, 13], [58, 22, 17]]) {
      const top = HORIZON - h
      add(x, top + 3, w, h - 3, night ? '#6b6255' : '#e8dcc8')
      add(x - 1, top, w + 2, 3, night ? '#2f2f36' : '#5b5a63')
      for (let wy = top + 5; wy < HORIZON - 3; wy += 5) for (let wx = x + 2; wx < x + w - 3; wx += 5) add(wx, wy, 3, 2, night ? (r() < 0.6 ? LIT : '#4d4a44') : '#cfe0ea')
    }
    // 전봇대·전선
    const pole = night ? '#3b3b44' : '#6b6b72'
    add(44, 8, 2, 38, pole)
    add(41, 11, 8, 1, pole)
    line(ctx, 0, 14, 41, 11, night ? '#55556a' : '#4a4a52')
    line(ctx, 49, 11, 79, 15, night ? '#55556a' : '#4a4a52')
    // 자판기
    add(48, 30, 7, 15, night ? '#c9d4e6' : '#e94b3c')
    add(49, 31, 5, 6, night ? '#fffbe0' : '#f4f1ea')
    for (let x = 49; x < 54; x += 2) add(x, 32, 1, 2, ['#5fa36b', '#3c7fc4', '#f2b33c'][(x - 49) / 2])
    add(49, 40, 5, 2, '#2f2f36')
    add(0, HORIZON, W, H - HORIZON, night ? '#3f3f49' : '#9a948a')
    path(ctx, night ? '#55555f' : '#b4aea4', night ? '#f2e6c9' : '#ffffff')
    add(0, 53, W, 1, night ? '#f2e6c9' : '#ffffff')
  },

  // 먼 나라: 빌딩과 비행기
  abroad(ctx) {
    const { add, night } = ctx
    const tones = night ? ['#3b3f5c', '#454a6b', '#32364f'] : ['#b8a48d', '#c9b8a3', '#a8957e']
    skyline(ctx, 0, ctx.landmark ? 50 : W, 10, 24, HORIZON, tones)
    if (ctx.landmark) skyline(ctx, 50, W, 4, 9, HORIZON, tones)
    const lm = ctx.landmark !== 'palm' && landmarkSprite(ctx, HORIZON)
    add(18, 9, 14, 2, '#ffffff')
    add(22, 6, 3, 8, '#ffffff')
    add(29, 7, 2, 2, '#ffffff')
    add(0, HORIZON, W, H - HORIZON, night ? '#4a4a55' : '#9a948a')
    path(ctx, night ? '#6b6a72' : '#d6cdbf', night ? '#5a5962' : '#bdb4a3')
    if (!lm) landmarkSprite({ ...ctx, landmark: 'palm' }, 45)
  },
}

export const SCENE_THEMES = Object.keys(THEMES)

// ---- 장면 속 펫 자리 -------------------------------------------------------------------
// 펫은 언제나 길(y 45~54) 위, 오른쪽 아래 길 도장(x 62~78)과 겹치지 않는 자리에 선다.
// AI는 아래 목록에서 고르기만 하고, 목록 밖의 값이 오면 버리고 시드 고정 규칙으로 놓는다.
export const PET_POSES = ['stand', 'walk', 'sit']
export const PET_DIRECTIONS = ['left', 'right']
export const CAPTION_MAX = 40

// 자리 설명: AI에게 보여 줄 말(그림의 무엇 옆인지). 테마마다 오른쪽 자리의 설명이 다르다.
const RIGHT_NOTE = {
  park: '나무 쪽 길', city: '건물 쪽 길', seoul: '남산타워가 보이는 길', jamsil: '롯데타워가 보이는 길',
  busan: '다리가 보이는 바닷길', hanok: '한옥 담장 옆', country: '시골집 쪽 길', sea: '바다 쪽 모래밭',
  jeju: '돌담 옆', osaka: '성이 보이는 길', kyoto: '탑이 보이는 길', tokyo: '탑이 보이는 길',
  japan: '마을 쪽 길', abroad: '대표 건물이 보이는 길',
}
/** 테마 → 펫이 설 수 있는 자리 [{ id, x, note }] (x는 몸 가운데, 발끝은 SCENE_FOOT) */
export const SCENE_SLOTS = Object.fromEntries(
  Object.keys(THEMES).map((t) => [
    t,
    [
      { id: 'path_left', x: 16, note: '길 왼쪽' },
      { id: 'path_center', x: 32, note: '길 가운데' },
      { id: 'path_right', x: 46, note: RIGHT_NOTE[t] ?? '길 오른쪽' },
    ],
  ]),
)

const slotsOf = (theme) => SCENE_SLOTS[theme] ?? SCENE_SLOTS.park

/** AI가 준 값이 목록 안인지 확인한다. 하나라도 어긋나면 null(→ 규칙으로 놓기) */
export function checkPlacement(theme, value) {
  if (!value || typeof value !== 'object') return null
  const slot = slotsOf(theme).find((s) => s.id === value.slot)
  if (!slot || !PET_DIRECTIONS.includes(value.direction) || !PET_POSES.includes(value.pose)) return null
  let caption = null
  if (value.caption != null) {
    if (typeof value.caption !== 'string') return null
    caption = value.caption.replace(/\s+/g, ' ').trim()
    if (caption.length > CAPTION_MAX) return null
    if (!caption) caption = null
  }
  return { slot: slot.id, x: slot.x, direction: value.direction, pose: value.pose, caption }
}

/**
 * 장면 속 펫 자리 → { slot, x, direction, pose, caption, from: 'ai' | 'rule' }
 * ai(선택): 서버 도우미가 고른 값. 없거나 목록 밖이면 같은 날·같은 그림에 늘 같은 자리가 나오는 규칙으로 놓는다.
 */
export function petPlacement(scene, seed = '', ai = null) {
  const theme = THEMES[scene?.theme] ? scene.theme : 'park'
  const ok = checkPlacement(theme, ai)
  // 동네 산책길(장소 종류를 모름)에서 AI 글귀가 '공원' · '카페' 같은 종류를 말하면 글귀만 버린다
  if (ok) return { ...ok, caption: scene?.place === 'park' && mentionsKind(ok.caption) ? null : ok.caption, from: 'ai' }
  const r = rng(`${seed}|${theme}|pet`)
  const slots = slotsOf(theme)
  const slot = slots[Math.floor(r() * slots.length) % slots.length]
  // 대표 건물이 오른쪽에 있으니 가운데·왼쪽에 서면 오른쪽을 본다
  const direction = slot.x >= 40 ? 'left' : 'right'
  const pose = scene?.night ? 'sit' : r() < 0.5 ? 'walk' : 'stand'
  return { slot: slot.id, x: slot.x, direction, pose, caption: null, from: 'rule' }
}

/** 장면 → 그릴 사각형 목록 [{ x, y, w, h, fill }] (80×56칸 안) */
export function drawScene(scene, seed = '') {
  const theme = THEMES[scene?.theme] ? scene.theme : 'park'
  const season = SKY[scene?.season] ? scene.season : 'summer'
  const night = Boolean(scene?.night)
  const out = []
  const ctx = {
    r: rng(seed || theme + season),
    season,
    night,
    landmark: SPRITES[scene?.landmark] ? scene.landmark : null,
    color: /^#[0-9a-f]{6}$/i.test(scene?.color ?? '') ? scene.color : null,
    add(x, y, w, h, fill) {
      const x0 = Math.max(0, x)
      const y0 = Math.max(0, y)
      const x1 = Math.min(W, x + w)
      const y1 = Math.min(H, y + h)
      if (x1 > x0 && y1 > y0) out.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, fill })
    },
  }
  sky(ctx, theme)
  THEMES[theme](ctx)
  weather(ctx)
  return out
}
