// 하루 언덕길(300×190칸): 가로는 시각, 언덕 높이는 그 시간에 걸은 걸음. 아침부터 밤까지 하늘빛이 이어서 바뀐다.
// 실제 장소를 그린 그림이 아니다. 나무 · 집 · 가로등 자리는 날짜로 정해 같은 날은 늘 같은 그림이 나온다.
import { bayer, mix, rgb, seeded } from './awardArt.js'

export const HILL_W = 300
export const HILL_H = 190
const END = 24
const BASE = 152 // 걸음이 없는 시간의 땅 높이
const RISE = 64 // 가장 많이 걸은 시간의 언덕 높이

// 시각, 하늘 위 · 아래, 풀, 흙. 사이는 이어서 섞는다(사이트의 아침 · 낮 · 저녁 · 밤 하늘과 같은 색)
const SKY = [
  [0, '#141e44', '#30488a', '#34477f', '#293a6b'],
  [4, '#1c2852', '#465a96', '#40558f', '#33457b'],
  [5, '#6d78ae', '#e9b7a8', '#a9a48c', '#8d8674'],
  [8, '#b9cbea', '#ffcfa6', '#c5cb93', '#a3ad76'],
  [11, '#bcdaf5', '#eaf4fc', '#b4d392', '#93b873'],
  [15, '#b6d6f4', '#edf5fb', '#b4d392', '#93b873'],
  [17.6, '#8793c6', '#ffc078', '#d8b487', '#bd9670'],
  [19.6, '#6470a8', '#ef9f95', '#c08f88', '#9f7276'],
  [21.3, '#18244f', '#3a5296', '#40558f', '#33457b'],
  [24, '#141e44', '#30488a', '#34477f', '#293a6b'],
].map(([h, ...c]) => [h, ...c.map(rgb)])
function skyAt(h) {
  const i = Math.max(1, SKY.findIndex((s) => s[0] >= h))
  const a = SKY[i - 1]
  const b = SKY[i]
  const t = Math.max(0, Math.min(1, (h - a[0]) / (b[0] - a[0])))
  return a.slice(1).map((c, j) => mix(c, b[j + 1], t))
}

/** 하루 언덕길의 자리 계산: 시작 시각(새벽에 걸었으면 그 시각부터, 아니면 5시), 시각 ↔ 가로, 땅 높이 */
export function hillShape(hours) {
  const early = hours.findIndex((n) => n > 0)
  const start = early >= 0 && early < 5 ? early : 5
  const top = Math.max(1, ...hours)
  const at = (h) => BASE - (hours[Math.max(0, Math.min(23, h))] / top) * RISE
  const xOf = (h) => ((h - start) / (END - start)) * HILL_W
  const hourAt = (x) => start + (x / HILL_W) * (END - start)
  const ground = (x) => {
    const h = hourAt(x) - 0.5
    const a = Math.floor(h)
    const t = (1 - Math.cos((h - a) * Math.PI)) / 2
    return at(a) * (1 - t) + at(a + 1) * t
  }
  return { start, xOf, hourAt, ground }
}

