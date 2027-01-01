// '걸은 길' 카드의 분위기 그림: 길 주변을 위에서 본 도트 땅(잔디 · 물 · 모래 · 도로 · 돌바닥)으로 깔고,
// 그곳의 그림 종류(바다 · 산 · 한옥 · 일본 마을 · 도시 · 외국 · 공통)에 맞는 소품을 시드 고정으로 흩뿌린다.
// 실제 지도가 아니다: 길과 머문 곳의 모양만 진짜고, 땅과 소품은 분위기용이다(지도 타일을 받지 않는다).
// 길이 지나는 칸과 그 옆 한 칸, 머문 곳 칸에는 물 · 건물 · 소품을 놓지 않는다.

export const ART_KINDS = ['sea', 'mountain', 'hanok', 'japan', 'city', 'abroad', 'common']
export const TILE = 12

const C = {
  grass: ['#9cc26b', '#a3c873'],
  grassDark: ['#86b05a', '#8db561'],
  fleck: '#86ad5c',
  flower: ['#f3d36b', '#f29ca3', '#ffffff'],
  water: '#6fb3d9',
  wave: '#9fd0ea',
  sand: ['#f1dfb0', '#ecd7a2'],
  road: '#9a958c',
  roadLine: '#e9e4d8',
  stone: ['#d9d0c2', '#d1c8b9'],
  gravel: ['#e4ddcf', '#ddd5c6'],
  path: '#d9b98a',
  pathEdge: '#c49a68',
  clump: ['#7aa652', '#80ab57'],
  walk: ['#e6e0d4', '#ebe5da'],
  zebra: '#f4f1ea',
  foam: '#e9f5fb',
  pave: ['#d8cdb8', '#d2c6af'],
}

// 그림 종류별 길 재질(fill · 아래 테두리). 도시는 도로 색 하나로 통일한다.
const PATH_STYLE = {
  city: { fill: C.road, edge: null },
  abroad: { fill: C.road, edge: null },
  japan: { fill: C.stone[1], edge: '#b8ac99' },
  hanok: { fill: C.gravel[1], edge: '#c4b9a6' },
  common: { fill: C.path, edge: C.pathEdge },
}

// ---- 길을 카드에 맞추기 ------------------------------------------------------------------

/**
 * 하루 경로(위도·경도) → 카드 좌표. 길이 카드를 채우도록 확대하되 가장자리 여백(pad)은 남긴다.
 * GPS가 튄 몇 점 때문에 걸은 길이 작게 그려지지 않게, 점이 많으면 양 끝 2%를 빼고 맞춘다(튄 점은 카드 가장자리 안에 붙인다).
 * → { xy(p) → { x, y }, pts: [{ t, x, y }], perM: 실제 1m가 카드에서 몇 px인지 }
 */
export function fitRoute(track, { width = 600, height = 384, pad = 30, bottom = 18 } = {}) {
  const lats = track.map((p) => p.lat).sort((a, b) => a - b)
  const lons = track.map((p) => p.lon).sort((a, b) => a - b)
  const cut = track.length >= 50 ? Math.floor(track.length * 0.02) : 0
  const minLat = lats[cut]
  const maxLat = lats[lats.length - 1 - cut]
  const minLon = lons[cut]
  const maxLon = lons[lons.length - 1 - cut]
  const k = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180) // 경도 1도가 위도 1도보다 짧은 만큼 맞춘다
  const spanX = Math.max((maxLon - minLon) * k, 1e-5)
  const spanY = Math.max(maxLat - minLat, 1e-5)
  const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2 - bottom) / spanY)
  const offX = (width - spanX * scale) / 2
  const offY = (height - bottom - spanY * scale) / 2 + bottom
  const edge = 6
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
  const xy = (p) => ({
    x: clamp(offX + (p.lon - minLon) * k * scale, edge, width - edge),
    y: clamp(height - (offY + (p.lat - minLat) * scale), edge, height - edge),
  })
  return { xy, pts: track.map((p) => ({ t: p.t, ...xy(p) })), perM: scale / 111320 }
}

