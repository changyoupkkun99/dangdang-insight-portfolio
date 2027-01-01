import { describe, expect, it } from 'vitest'
import { ART_KINDS, PART_LABEL, TILE, artKindOf, buildRouteArt, fitRoute, roadGridOf, routeCells, snapToRoads, sunTimes, tintAt } from '../../src/lib/routeArt.js'

// 화면 좌표(px)로 바꾼 가짜 길: 왼쪽 위에서 오른쪽 아래로 꺾이는 길. 실제 위치가 아니다.
const pts = [
  { x: 60, y: 80 }, { x: 200, y: 90 }, { x: 260, y: 200 }, { x: 420, y: 230 }, { x: 520, y: 300 },
]
const stops = [{ x: 200, y: 90 }, { x: 520, y: 300 }]
const W = 600
const H = 384
const at = (h, m = 0) => Date.parse(`2026-08-28T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+09:00`)

const cellsOf = (rects) => {
  const out = new Set()
  for (const b of rects) {
    for (let x = b.x; x < b.x + b.w; x += 1) for (let y = b.y; y < b.y + b.h; y += 1) out.add(`${Math.floor(x / TILE)},${Math.floor(y / TILE)}`)
  }
  return out
}

describe('routeCells', () => {
  it('길이 지나는 칸을 빠짐없이 잇는다', () => {
    const cells = routeCells(pts, 50, 32)
    expect(cells.has('5,6')).toBe(true) // 첫 점
    expect(cells.has('43,25')).toBe(true) // 끝 점
    // 이어진 칸: 이웃(8방향) 없이 떨어진 칸이 없다
    for (const key of cells) {
      const [c, r] = key.split(',').map(Number)
      let n = 0
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) if ((dx || dy) && cells.has(`${c + dx},${r + dy}`)) n += 1
      expect(n, key).toBeGreaterThan(0)
    }
  })
})

describe('buildRouteArt', () => {
  it('종류마다 그림이 칸 안에 있고, 물 · 소품은 길과 그 옆 한 칸, 머문 곳을 덮지 않는다', () => {
    const route = routeCells(pts, 50, 32)
    const keep = new Set()
    for (const key of route) {
      const [c, r] = key.split(',').map(Number)
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) keep.add(`${c + dx},${r + dy}`)
    }
    for (const s of stops) keep.add(`${Math.floor(s.x / TILE)},${Math.floor(s.y / TILE)}`)
    for (const kind of ART_KINDS) {
      const art = buildRouteArt({ pts, stops, kind, seed: '2026-08-28', width: W, height: H })
      for (const b of [...art.ground, ...art.path, ...art.props]) {
        expect(b.x >= 0 && b.y >= 0 && b.x + b.w <= W && b.y + b.h <= H, `${kind} ${JSON.stringify(b)}`).toBe(true)
      }
      expect(art.props.length, kind).toBeGreaterThan(0)
      // 소품은 길 근처 칸에 없다
      for (const key of cellsOf(art.props)) expect(keep.has(key), `${kind} 소품 ${key}`).toBe(false)
      // 물은 길 근처 칸에 없다
      for (const key of cellsOf(art.ground.filter((b) => b.fill === '#6fb3d9'))) expect(keep.has(key), `${kind} 물 ${key}`).toBe(false)
      // 길 칸은 모두 흙길로 칠한다
      expect(new Set(art.path.filter((b) => b.w === TILE && b.h === TILE).map((b) => `${b.x / TILE},${b.y / TILE}`))).toEqual(route)
    }
  })

  it('바다 그림에는 물이 있고, 같은 날은 같은 그림, 모르는 종류는 공통 그림', () => {
    const sea = buildRouteArt({ pts, stops, kind: 'sea', seed: 'a' })
    expect(sea.ground.some((b) => b.fill === '#6fb3d9')).toBe(true)
    expect(buildRouteArt({ pts, stops, kind: 'sea', seed: 'a' })).toEqual(sea)
    expect(buildRouteArt({ pts, stops, kind: 'moon', seed: 'a' })).toEqual(buildRouteArt({ pts, stops, kind: 'common', seed: 'a' }))
  })

  it('길이 없어도 그린다', () => {
    const art = buildRouteArt({ pts: [], stops: [], kind: 'city', seed: 'x' })
    expect(art.ground.length).toBeGreaterThan(0)
    expect(art.path).toEqual([])
  })
})