/** 그날 시간대 걸음(24칸) → RGBA 칸들(Uint8ClampedArray, HILL_W × HILL_H) */
export function drawHill(hours, date) {
  const W = HILL_W
  const H = HILL_H
  const data = new Uint8ClampedArray(W * H * 4)
  const { start, xOf, hourAt, ground } = hillShape(hours)
  const put = (x, y, c) => {
    x = Math.floor(x)
    y = Math.floor(y)
    if (x < 0 || y < 0 || x >= W || y >= H) return
    data.set([c[0], c[1], c[2], 255], (y * W + x) * 4)
  }
  const box = (x, y, w, h, c) => {
    for (let a = 0; a < w; a += 1) for (let b = 0; b < h; b += 1) put(x + a, y + b, c)
  }
  const disc = (at, cy, q, c) => {
    const cx = Math.round(at) // 119.99999999999999 같은 값이면 칸마다 버림이 달라져 해에 세로 틈이 생긴다
    for (let y = -q; y <= q; y += 1) for (let x = -q; x <= q; x += 1) if (x * x + y * y <= q * q + q * 0.6) put(cx + x, cy + y, c)
  }
  const r = seeded(date)
  const cols = Array.from({ length: W }, (_, x) => skyAt(hourAt(x)))
  const col = (x) => cols[Math.max(0, Math.min(W - 1, Math.floor(x)))]
  const dark = (x) => {
    const h = hourAt(x)
    return h > 18 ? Math.min(1, (h - 18) / 3.2) : h < 7 ? Math.min(1, Math.max(0, (7 - h) / 3)) : 0
  }
  const tone = (c, x) => mix(c, [34, 46, 96], dark(x) * 0.62)
  const has = (h) => h >= start // 그림에 들어오는 시각만 그린다

  for (let x = 0; x < W; x += 1) for (let y = 0; y < H; y += 1) put(x, y, mix(cols[x][0], cols[x][1], Math.min(9, Math.floor(Math.min(1, y / 142) * 9 + bayer(x, y))) / 9))
  // 별 · 해 · 노을 · 달 · 구름
  const stars = (from, to, n) => {
    for (let i = 0; i < n; i += 1) {
      const x = from + r() * (to - from)
      const y = r() * 76
      const c = [255, 247, 220]
      put(x, y, c)
      if (r() > 0.8) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put(x + a, y + b, c)
    }
  }
  stars(xOf(20.6), W, 40)
  if (start < 4) stars(0, xOf(4.4), 24)
  disc(xOf(12.6), 26, 14, [255, 248, 220])
  disc(xOf(12.6), 26, 11, [253, 226, 130])
  disc(xOf(12.6) - 3, 23, 4, [255, 242, 190])
  disc(xOf(18.4), 58, 12, [255, 206, 120])
  disc(xOf(18.4), 58, 9, [244, 170, 88])
  disc(xOf(22.7), 28, 10, [255, 240, 190])
  disc(xOf(22.7) + 5, 25, 8, col(xOf(22.7))[0])
  for (const [h, y, w] of [[7.2, 40, 26], [10.3, 24, 22], [15, 42, 30], [16.6, 20, 20]]) {
    const x = xOf(h)
    const c = mix([255, 255, 255], col(x)[1], 0.25)
    box(x, y, w, 5, c)
    box(x + 4, y - 3, w - 12, 3, c)
    box(x + 8, y - 6, w - 19, 3, c)
    box(x + 2, y + 5, w - 5, 1, mix(c, [150, 165, 195], 0.45))
  }
  // 먼 산 두 겹 · 저녁 동네의 불빛
  const range = (base, amp, f, ph, tint, m) => {
    for (let x = 0; x < W; x += 1) {
      const top = Math.round((base - amp * (0.55 + 0.3 * Math.sin(x * f + ph) + 0.15 * Math.sin(x * f * 2.7 + ph * 2))) / 2) * 2
      const c = mix(cols[x][1], mix(cols[x][0], rgb(tint), 0.45), m)
      for (let y = top; y < H; y += 1) put(x, y, c)
    }
  }
  range(134, 48, 0.035, 1 + r() * 3, '#5d7596', 0.42)
  range(146, 36, 0.06, r() * 6, '#4b6a63', 0.62)
  for (let x = Math.floor(xOf(18)); x < W - 8; ) {
    const w = 11 + Math.floor(r() * 9)
    const h = 14 + Math.floor(r() * 24)
    box(x, 150 - h, w, h + 20, mix([112, 92, 128], [30, 40, 84], dark(x)))
    for (let a = 2; a < w - 3; a += 4) for (let b = 3; b < h - 2; b += 5) if (r() > 0.42) box(x + a, 150 - h + b, 2, 2, [255, 216, 128])
    x += w + 3 + Math.floor(r() * 8)
  }
  // 언덕(그 시간 걸음이 높이)
  for (let x = 0; x < W; x += 1) {
    const [, , grass, soil] = cols[x]
    const top = Math.floor(ground(x))
    for (let y = top; y < H; y += 1) {
      const k = y - top
      put(x, y, k < 2 ? mix(grass, [255, 255, 235], 0.4) : k < 4 ? mix(grass, [70, 60, 50], 0.12) : k < 12 || (k < 22 && (x * 7 + y * 3) % 11 < 4) ? grass : soil)
    }
  }
  const tree = (at, size, pine) => {
    const x = Math.round(at)
    const y = Math.floor(ground(x))
    const c = (v) => tone(v, x)
    if (pine) {
      box(x - 1, y - 5, 3, 7, c([120, 84, 58]))
      for (let i = 0; i < 3; i += 1) {
        for (let k = 0; k < size / 3 + 2; k += 1) {
          const w = Math.round((k + 1) * (0.9 + i * 0.32))
          box(x - w, Math.floor(y - 4 - size + i * (size / 3) + k), w * 2 + 1, 1, c(k < 2 ? [136, 176, 120] : [88, 132, 92]))
        }
      }
      return
    }
    const q = Math.floor(size * 0.42)
    box(x - 1, y - Math.floor(size * 0.6), 3, Math.floor(size * 0.6) + 2, c([120, 84, 58]))
    // 잎 색은 계절을 따른다(봄 · 여름은 초록, 가을은 단풍)
    const [mid, warm, deep, light] = [9, 10, 11].includes(Number(date.slice(5, 7)))
      ? [[208, 128, 72], [222, 150, 84], [190, 108, 64], [236, 172, 104]]
      : [[112, 160, 96], [136, 180, 110], [88, 136, 84], [160, 200, 128]]
    disc(x - Math.floor(size * 0.3), y - Math.floor(size * 0.72), q - 2, c(warm))
    disc(x + Math.floor(size * 0.3), y - Math.floor(size * 0.72), q - 2, c(deep))
    disc(x, y - Math.floor(size), q, c(mid))
    disc(x - 2, y - Math.floor(size) - 2, Math.max(1, q - 4), c(light))
  }
  const winter = ['12', '01', '02'].includes(date.slice(5, 7))
  for (const h of [1.4, 3.3, 5.6, 6.5, 9.9, 10.8, 13.7, 15.4, 16.4, 17.2, 20.7, 23.4]) {
    const [shift, size, kind] = [r() * 6 - 3, 13 + r() * 9, r()]
    if (has(h)) tree(xOf(h) + shift, size, winter ? kind > 0.15 : kind > 0.65)
  }
  // 가로등
  for (const h of [2.4, 18.2, 20, 21.6, 22.9]) {
    if (!has(h)) continue
    const x = Math.floor(xOf(h))
    const y = Math.floor(ground(x))
    for (let a = -10; a <= 10; a += 1) {
      for (let b = -10; b <= 10; b += 1) {
        const q = Math.hypot(a, b)
        if (q <= 10 && q > 3 && (a + b + 20) % 2 === 0) put(x + 1 + a, y - 22 + b, mix([255, 222, 140], col(x)[1], q / 11))
      }
    }
    box(x, y - 20, 2, 21, [44, 42, 60])
    box(x - 2, y - 25, 6, 5, [255, 236, 160])
    box(x - 3, y - 26, 8, 1, [44, 42, 60])
  }
  // 발자국: 많이 걸은 시간일수록 촘촘하게
  for (let h = start; h < END; h += 1) {
    const n = Math.min(40, Math.round(hours[h] / 170))
    for (let i = 0; i < n; i += 1) {
      const x = xOf(h + (i + 0.5) / n)
      const y = ground(x) + 6 + (i % 2) * 4
      const c = mix(col(x)[3], [40, 30, 30], 0.5)
      box(x, y, 2, 1, c)
      put(x, y - 1, c)
    }
  }
  return data
}