function rng(str) {
  let h = 2166136261
  for (const ch of String(str)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return () => {
    h += 0x6d2b79f5
    let t = h
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---- 도시 그림: 도로 격자와 길 맞추기 ---------------------------------------------------

/** 도로를 까는 그림 종류(걸은 길을 이 도로 위로 옮겨 그린다) */
export const ROAD_KINDS = ['city', 'abroad']

/**
 * 도시 그림의 도로 격자(같은 날 · 같은 종류는 같은 격자). 도로가 없는 종류면 null.
 * → { step, ox, oy, cols, rows, xs: [세로 도로 가운데 x(px)], ys: [가로 도로 가운데 y(px)] }
 */
export function roadGridOf(seed, kind, { width = 600, height = 384, T = TILE } = {}) {
  if (!ROAD_KINDS.includes(kind)) return null
  const cols = Math.ceil(width / T)
  const rows = Math.ceil(height / T)
  const r = rng(`${seed}|${kind}|roads`)
  const step = 7 + Math.floor(r() * 3)
  const ox = Math.floor(r() * step)
  const oy = Math.floor(r() * step)
  const xs = []
  const ys = []
  for (let c = ox; c < cols; c += step) xs.push(c * T + T / 2)
  for (let rr = oy; rr < rows; rr += step) ys.push(rr * T + T / 2)
  return { step, ox, oy, cols, rows, xs, ys }
}

const nearestOf = (list, v) => list.reduce((b, x) => (Math.abs(x - v) < Math.abs(b - v) ? x : b), list[0])

/** 한 점 → 가장 가까운 도로 위 점(세로 도로면 x만, 가로 도로면 y만 옮긴다) */
export function snapPoint(p, grid) {
  const x0 = nearestOf(grid.xs, p.x)
  const y0 = nearestOf(grid.ys, p.y)
  return Math.abs(p.x - x0) <= Math.abs(p.y - y0) ? { ...p, x: x0 } : { ...p, y: y0 }
}

/**
 * 멀리 갔다가 돌아선 점의 번호들: 출발점과의 거리가 한 블록 넘게 바뀐 끝점(가장 먼 곳 · 다시 돌아온 곳).
 * 한 블록이 안 되는 흔들림(GPS)은 세지 않는다. 짧은 산책은 가장 먼 거리의 절반을 기준으로 하되,
 * 지도가 크게 확대되면 흔들림도 커 보이므로 실제 거리(least, px)보다 짧게는 잡지 않는다.
 */
function turnsOf(pts, grid, least) {
  const far = pts.map((p) => Math.hypot(p.x - pts[0].x, p.y - pts[0].y))
  const enough = Math.max(least, Math.min(grid.step * TILE, far.reduce((a, b) => Math.max(a, b), 0) / 2))
  const turns = new Set()
  let way = 1 // 1: 멀어지는 중, -1: 돌아오는 중
  let edge = 0
  far.forEach((d, i) => {
    if ((d - far[edge]) * way >= 0) edge = i
    else if ((far[edge] - d) * way >= enough) {
      turns.add(edge)
      way = -way
      edge = i
    }
  })
  return turns
}

/**
 * 걸은 길(px)을 도로 격자 위로 옮긴다: 점마다 가까운 도로로 붙이고, 도로가 다르면 교차로에서 꺾어 잇는다.
 * 꺾는 점의 시각은 앞뒤 점 사이를 거리만큼 나눠 붙인다. 원래 점 i가 새 길의 몇 번째 점인지 index에 담는다
 * (같은 자리로 모인 점 · 지운 가지의 점은 남은 점 하나를 같이 가리킨다).
 * 같은 길로 되돌아온 날은 길 전체가 '가지'처럼 보이므로, 멀리 갔다가 돌아선 점(turnsOf)은 지우지 않는다.
 * least: 이보다 짧게 갔다 온 것은 흔들림으로 본다(px)
 * → { pts: [{ t, x, y }], index: [새 길의 번호] }
 */
export function snapToRoads(pts, grid, least = 0) {
  if (!grid || !pts.length) return { pts, index: pts.map((_, i) => i) }
  const onV = (q) => grid.xs.includes(q.x)
  const onH = (q) => grid.ys.includes(q.y)
  const corners = (a, b) => {
    if (a.x === b.x && onV(a) && onV(b)) return []
    if (a.y === b.y && onH(a) && onH(b)) return []
    if (onV(a) && onH(b)) return [{ x: a.x, y: b.y }]
    if (onH(a) && onV(b)) return [{ x: b.x, y: a.y }]
    if (onV(a)) {
      const y = nearestOf(grid.ys, (a.y + b.y) / 2)
      return [{ x: a.x, y }, { x: b.x, y }]
    }
    const x = nearestOf(grid.xs, (a.x + b.x) / 2)
    return [{ x, y: a.y }, { x, y: b.y }]
  }
  // 점을 하나씩 잇는다. 같은 자리는 한 점으로 합치고, 한 줄에서 갔다가 되돌아오는 짧은 가지
  // (교차로 근처 점이 옆 도로로 붙어서 생김)는 지운다. own: 그 점에 붙은 원래 점 번호들, turn: 돌아선 점
  const turns = turnsOf(pts, grid, least)
  const nodes = []
  const merge = (to, from) => {
    to.own.push(...from.own)
    to.turn ||= from.turn
  }
  const add = (v) => {
    const last = nodes.at(-1)
    if (last && last.x === v.x && last.y === v.y) {
      merge(last, v)
      return
    }
    nodes.push(v)
    while (nodes.length >= 3) {
      const [a, b, c] = nodes.slice(-3)
      const spike =
        (a.y === b.y && b.y === c.y && (b.x - a.x) * (c.x - b.x) < 0) || (a.x === b.x && b.x === c.x && (b.y - a.y) * (c.y - b.y) < 0)
      if (!spike || b.turn) break
      nodes.splice(-2, 1)
      merge(a, b)
      if (a.x === c.x && a.y === c.y) {
        merge(a, c)
        nodes.pop()
      }
    }
  }
  let prev = null
  pts.forEach((p, i) => {
    const s = snapPoint(p, grid)
    if (prev) {
      const mids = corners(prev, s).filter((m) => !(m.x === prev.x && m.y === prev.y) && !(m.x === s.x && m.y === s.y))
      const legs = [prev, ...mids, s]
      let total = 0
      for (let j = 1; j < legs.length; j += 1) total += Math.abs(legs[j].x - legs[j - 1].x) + Math.abs(legs[j].y - legs[j - 1].y)
      let run = 0
      for (let j = 1; j < legs.length - 1; j += 1) {
        run += Math.abs(legs[j].x - legs[j - 1].x) + Math.abs(legs[j].y - legs[j - 1].y)
        const f = total > 0 ? run / total : 0
        add({ t: prev.t + (s.t - prev.t) * f, x: legs[j].x, y: legs[j].y, own: [], turn: false })
      }
    }
    add({ t: s.t, x: s.x, y: s.y, own: [i], turn: turns.has(i) })
    prev = s
  })
  const index = new Array(pts.length).fill(0)
  nodes.forEach((n, j) => {
    for (const i of n.own) index[i] = j
  })
  return { pts: nodes.map(({ t, x, y }) => ({ t, x, y })), index }
}

/** 일기 한 장의 장소 → 그림 종류. 표에 없는 곳(또는 표의 도시에서 150km 넘게)은 공통 그림 */
export function artKindOf(day) {
  const p = day?.place
  // 표의 도시에서 150km 안이거나, AI 도우미가 그 칸의 분위기(kind)를 골라 준 곳이면 그 분위기로 꾸민다
  if (!p || !(p.km <= 150 || p.fromAi)) return 'common'
  return ART_KINDS.includes(p.kind) ? p.kind : 'common'
}

/** 길 좌표(px) → 길이 지나는 칸 Set('c,r') */
export function routeCells(pts, cols, rows, T = TILE) {
  const out = new Set()
  const mark = (x, y) => {
    const c = Math.floor(x / T)
    const r = Math.floor(y / T)
    if (c >= 0 && r >= 0 && c < cols && r < rows) out.add(`${c},${r}`)
  }
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i]
    const b = pts[i + 1]
    mark(a.x, a.y)
    if (!b) continue
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (T / 3))
    for (let k = 1; k < n; k += 1) mark(a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n)
  }
  return out
}