describe('artKindOf · tintAt', () => {
  it('표의 도시 150km 안이면 그 종류, 아니면 공통', () => {
    expect(artKindOf({ place: { kind: 'japan', km: 3 } })).toBe('japan')
    expect(artKindOf({ place: { kind: 'japan', km: 400 } })).toBe('common')
    expect(artKindOf({ place: null })).toBe('common')
    expect(artKindOf({})).toBe('common')
  })

  it('실제 시각에 맞춰 새벽 · 아침 · 낮 · 오후 · 노을 · 밤이 이어서 바뀐다', () => {
    expect([at(5, 50), at(7), at(12), at(15, 30), at(18, 30), at(21), at(2)].map((t) => tintAt(t).part)).toEqual([
      'dawn', 'morning', 'day', 'afternoon', 'evening', 'night', 'night',
    ])
    expect(tintAt(at(12)).opacity).toBe(0)
    expect(tintAt(at(21)).opacity).toBeGreaterThan(0.3)
    expect(tintAt(NaN).part).toBe('day')
    expect(Object.keys(PART_LABEL)).toEqual(['dawn', 'morning', 'day', 'afternoon', 'evening', 'night'])
    // 14시와 18시는 눈에 띄게 다르다(노을은 따뜻한 주황 쪽)
    const two = tintAt(at(14))
    const six = tintAt(at(18))
    expect(six.opacity - two.opacity).toBeGreaterThan(0.12)
    const [r, , b] = [1, 3, 5].map((i) => parseInt(six.fill.slice(i, i + 2), 16))
    expect(r).toBeGreaterThan(b)
    // 1분마다 끊기지 않고 이어진다
    let prev = tintAt(at(0))
    for (let m = 1; m < 24 * 60; m += 1) {
      const now = tintAt(at(Math.floor(m / 60), m % 60))
      expect(Math.abs(now.opacity - prev.opacity), `${m}분`).toBeLessThan(0.05)
      prev = now
    }
  })

  it('계절마다 해 지는 시각이 달라 같은 18시도 겨울엔 밤에 가깝다', () => {
    const summer = Date.parse('2026-06-21T18:00:00+09:00')
    const winter = Date.parse('2026-12-21T18:00:00+09:00')
    expect(sunTimes(summer).set).toBeGreaterThan(19.5)
    expect(sunTimes(winter).set).toBeLessThan(17.6)
    expect(tintAt(winter).opacity).toBeGreaterThan(tintAt(summer).opacity)
    expect(tintAt(winter).glow).toBeGreaterThan(0)
    expect(tintAt(Date.parse('2026-08-28T12:00:00+09:00')).glow).toBe(0)
  })
})