/**
 * 분위기 그림 → { ground: [rect], path: [rect], props: [rect], cols, rows }
 * pts: 화면 좌표로 바꾼 길 [{ x, y }], stops: 머문 곳 [{ x, y }], kind: 그림 종류, seed: 같은 날 같은 그림
 * rect: { x, y, w, h, fill } (px)
 */
export function buildRouteArt({ pts = [], stops = [], kind = 'common', seed = '', width = 600, height = 384, T = TILE }) {
  const cols = Math.ceil(width / T)
  const rows = Math.ceil(height / T)
  const k = ART_KINDS.includes(kind) ? kind : 'common'
  const r = rng(`${seed}|${k}|art`)
  const pick = (list) => list[Math.floor(r() * list.length) % list.length]

  // 길 칸, 길 옆 한 칸(비워 둘 곳), 머문 곳 칸
  const route = routeCells(pts, cols, rows, T)
  const keep = new Set()
  const near = (set, c, rr, d = 1) => {
    for (let dy = -d; dy <= d; dy += 1) for (let dx = -d; dx <= d; dx += 1) set.add(`${c + dx},${rr + dy}`)
  }
  for (const key of route) {
    const [c, rr] = key.split(',').map(Number)
    near(keep, c, rr, 1)
  }
  for (const s of stops) near(keep, Math.floor(s.x / T), Math.floor(s.y / T), 1)
  const free = (c, rr) => c >= 0 && rr >= 0 && c < cols && rr < rows && !keep.has(`${c},${rr}`)

  // 길 재질: 한 그림 안의 길(걸은 길 · 산책로 · 돌길 · 도로)은 모두 같은 재질로 칠한다
  const style = PATH_STYLE[k] ?? PATH_STYLE.common

  // 1) 바닥
  const base = k === 'mountain' ? C.grassDark : k === 'japan' ? C.gravel : k === 'abroad' || k === 'city' ? C.stone : C.grass
  const grid = Array.from({ length: rows }, () => Array.from({ length: cols }, () => pick(base)))
  const set = (c, rr, fill) => {
    if (c >= 0 && rr >= 0 && c < cols && rr < rows) grid[rr][c] = fill
  }

  // 길이 덜 지나는 쪽(가장 넓게 빈 가장자리)
  let minC = cols, maxC = 0, minR = rows, maxR = 0
  for (const key of route) {
    const [c, rr] = key.split(',').map(Number)
    minC = Math.min(minC, c); maxC = Math.max(maxC, c); minR = Math.min(minR, rr); maxR = Math.max(maxR, rr)
  }
  if (!route.size) [minC, maxC, minR, maxR] = [cols / 2, cols / 2, rows / 2, rows / 2]
  const margins = { left: minC, right: cols - 1 - maxC, top: minR, bottom: rows - 1 - maxR }
  const side = Object.entries(margins).sort((a, b) => b[1] - a[1])[0][0]

  // 2) 종류별 땅
  const details = [] // 바닥 위 작은 무늬(횡단보도 · 물거품 · 포장 줄눈). 길 칸 위에는 놓지 않는다
  let roadStep = 0
  let roadOx = 0
  let roadOy = 0
  if (k === 'sea') {
    // 넓게 빈 가장자리에 바다, 그 앞에 모래
    const depth = Math.max(2, margins[side] - 1)
    for (let i = 0; i < (side === 'left' || side === 'right' ? rows : cols); i += 1) {
      const wobble = Math.floor(r() * 2)
      for (let d = 0; d < depth + 2; d += 1) {
        const [c, rr] = side === 'left' ? [d, i] : side === 'right' ? [cols - 1 - d, i] : side === 'top' ? [i, d] : [i, rows - 1 - d]
        if (!free(c, rr)) break
        const fill = d < depth - wobble ? C.water : pick(C.sand)
        set(c, rr, fill)
      }
    }
  } else if (k === 'city' || k === 'abroad') {
    // 도로 격자(걸은 길도 snapToRoads로 이 도로 위에 그린다) + 도로 옆 보도
    const g = roadGridOf(seed, k, { width, height, T })
    roadStep = g.step
    roadOx = g.ox
    roadOy = g.oy
    const isRoad = (c, rr) => (c - roadOx) % roadStep === 0 || (rr - roadOy) % roadStep === 0
    for (let rr = 0; rr < rows; rr += 1) for (let c = 0; c < cols; c += 1) {
      if (isRoad(c, rr)) set(c, rr, C.road)
      else if (isRoad(c - 1, rr) || isRoad(c + 1, rr) || isRoad(c, rr - 1) || isRoad(c, rr + 1)) set(c, rr, pick(C.walk))
    }
    // 블록 몇 개는 작은 공원(잔디)
    for (let n = 0; n < 2; n += 1) {
      const bx = roadOx + 1 + roadStep * Math.floor(r() * Math.ceil(cols / roadStep))
      const by = roadOy + 1 + roadStep * Math.floor(r() * Math.ceil(rows / roadStep))
      for (let rr = by + 1; rr < by + roadStep - 2; rr += 1) for (let c = bx + 1; c < bx + roadStep - 2; c += 1) set(c, rr, pick(C.grass))
    }
  } else if (k === 'japan' || k === 'hanok') {
    // 돌길 몇 줄 + 마당(포장)
    for (let n = 0; n < 2; n += 1) {
      const rr = 2 + Math.floor(r() * (rows - 4))
      for (let c = 0; c < cols; c += 1) set(c, rr, style.fill)
    }
    for (let n = 0; n < 2; n += 1) {
      const cx = 2 + Math.floor(r() * (cols - 8))
      const cy = 2 + Math.floor(r() * (rows - 6))
      for (let rr = cy; rr < cy + 4; rr += 1) for (let c = cx; c < cx + 6; c += 1) if (free(c, rr)) set(c, rr, pick(C.pave))
    }
  } else if (k === 'mountain') {
    // 산: 작은 연못 하나(빈 자리가 있을 때). 종류를 모르는 곳(공통)에는 연못을 그리지 않는다(공원으로 단정하지 않게)
    for (let tries = 0; tries < 30; tries += 1) {
      const cx = 3 + Math.floor(r() * (cols - 6))
      const cy = 3 + Math.floor(r() * (rows - 6))
      const rad = 2 + Math.floor(r() * 2)
      let ok = true
      for (let dy = -rad - 1; dy <= rad + 1 && ok; dy += 1) for (let dx = -rad - 1; dx <= rad + 1; dx += 1) if (!free(cx + dx, cy + dy)) ok = false
      if (!ok) continue
      for (let dy = -rad - 1; dy <= rad + 1; dy += 1) {
        for (let dx = -rad - 1; dx <= rad + 1; dx += 1) {
          const dist = Math.hypot(dx, dy)
          if (dist <= rad) set(cx + dx, cy + dy, C.water)
        }
      }
      break
    }
  }

  // 2-2) 공통 변주: 잔디 덩어리(잔디 바닥), 동네 길(공통), 개울(산)
  const grassy = (f) => C.grass.includes(f) || C.grassDark.includes(f)
  for (let n = 0; n < Math.round((cols * rows) / 40); n += 1) {
    const c = Math.floor(r() * (cols - 1))
    const rr = Math.floor(r() * (rows - 1))
    if (!grassy(grid[rr][c])) continue
    const w = 1 + Math.floor(r() * 2)
    for (let dy = 0; dy < 2; dy += 1) for (let dx = 0; dx < w; dx += 1) if (grassy(grid[rr + dy]?.[c + dx])) set(c + dx, rr + dy, pick(C.clump))
  }
  if (k === 'common') {
    // 가로 또는 세로로 지나는 동네 길 한 줄(넓게 빈 쪽, 걸은 길과 같은 재질)
    const horiz = side === 'top' || side === 'bottom'
    const at = side === 'top' ? Math.max(1, Math.floor(minR / 2)) : side === 'bottom' ? Math.min(rows - 2, maxR + Math.ceil((rows - maxR) / 2)) : side === 'left' ? Math.max(1, Math.floor(minC / 2)) : Math.min(cols - 2, maxC + Math.ceil((cols - maxC) / 2))
    for (let i = 0; i < (horiz ? cols : rows); i += 1) {
      const [c, rr] = horiz ? [i, at] : [at, i]
      if (grid[rr]?.[c] !== C.water) set(c, rr, style.fill)
    }
  } else if (k === 'mountain') {
    // 구불구불한 개울(빈 칸만)
    let c = Math.floor(r() * cols)
    for (let rr = 0; rr < rows; rr += 1) {
      if (free(c, rr)) set(c, rr, C.water)
      c = Math.max(0, Math.min(cols - 1, c + Math.floor(r() * 3) - 1))
    }
  }

  // 2-3) 무늬: 횡단보도(교차로 옆) · 물가 거품 · 포장 줄눈
  for (let rr = 0; rr < rows; rr += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (route.has(`${c},${rr}`)) continue
      const f = grid[rr][c]
      const x = c * T
      const y = rr * T
      if (f === C.road && roadStep) {
        const crossV = (c - roadOx) % roadStep === 0 && (rr - roadOy) % roadStep !== 0 && Math.abs(((rr - roadOy) % roadStep + roadStep) % roadStep) === 1
        const crossH = (rr - roadOy) % roadStep === 0 && (c - roadOx) % roadStep !== 0 && Math.abs(((c - roadOx) % roadStep + roadStep) % roadStep) === 1
        if (crossV) for (let i = 0; i < 3; i += 1) details.push({ x: x + 1 + i * 4, y: y + 2, w: 2, h: 8, fill: C.zebra })
        if (crossH) for (let i = 0; i < 3; i += 1) details.push({ x: x + 2, y: y + 1 + i * 4, w: 8, h: 2, fill: C.zebra })
      } else if (f === C.water) {
        const shore = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
          const g = grid[rr + dy]?.[c + dx]
          return g && g !== C.water
        })
        if (shore) details.push({ x: x + 1, y: y + 1, w: T - 2, h: 2, fill: C.foam })
      } else if (f === style.fill && style.edge && grid[rr + 1]?.[c] !== style.fill && !route.has(`${c},${rr + 1}`)) {
        details.push({ x, y: y + T - 2, w: T, h: 2, fill: style.edge })
      } else if (C.pave.includes(f) && (c + rr) % 2 === 0) {
        details.push({ x: x + T - 1, y, w: 1, h: T, fill: 'rgba(58,46,38,0.12)' })
      }
    }
  }

  // 3) 바닥 칸 → 가로로 같은 색을 합친 사각형
  const ground = []
  for (let rr = 0; rr < rows; rr += 1) {
    let c = 0
    while (c < cols) {
      const fill = grid[rr][c]
      let w = 1
      while (c + w < cols && grid[rr][c + w] === fill) w += 1
      ground.push({ x: c * T, y: rr * T, w: w * T, h: T, fill })
      c += w
    }
  }
  // 잔디 무늬 · 물결(작은 점)
  for (let rr = 0; rr < rows; rr += 1) {
    for (let c = 0; c < cols; c += 1) {
      const f = grid[rr][c]
      const x = c * T
      const y = rr * T
      if (f === C.water) {
        if (r() < 0.25) ground.push({ x: x + 3, y: y + 5, w: 6, h: 2, fill: C.wave })
      } else if ((C.grass.includes(f) || C.grassDark.includes(f)) && r() < 0.22) {
        ground.push({ x: x + 2 + Math.floor(r() * 7), y: y + 2 + Math.floor(r() * 7), w: 2, h: 2, fill: C.fleck })
      } else if (f === C.road && r() < 0.5) {
        ground.push({ x: x + 5, y: y + 5, w: 2, h: 2, fill: C.roadLine })
      }
    }
  }
  for (const d of details) ground.push(d)

  // 4) 걸은 길: 그림의 길 재질 칸(도시는 도로 그대로, 그 밖은 흙길 · 돌길)
  const path = []
  for (const key of route) {
    const [c, rr] = key.split(',').map(Number)
    path.push({ x: c * T, y: rr * T, w: T, h: T, fill: style.fill })
  }
  if (style.edge) {
    for (const key of route) {
      const [c, rr] = key.split(',').map(Number)
      if (!route.has(`${c},${rr + 1}`) && grid[rr + 1]?.[c] !== style.fill) path.push({ x: c * T, y: rr * T + T - 2, w: T, h: 2, fill: style.edge })
    }
  }

  // 5) 소품: 빈 칸에만, 소품끼리도 겹치지 않게
  const props = []
  const used = new Set()
  const fits = (c, rr, w, h) => {
    for (let dy = 0; dy < h; dy += 1) {
      for (let dx = 0; dx < w; dx += 1) {
        const key = `${c + dx},${rr + dy}`
        if (!free(c + dx, rr + dy) || used.has(key)) return false
        const g = grid[rr + dy][c + dx]
        if (g === C.water || g === C.road || g === style.fill) return false // 물 · 도로 · 길 위에는 놓지 않는다
      }
    }
    return true
  }
  const place = (w, h, draw, count, onWater = false) => {
    for (let n = 0, tries = 0; n < count && tries < count * 25; tries += 1) {
      const c = Math.floor(r() * (cols - w + 1))
      const rr = Math.floor(r() * (rows - h + 1))
      const ok = onWater
        ? [...Array(w * h)].every((_, i) => {
            const cc = c + (i % w)
            const r2 = rr + Math.floor(i / w)
            return free(cc, r2) && grid[r2][cc] === C.water && !used.has(`${cc},${r2}`)
          })
        : fits(c, rr, w, h)
      if (!ok) continue
      for (let dy = -1; dy <= h; dy += 1) for (let dx = -1; dx <= w; dx += 1) used.add(`${c + dx},${rr + dy}`)
      draw(props, c * T, rr * T, r)
      n += 1
    }
  }
  const area = cols * rows
  const many = (f) => Math.round((area / 1600) * f)
  // 가로등(밤에 불이 켜진다): 놓인 자리를 lights에 모은다
  const lights = []
  const lamp = (o, x, y) => {
    lampPost(o, x, y)
    lights.push({ x: x + 6, y: y + 6 })
  }
  if (k === 'sea') {
    place(2, 2, parasol, many(6))
    place(1, 1, shell, many(8))
    place(2, 1, boat, many(4), true)
    place(2, 2, palmTop, many(4))
    place(2, 2, roundTree, many(3))
    place(1, 1, lamp, many(3))
  } else if (k === 'mountain') {
    place(2, 2, pine, many(26))
    place(2, 1, rockPile, many(6))
    place(1, 1, rock, many(10))
    place(3, 2, cabin, 1)
  } else if (k === 'hanok') {
    place(8, 3, roofRow(hanokRoof, 2), many(1))
    place(4, 3, hanokRoof, many(5))
    place(2, 2, pine, many(8))
    place(1, 1, jar, many(8))
    place(1, 1, lamp, many(3))
  } else if (k === 'japan') {
    place(8, 3, roofRow(japanRoof, 2), many(1))
    place(4, 3, japanRoof, many(4))
    place(3, 2, torii, 1)
    place(1, 1, lantern, many(8))
    place(2, 2, roundTree, many(6))
  } else if (k === 'city') {
    place(6, 3, roofRow(building, 2, 3), many(3))
    place(3, 3, building, many(14))
    place(2, 2, roundTree, many(10))
    place(1, 1, bench, many(5))
    place(1, 1, lamp, many(6))
  } else if (k === 'abroad') {
    place(6, 3, roofRow(building, 2, 3), many(2))
    place(3, 3, building, many(12))
    place(2, 2, palmTop, many(7))
    place(3, 3, fountain, 1)
    place(1, 1, lamp, many(5))
  } else {
    // 공통(장소 종류를 모름): 공원 소품(연못 · 연잎 · 꽃밭) 없이 어느 동네에나 있는 것만
    place(3, 3, building, many(5))
    place(2, 2, roundTree, many(14))
    place(1, 1, flowers, many(5))
    place(1, 1, bench, many(3))
    place(1, 1, lamp, many(6))
  }
  return { ground, path, props, lights, cols, rows }
}

// ---- 위에서 본 소품(px). (x, y)는 소품이 차지하는 칸의 왼쪽 위 ----------------------
const R = (out, x, y, w, h, fill) => out.push({ x, y, w, h, fill })

function roundTree(o, x, y, r) {
  const g = r() < 0.5 ? '#5f8f44' : '#6f9f4e'
  R(o, x + 6, y + 18, 16, 4, 'rgba(58,46,38,0.18)') // 그림자
  R(o, x + 6, y + 2, 12, 18, g)
  R(o, x + 2, y + 6, 20, 10, g)
  R(o, x + 4, y + 4, 16, 14, g)
  R(o, x + 7, y + 5, 5, 4, '#8fbe63')
}
function pine(o, x, y) {
  R(o, x + 6, y + 19, 14, 3, 'rgba(58,46,38,0.2)')
  R(o, x + 9, y + 1, 6, 20, '#3f6e3a')
  R(o, x + 3, y + 7, 18, 8, '#3f6e3a')
  R(o, x + 6, y + 4, 12, 14, '#4b7d40')
  R(o, x + 10, y + 9, 4, 4, '#5a8f4a')
}
function rock(o, x, y) {
  R(o, x + 2, y + 4, 9, 6, '#a39c92')
  R(o, x + 3, y + 3, 6, 2, '#bfb8ad')
  R(o, x + 3, y + 9, 8, 2, '#8a847b')
}
function flowers(o, x, y, r) {
  const f = ['#f3d36b', '#f29ca3', '#ffffff']
  for (let i = 0; i < 4; i += 1) R(o, x + 1 + Math.floor(r() * 9), y + 1 + Math.floor(r() * 9), 2, 2, f[i % 3])
}
function bench(o, x, y) {
  R(o, x + 1, y + 4, 10, 4, '#a47551')
  R(o, x + 1, y + 4, 10, 1, '#c49a68')
  R(o, x + 2, y + 8, 1, 2, '#6f4e37')
  R(o, x + 9, y + 8, 1, 2, '#6f4e37')
}
function parasol(o, x, y, r) {
  const c = r() < 0.5 ? '#d1473a' : '#3f8fc4'
  R(o, x + 4, y + 4, 16, 16, c)
  R(o, x + 2, y + 8, 20, 8, c)
  R(o, x + 8, y + 2, 8, 20, c)
  R(o, x + 4, y + 11, 16, 2, '#ffffff')
  R(o, x + 11, y + 4, 2, 16, '#ffffff')
  R(o, x + 11, y + 11, 2, 2, '#6f4e37')
}
function shell(o, x, y) {
  R(o, x + 3, y + 4, 5, 4, '#f6c9b5')
  R(o, x + 4, y + 3, 3, 1, '#f6c9b5')
}
function boat(o, x, y) {
  R(o, x + 2, y + 3, 20, 6, '#8a6a45')
  R(o, x + 4, y + 2, 16, 1, '#8a6a45')
  R(o, x + 5, y + 4, 14, 3, '#a47551')
  R(o, x + 11, y + 1, 2, 6, '#ffffff')
}
function cabin(o, x, y) {
  R(o, x + 2, y + 2, 32, 20, '#8a5a3c')
  R(o, x + 2, y + 11, 32, 2, '#6f4e37')
  R(o, x + 4, y + 22, 30, 2, 'rgba(58,46,38,0.2)')
}
// 한옥 지붕(위에서): 검회색 기와 줄 + 밝은 용마루, 네 귀가 살짝 들린 모양
function hanokRoof(o, x, y) {
  R(o, x + 4, y + 2, 40, 32, '#4b4a52')
  R(o, x + 2, y + 4, 44, 28, '#4b4a52')
  for (let i = 0; i < 6; i += 1) R(o, x + 4, y + 6 + i * 5, 40, 1, '#5d5c66')
  R(o, x + 6, y + 17, 36, 3, '#e9e4d8')
  R(o, x + 4, y + 34, 42, 2, 'rgba(58,46,38,0.2)')
}
function jar(o, x, y) {
  R(o, x + 3, y + 3, 6, 6, '#6b3f2a')
  R(o, x + 4, y + 4, 2, 2, '#8a5a3c')
}
function japanRoof(o, x, y) {
  R(o, x + 2, y + 2, 44, 30, '#5a6470')
  for (let i = 0; i < 5; i += 1) R(o, x + 2, y + 5 + i * 6, 44, 1, '#6b7682')
  R(o, x + 6, y + 15, 36, 2, '#3b3f46')
  R(o, x + 4, y + 32, 42, 2, 'rgba(58,46,38,0.2)')
}
function torii(o, x, y) {
  R(o, x + 2, y + 6, 32, 4, '#c0533f')
  R(o, x + 4, y + 12, 28, 2, '#c0533f')
  R(o, x + 7, y + 4, 4, 14, '#a8432f')
  R(o, x + 25, y + 4, 4, 14, '#a8432f')
}
function lantern(o, x, y) {
  R(o, x + 3, y + 3, 6, 6, '#a39c92')
  R(o, x + 5, y + 5, 2, 2, '#ffe9a8')
}
function building(o, x, y, r) {
  const roofs = ['#b8b2a8', '#a9b9c7', '#c96f4a', '#d6cdbf', '#9fb0bd']
  const c = roofs[Math.floor(r() * roofs.length) % roofs.length]
  R(o, x + 4, y + 4, 32, 32, 'rgba(58,46,38,0.22)')
  R(o, x + 1, y + 1, 32, 32, c)
  R(o, x + 1, y + 1, 32, 2, 'rgba(255,255,255,0.35)')
  R(o, x + 6, y + 7, 6, 5, '#8a847b')
  R(o, x + 20, y + 20, 8, 6, '#8a847b')
}
function palmTop(o, x, y) {
  R(o, x + 6, y + 18, 14, 3, 'rgba(58,46,38,0.18)')
  R(o, x + 10, y + 2, 4, 20, '#4f8a3c')
  R(o, x + 2, y + 10, 20, 4, '#4f8a3c')
  R(o, x + 5, y + 5, 4, 4, '#4f8a3c')
  R(o, x + 15, y + 15, 4, 4, '#4f8a3c')
  R(o, x + 15, y + 5, 4, 4, '#4f8a3c')
  R(o, x + 5, y + 15, 4, 4, '#4f8a3c')
  R(o, x + 10, y + 10, 4, 4, '#8a6a45')
}
function fountain(o, x, y) {
  R(o, x + 4, y + 4, 28, 28, '#bfb8ad')
  R(o, x + 7, y + 7, 22, 22, '#6fb3d9')
  R(o, x + 15, y + 15, 6, 6, '#e9f3f8')
}
// 가로등(위에서): 작은 기둥 그림자 + 등 머리. 밤 불빛은 RouteWalk가 lights 자리에 따로 그린다
function lampPost(o, x, y) {
  R(o, x + 6, y + 8, 4, 2, 'rgba(58,46,38,0.2)')
  R(o, x + 5, y + 5, 2, 4, '#3a2e26')
  R(o, x + 4, y + 3, 4, 3, '#5d5c66')
  R(o, x + 5, y + 4, 2, 1, '#ffe9a8')
}
function rockPile(o, x, y) {
  R(o, x + 2, y + 5, 10, 6, '#a39c92')
  R(o, x + 10, y + 3, 11, 7, '#9a938a')
  R(o, x + 3, y + 4, 6, 2, '#bfb8ad')
  R(o, x + 11, y + 2, 7, 2, '#bfb8ad')
  R(o, x + 2, y + 10, 19, 2, '#8a847b')
}
/** 지붕 여러 채를 나란히(마을 · 건물 무리). tiles: 한 채가 차지하는 가로 칸 수 */
function roofRow(draw, n, tiles = 4) {
  return (o, x, y, r) => {
    for (let i = 0; i < n; i += 1) draw(o, x + i * tiles * TILE, y, r)
  }
}