describe('새 그림(길 맞추기 · 땅 변주 · 가로등)', () => {
  it('길을 카드에 맞게 키우되 가장자리 여백을 남기고, 튄 점 몇 개 때문에 작아지지 않는다', () => {
    const t0 = Date.parse('2026-08-28T18:00:00+09:00')
    const walk = Array.from({ length: 100 }, (_, i) => ({ t: t0 + i * 60000, lat: 37.5665 + (i % 10) * 0.0004, lon: 126.978 + Math.floor(i / 10) * 0.0004 }))
    const jumpy = [...walk.slice(0, 50), { t: t0 + 50 * 60000, lat: 37.7, lon: 127.2 }, ...walk.slice(50)] // GPS가 한 번 튐
    for (const track of [walk, jumpy]) {
      const { pts } = fitRoute(track, { width: W, height: H })
      const xs = pts.map((p) => p.x)
      const ys = pts.map((p) => p.y)
      for (const p of pts) expect(p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= H).toBe(true)
      const core = pts.filter((p, i) => track[i].lat < 37.6)
      const spanX = Math.max(...core.map((p) => p.x)) - Math.min(...core.map((p) => p.x))
      const spanY = Math.max(...core.map((p) => p.y)) - Math.min(...core.map((p) => p.y))
      expect(Math.max(spanX / W, spanY / H)).toBeGreaterThan(0.75) // 카드를 채운다
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(5)
      expect(Math.max(...xs)).toBeLessThanOrEqual(W - 5)
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(5)
    }
  })

  it('종류마다 땅 무늬 · 가로등이 카드 안에 있고 길 칸과 머문 곳을 덮지 않는다(여러 날 시드)', () => {
    const route = routeCells(pts, 50, 32)
    const keep = new Set()
    for (const key of route) {
      const [c, r] = key.split(',').map(Number)
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) keep.add(`${c + dx},${r + dy}`)
    }
    for (const s of stops) keep.add(`${Math.floor(s.x / TILE)},${Math.floor(s.y / TILE)}`)
    const detailFills = new Set(['#f4f1ea', '#e9f5fb'])
    for (const kind of ART_KINDS) {
      for (const seed of ['2026-08-01', '2026-08-02', '2026-09-30', '2026-12-24']) {
        const art = buildRouteArt({ pts, stops, kind, seed, width: W, height: H })
        for (const b of [...art.ground, ...art.path, ...art.props]) expect(b.x >= 0 && b.y >= 0 && b.x + b.w <= W && b.y + b.h <= H, `${kind} ${seed}`).toBe(true)
        for (const key of cellsOf(art.props)) expect(keep.has(key), `${kind} ${seed} 소품 ${key}`).toBe(false)
        for (const key of cellsOf(art.ground.filter((b) => detailFills.has(b.fill)))) expect(route.has(key), `${kind} ${seed} 무늬 ${key}`).toBe(false)
        for (const l of art.lights) {
          expect(l.x >= 0 && l.x <= W && l.y >= 0 && l.y <= H).toBe(true)
          expect(keep.has(`${Math.floor(l.x / TILE)},${Math.floor(l.y / TILE)}`)).toBe(false)
        }
      }
    }
    // 도시는 횡단보도, 공통은 가로등이 생긴다
    const city = buildRouteArt({ pts, stops, kind: 'city', seed: '2026-08-02', width: W, height: H })
    expect(city.ground.some((b) => b.fill === '#f4f1ea')).toBe(true)
    expect(buildRouteArt({ pts, stops, kind: 'common', seed: '2026-08-02', width: W, height: H }).lights.length).toBeGreaterThan(0)
  })
})