// ---- 시각에 따른 하늘(땅 밝기) ----------------------------------------------------------

/**
 * 한국(서울 근처) 해 뜨고 지는 대략의 시각(시, 한국 시각). 하지에 가장 늦게 지고(약 19.9시) 동지에 가장 일찍 진다(약 17.3시).
 * 달력 날짜만으로 계산한다(위치를 쓰지 않는다).
 */
export function sunTimes(ms) {
  const kst = new Date(ms + 9 * 3600000)
  const start = Date.UTC(kst.getUTCFullYear(), 0, 1)
  const doy = Math.floor((Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate()) - start) / 86400000)
  const wave = Math.cos(((doy - 172) / 365) * 2 * Math.PI) // 하지(6/21) 1, 동지 -1
  return { rise: 6.4 - 1.25 * wave, set: 18.6 + 1.3 * wave }
}

// 이어지는 빛: 시각(해 뜸 · 해 짐 기준)마다 색과 진하기를 두고 그 사이를 고르게 섞는다
function lightKeys({ rise, set }) {
  return [
    { h: 0, part: 'night', fill: [31, 42, 77], a: 0.48 },
    { h: rise - 1.2, part: 'night', fill: [31, 42, 77], a: 0.46 },
    { h: rise - 0.3, part: 'dawn', fill: [150, 120, 190], a: 0.3 },
    { h: rise + 0.6, part: 'morning', fill: [255, 205, 150], a: 0.2 },
    { h: 10.5, part: 'day', fill: [255, 255, 255], a: 0 },
    { h: 13.5, part: 'day', fill: [255, 255, 255], a: 0 },
    { h: Math.min(16, set - 2.2), part: 'afternoon', fill: [255, 226, 160], a: 0.1 },
    { h: set - 0.7, part: 'evening', fill: [240, 128, 60], a: 0.26 },
    { h: set + 0.2, part: 'evening', fill: [214, 92, 80], a: 0.32 },
    { h: set + 0.9, part: 'night', fill: [70, 60, 120], a: 0.4 },
    { h: set + 1.6, part: 'night', fill: [31, 42, 77], a: 0.46 },
    { h: 24, part: 'night', fill: [31, 42, 77], a: 0.48 },
  ]
}
const hex = (rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`

/**
 * 한국 시각(ms) → { part: dawn|morning|day|afternoon|evening(노을)|night, fill, opacity, glow } : 그림 위에 덮는 색.
 * 새벽 → 아침 → 낮 → 오후 → 노을 → 밤이 끊기지 않고 이어지고, 계절마다 해 지는 시각이 다르다(14시와 18시가 눈에 띄게 다르다).
 * glow(0~1): 가로등 · 달을 얼마나 밝게 그릴지.
 */
export function tintAt(ms) {
  if (!Number.isFinite(ms)) return { part: 'day', fill: '#ffffff', opacity: 0, glow: 0 }
  const kst = new Date(ms + 9 * 3600000)
  const h = kst.getUTCHours() + kst.getUTCMinutes() / 60
  const keys = lightKeys(sunTimes(ms))
  let i = 0
  while (i < keys.length - 2 && h >= keys[i + 1].h) i += 1
  const a = keys[i]
  const b = keys[i + 1]
  const f = b.h > a.h ? Math.min(1, Math.max(0, (h - a.h) / (b.h - a.h))) : 0
  const fill = a.fill.map((v, j) => v + (b.fill[j] - v) * f)
  const opacity = Math.round((a.a + (b.a - a.a) * f) * 1000) / 1000
  const part = f < 0.5 ? a.part : b.part
  const glow = part === 'night' ? 1 : part === 'evening' || part === 'dawn' ? 0.5 : 0
  return { part, fill: hex(fill), opacity, glow }
}
export const PART_LABEL = { dawn: '새벽', morning: '아침', day: '낮', afternoon: '오후', evening: '노을', night: '밤' }