describe('길 통일(도시는 도로 위로, 그 밖은 한 그림에 한 재질)', () => {
  const ROAD = '#9a958c'
  const DIRT = '#d9b98a'
  const PAVE = ['#d8cdb8', '#d2c6af']
  // 지어낸 길(px): 대각선으로 가로지르는 길
  const t0 = Date.parse('2026-08-28T18:00:00+09:00')
  const diag = [
    { x: 40, y: 40 }, { x: 160, y: 60 }, { x: 230, y: 170 }, { x: 330, y: 260 }, { x: 400, y: 330 }, { x: 500, y: 280 }, { x: 560, y: 190 },
  ].map((q, i) => ({ ...q, t: t0 + i * 600000 }))

  it('도로 격자는 도시 · 해외에만 있고 같은 날은 같은 격자', () => {
    expect(roadGridOf('2026-08-28', 'common')).toBe(null)
    expect(roadGridOf('2026-08-28', 'sea')).toBe(null)
    const g = roadGridOf('2026-08-28', 'city')
    expect(g).toEqual(roadGridOf('2026-08-28', 'city'))
    expect(g.xs.length).toBeGreaterThanOrEqual(4)
    expect(g.ys.length).toBeGreaterThanOrEqual(3)
  })

  it('옮긴 길은 모든 점이 도로 위, 모든 구간이 도로를 따라 가로 · 세로로만 간다', () => {
    for (const seed of ['2026-08-01', '2026-08-28', '2026-10-03', '2026-12-13']) {
      for (const kind of ['city', 'abroad']) {
        const g = roadGridOf(seed, kind)
        const { pts, index } = snapToRoads(diag, g)
        expect(index).toHaveLength(diag.length)
        for (let i = 1; i < index.length; i += 1) expect(index[i]).toBeGreaterThanOrEqual(index[i - 1])
        expect(index.at(-1)).toBe(pts.length - 1)
        for (const q of pts) expect(g.xs.includes(q.x) || g.ys.includes(q.y), `${seed} ${q.x},${q.y}`).toBe(true)
        for (let i = 1; i < pts.length; i += 1) {
          const a = pts[i - 1]
          const b = pts[i]
          const along = (a.x === b.x && g.xs.includes(a.x)) || (a.y === b.y && g.ys.includes(a.y))
          expect(along, `${seed} ${kind} ${a.x},${a.y} → ${b.x},${b.y}`).toBe(true)
          expect(b.t).toBeGreaterThanOrEqual(a.t) // 시각은 거꾸로 가지 않는다
          expect(a.x === b.x && a.y === b.y).toBe(false) // 같은 자리 점은 하나로
        }
        // 한 줄에서 갔다가 되돌아오는 가지가 없다
        for (let i = 2; i < pts.length; i += 1) {
          const [a, b, c] = [pts[i - 2], pts[i - 1], pts[i]]
          const back = (a.y === b.y && b.y === c.y && (b.x - a.x) * (c.x - b.x) < 0) || (a.x === b.x && b.x === c.x && (b.y - a.y) * (c.y - b.y) < 0)
          expect(back, `${seed} ${kind} 가지 ${b.x},${b.y}`).toBe(false)
        }
        // 원래 점에서 도로 한 블록 넘게 벗어나지 않는다
        diag.forEach((q, i) => {
          const s2 = pts[index[i]]
          expect(Math.hypot(s2.x - q.x, s2.y - q.y)).toBeLessThanOrEqual(g.step * TILE)
        })
        // 그림: 걸은 길 칸은 모두 도로 칸, 흙길 색은 없다
        const art = buildRouteArt({ pts, stops: [], kind, seed, width: W, height: H })
        const tiles = art.path.filter((b) => b.w === TILE && b.h === TILE)
        expect(tiles.length).toBeGreaterThan(0)
        expect(new Set(art.path.map((b) => b.fill))).toEqual(new Set([ROAD]))
        const roadCells = new Set()
        for (const b of art.ground.filter((x) => x.fill === ROAD)) for (let x = b.x; x < b.x + b.w; x += TILE) roadCells.add(`${x / TILE},${b.y / TILE}`)
        for (const b of tiles) expect(roadCells.has(`${b.x / TILE},${b.y / TILE}`), `${seed} 길 칸 ${b.x / TILE},${b.y / TILE}`).toBe(true)
      }
    }
  })

  it('같은 길로 갔다가 돌아온 날도 길이 사라지지 않는다(한 점까지 줄면 하루 장이 멈췄다)', () => {
    const line = (n, f) => Array.from({ length: n }, (_, i) => f(i / (n - 1)))
    const routes = {
      곧은길: line(20, (k) => ({ x: 60 + 460 * k, y: 200 })),
      꺾인길: [...line(12, (k) => ({ x: 380 - 90 * k, y: 336 - 200 * k })), ...line(8, (k) => ({ x: 290 - 80 * k, y: 136 - 60 * k }))],
    }
    for (const [name, go] of Object.entries(routes)) {
      const track = [...go, ...[...go].reverse()].map((p, i) => ({ ...p, t: i * 60000 }))
      const far = Math.max(...go.map((p) => Math.abs(p.x - go[0].x) + Math.abs(p.y - go[0].y)))
      for (const seed of ['2026-09-29', '2026-10-01', '2026-12-16']) {
        const g = roadGridOf(seed, 'city')
        const { pts, index } = snapToRoads(track, g)
        const walked = pts.slice(1).reduce((n, q, i) => n + Math.abs(q.x - pts[i].x) + Math.abs(q.y - pts[i].y), 0)
        expect(walked, `${name} ${seed}`).toBeGreaterThan(far) // 갔다 온 길이 편도보다 길다
        expect(index).toHaveLength(track.length)
        for (let i = 1; i < index.length; i += 1) expect(index[i]).toBeGreaterThanOrEqual(index[i - 1])
        expect(index.at(-1)).toBe(pts.length - 1)
      }
    }
  })

  it('돌아선 점만 남기고 GPS 흔들림은 지운다: 편도는 깔끔하게, 두 번 오간 날은 두 번 다', () => {
    let n = 7
    const r = () => (n = (n * 16807) % 2147483647) / 2147483647
    const go = (a, b, count, j) => Array.from({ length: count }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / (count - 1) + (r() - 0.5) * 2 * j, y: a.y + ((b.y - a.y) * i) / (count - 1) + (r() - 0.5) * 2 * j }))
    const [A, B, C, D] = [{ x: 70, y: 300 }, { x: 330, y: 210 }, { x: 530, y: 80 }, { x: 300, y: 60 }]
    const walked = (points, seed) => {
      const { pts } = snapToRoads(points.map((p, i) => ({ ...p, t: i * 1000 })), roadGridOf(seed, 'city'))
      return pts.slice(1).reduce((sum, q, i) => sum + Math.abs(q.x - pts[i].x) + Math.abs(q.y - pts[i].y), 0)
    }
    const seeds = Array.from({ length: 40 }, (_, i) => `day-${i}`)
    const mean = (f) => seeds.reduce((sum, seed) => sum + f(seed), 0) / seeds.length
    // B에서 한참 쉬는 동안 점 90개가 흔들려도 길이 부풀지 않는다(하루하루는 조금 돌아갈 수 있어 평균으로 본다)
    const clean = mean((seed) => walked([...go(A, B, 40, 0), ...go(B, C, 40, 0)], seed))
    for (const j of [10, 20]) {
      const noisy = mean((seed) => walked([...go(A, B, 40, j), ...go(B, B, 90, j), ...go(B, C, 40, j)], seed))
      expect(noisy, `편도 ±${j}`).toBeLessThan(clean * 1.25)
      expect(noisy, `편도 ±${j}`).toBeGreaterThan(clean * 0.9)
    }
    for (const seed of seeds) {
      const once = walked([...go(A, B, 40, 0), ...go(B, A, 40, 0)], seed)
      const twice = walked([...go(A, B, 40, 0), ...go(B, A, 40, 0), ...go(A, D, 40, 0), ...go(D, A, 40, 0)], seed)
      expect(twice, `두 번 ${seed}`).toBeGreaterThan(once * 1.5)
    }
  })

  it('좁은 동네에 머문 날: 확대된 GPS 흔들림을 돌아선 것으로 세지 않는다', () => {
    let n = 11
    const r = () => (n = (n * 16807) % 2147483647) / 2147483647
    const m = 1 / 111320
    const near = Array.from({ length: 120 }, (_, i) => ({ t: i * 1000, lat: 37.5665 + (r() - 0.5) * 40 * m, lon: 126.978 + (r() - 0.5) * 40 * m })) // ±20m
    const { pts, perM } = fitRoute(near, { width: W, height: H })
    const long = (least, seed) => snapToRoads(pts, roadGridOf(seed, 'city'), least).pts.length
    const seeds = Array.from({ length: 20 }, (_, i) => `near-${i}`)
    const sum = (least) => seeds.reduce((a, seed) => a + long(least, seed), 0)
    expect(perM * 40).toBeGreaterThan(100) // 40m가 카드에서 100px 넘게 커 보이는 날
    expect(sum(60 * perM)).toBeLessThan(sum(0) * 0.8)
  })

  it('도로가 없는 그림은 그대로 두고, 공통 그림의 산책로는 걸은 길과 같은 흙길', () => {
    expect(snapToRoads(diag, null).pts).toBe(diag)
    for (const seed of ['2026-08-01', '2026-08-28', '2026-10-03']) {
      const art = buildRouteArt({ pts: diag, stops: [], kind: 'common', seed, width: W, height: H })
      expect(new Set(art.path.filter((b) => b.w === TILE && b.h === TILE).map((b) => b.fill))).toEqual(new Set([DIRT]))
      expect(art.ground.some((b) => b.fill === DIRT), `${seed} 산책로`).toBe(true)
      expect(art.ground.some((b) => PAVE.includes(b.fill)), `${seed} 다른 재질 길`).toBe(false)
    }
  })
})

describe('종류를 모르는 곳(공통 그림)은 공원으로 단정하지 않는다', () => {
  it('연못 · 모래 테두리 · 연잎 · 꽃밭 없이 동네 소품만', () => {
    for (const seed of ['2026-08-01', '2026-08-08', '2026-09-30', '2026-12-24']) {
      const art = buildRouteArt({ pts, stops, kind: 'common', seed, width: W, height: H })
      const fills = new Set([...art.ground, ...art.props].map((b) => b.fill))
      expect(fills.has('#6fb3d9'), `${seed} 물`).toBe(false)
      expect(fills.has('#f1dfb0') || fills.has('#ecd7a2'), `${seed} 모래`).toBe(false)
      expect(fills.has('#5f9a4a'), `${seed} 연잎`).toBe(false)
      expect(art.props.length).toBeGreaterThan(0)
    }
    // 산 그림은 연못이 있어도 된다(종류를 아는 곳)
    const hill = ['2026-08-01', '2026-08-08', '2026-09-30', '2026-12-24'].some((seed) =>
      buildRouteArt({ pts, stops, kind: 'mountain', seed, width: W, height: H }).ground.some((b) => b.fill === '#6fb3d9'),
    )
    expect(hill).toBe(true)
  })
})
