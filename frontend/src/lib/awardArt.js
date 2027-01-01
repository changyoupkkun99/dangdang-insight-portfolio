// 상장 · 특별한 날에 쓰는 도트 그림: 아이콘(12×12칸), 메달(20×25칸), 상장 사진(80×56칸).
// 모두 코드가 그린 분위기 그림이다(하늘 · 언덕 · 시상대). 실제 장소를 그린 것이 아니다.
// 칸을 색깔별로 묶어 <path> 몇 개로 돌려준다([{ fill, d }]). 사진이 여러 장 놓여도 화면이 무겁지 않다.

const PAL = { k: '#202020', y: '#f0bf3f', o: '#d98a2b', r: '#d0604f', w: '#fffdf5', b: '#4a90c9', n: '#2b4a78', g: '#5f8a45', l: '#a5c878', c: '#8a5d3b', t: '#dcc7a4' }
const ICONS = {
  rise: '............/............/.....yy...../..y..yy..y../...y....y.../....yyyy..../...yyyyyy.../.y.yywyyy.y./..yyyyyyyy../llllllllllll/.gggggggggg./............',
  dusk: '............/............/............/.....oo...../..o......o../....oooo..../...oooooo.../.o.oorroo.o./..oorrrroo../rrrrrrrrrrrr/.nnnnnnnnnn./...nn..nn...',
  paw: '............/...cc..cc.../...cc..cc.../.cc......cc./.cc.cccc.cc./...cccccc.../..cccccccc../..cccccccc../..cccccccc../...cc..cc.../............/............',
  cal: '............/..k......k../.rrrrrrrrrr./.rrrrrrrrrr./.wwwwwwwwww./.wwwwwwwgww./.wwwwwwggww./.wgwwwggwww./.wggwggwwww./.wwgggwwwww./.wwwgwwwwww./.tttttttttt.',
  calstar: '............/..k......k../.bbbbbbbbbb./.bbbbbbbbbb./.wwwwyywwww./.wwwwyywwww./.wyyyyyyyyw./.wwyyyyyyww./.wwwyyyywww./.wwyywwyyww./.wwwwwwwwww./.tttttttttt.',
  hill: '......rr..../......rrrr../......rr..../......k...../.....www..../....wwwww.../....gwgwgg../...gggggggg./..ggglggggg./.gglggggglgg/gggggglggggg/............',
  crown: '............/............/.y...yy...y./.yy..yy..yy./.yyyyyyyyyy./.yyyyyyyyyy./.yryybbyyry./.yyyyyyyyyy./.oooooooooo./.yyyyyyyyyy./............/............',
  cup: '............/.yyyyyyyyyy./y.yyyyyyyy.y/y.yywyyyyy.y/y.yywyyyyy.y/.yyyyyyyyyy./...yyyyyy.../....oyyo..../.....oo...../.....oo...../...cccccc.../..cccccccc..',
  gem: '............/...bbbbbb.../..bwwbbbbb../.bwwbbbbbbb./.bbbbbbbbbb./..nbbbbbbn../...nbbbbn.../....nbbn..../.....nn...../............/............/............',
  sun: '.....oo...../.o...oo...o./..o......o../....yyyy..../...yyyyyy.../oo.ywyyyy.oo/oo.yyyyyy.oo/...yyyyyy.../....yyyy..../..o......o../.o...oo...o./.....oo.....',
  moon: '............/....yyy...../...yyy...o../..yyy......./..yyy...o.../..yyy......./..yyyy....../...yyyyy.yy./....yyyyyy../.o...yyyy.../............/............',
  tree: '....gggg..../..gglggggg../.gglgggglgg./.gggggggggg./.glgggglggg./..gggggggg../....gccg..../.....cc...../.....cc...../....cccc..../llllllllllll/............',
  heart: '............/..rr....rr../.rrrr..rrrr./.rwwrrrrrrr./.rwrrrrrrrr./.rrrrrrrrrr./..rrrrrrrr../...rrrrrr.../....rrrr..../.....rr...../............/............',
  rain: '............/...rrrrrr.../..roooooor../.rooyyyyoor./.royyggyyor./royyggggyyor/royggbbggyor/royggbbggyor/wwwg....gwww/wwww....wwww/............/............',
  train: '............/..bbbbbbbb../.bbbbbbbbbb./.bwwwbbwwwb./.bwwwbbwwwb./.bbbbbbbbbb./.bbbbbbbbbb./.byybbbbyyb./.nnnnnnnnnn./..kk....kk../.c.c.cc.c.c./cccccccccccc',
  road: '............/.rrr......../.rwr....gg../.rrr...gggg./..r.....cc../..k.....c.../..kkkk.kkkk./.....kkk..k./..........k./.gg...kkkkk./gggg..k...../.cc...k.....',
  gift: '............/..rr....rr../..r.r..r.r../...rrrrrr.../.yyyyrryyyy./.yyyyrryyyy./.oooorroooo./.yyyyrryyyy./.yyyyrryyyy./.yyyyrryyyy./.yyyyrryyyy./............',
}
export const ICON_NAMES = Object.keys(ICONS)

/** 칸 그림 → 색깔별 path. at(x, y)는 그 칸의 색(비었으면 null) */
function pathsOf(w, h, at) {
  const byFill = new Map()
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; ) {
      const fill = at(x, y)
      let n = 1
      while (x + n < w && at(x + n, y) === fill) n += 1
      if (fill) byFill.set(fill, `${byFill.get(fill) ?? ''}M${x} ${y}h${n}v1h${-n}z`)
      x += n
    }
  }
  return [...byFill].map(([fill, d]) => ({ fill, d }))
}

const cache = new Map()
const once = (key, make) => {
  if (!cache.has(key)) cache.set(key, make())
  return cache.get(key)
}

/** 아이콘 12×12칸. color를 주면 한 가지 색으로 */
export function iconPaths(name, color = null) {
  const rows = (ICONS[name] ?? ICONS.paw).split('/')
  return once(`icon:${name}:${color}`, () => pathsOf(12, 12, (x, y) => (rows[y][x] === '.' ? null : (color ?? PAL[rows[y][x]]))))
}

// 메달: 테두리, 금속, 밝은 쪽, 어두운 쪽, 리본, 리본 그늘
const TONE = {
  gold: ['#8f6420', '#f0bf3f', '#fff6d8', '#f6e2a4', '#d0604f', '#a8402f'],
  silver: ['#5d6b7a', '#b9c6d2', '#f4f8fb', '#dde6ed', '#4a90c9', '#2f6a9c'],
  bronze: ['#7a4a26', '#d99a63', '#fff0e0', '#f5d6b8', '#6f9a50', '#4d7436'],
}
function medalCell(x, y) {
  const a = x - 9.5
  const b = y - 9.5
  const r = Math.hypot(a, b)
  if (r <= 9.9) return r > 8.7 ? 0 : r > 6.9 ? 1 : a + b > 6 ? 3 : 2
  if (y <= 15) return null
  const left = x >= 3 && x <= 7
  const right = x >= 12 && x <= 16
  if (!left && !right) return null
  if (y >= 23 && (x === 5 || x === 14)) return null // 리본 끝 갈라진 곳
  if (y === 24 && [4, 6, 13, 15].includes(x)) return null
  return x === 7 || x === 12 ? 5 : 4
}
/** 메달 20×25칸(가운데 12×12칸에 아이콘을 얹는다) */
export function medalPaths(tier) {
  const tone = TONE[tier] ?? TONE.bronze
  return once(`medal:${tier}`, () => pathsOf(20, 25, (x, y) => tone[medalCell(x, y)] ?? null))
}

// ---- 상장 사진 80×56칸 -----------------------------------------------------------------
export const PHOTO_W = 80
export const PHOTO_H = 56
/** 펫이 서는 자리(시상대 위 발끝)와 크기 */
export const PHOTO_PET = { x: 23, foot: 43, size: 28 }

// 상마다 하늘이 다르다(stage: 막이 쳐진 무대). 여기에 없으면 낮
const LOOK = {
  t300: 'stage', t500: 'stage', streak30: 'stage', buddy: 'evening', 'meet-buddy': 'evening', night: 'night',
  streak7: 'morning', morning: 'morning', all: 'morning', first: 'morning', meet: 'morning',
}
// 하늘 위 · 아래, 풀, 풀잎, 먼 언덕
const AIR = {
  day: ['#a9d0f2', '#eaf4fc', '#b4d392', '#93b873', '#9cc0d8'],
  morning: ['#b9cbea', '#ffd3ad', '#c5cb93', '#a3ad76', '#d9b6b4'],
  evening: ['#8793c6', '#ffc78a', '#d8b487', '#bd9670', '#a98bab'],
  night: ['#18244f', '#3a5296', '#40558f', '#33457b', '#2a3c74'],
}
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
export const bayer = (x, y) => (BAYER[(y % 4) * 4 + (x % 4)] + 0.5) / 16
export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
export const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)
const hexOf = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`
/** 글 → 늘 같은 순서의 난수(같은 상장은 늘 같은 그림) */
export function seeded(text) {
  let s = [...String(text)].reduce((n, ch) => (Math.imul(n, 31) + ch.charCodeAt(0)) >>> 0, 7)
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32
}

function drawPhoto(id, icon) {
  const W = PHOTO_W
  const H = PHOTO_H
  const px = new Array(W * H).fill('#ffffff')
  const box = (x, y, w, h, fill) => {
    for (let b = Math.max(0, y | 0); b < Math.min(H, (y | 0) + h); b += 1) for (let a = Math.max(0, x | 0); a < Math.min(W, (x | 0) + w); a += 1) px[b * W + a] = fill
  }
  const glow = (x, y, w, fill, t) => {
    for (let a = Math.max(0, Math.round(x)); a < Math.min(W, Math.round(x + w)); a += 1) px[y * W + a] = hexOf(mix(rgb(px[y * W + a]), rgb(fill), t))
  }
  const r = seeded(id)
  const look = LOOK[id] ?? 'day'
  if (look === 'stage') {
    for (let x = 0; x < W; x += 8) {
      box(x, 0, 8, 45, '#b8483c')
      box(x, 0, 2, 45, '#96372d')
      box(x + 4, 0, 2, 45, '#c95c4d')
    }
    for (let y = 0; y < 45; y += 1) {
      const w = 5 + y * 0.42
      glow(23 - w, y, w * 2, '#ffe9a6', 0.3)
      glow(58 - w, y, w * 2, '#ffe9a6', 0.3)
    }
    box(0, 0, W, 4, '#d99f36')
    for (let x = 0; x < W; x += 10) {
      box(x, 4, 10, 2, '#e9b949')
      box(x + 1, 6, 8, 1, '#e9b949')
      box(x + 3, 7, 4, 1, '#c98a2b')
    }
    box(0, 45, W, 11, '#d3a86e')
    box(0, 45, W, 1, '#efcf9c')
    for (let y = 48; y < H; y += 3) box(0, y, W, 1, '#b98b52')
  } else {
    const [top, low, grass, blade, far] = AIR[look].map(rgb)
    for (let y = 0; y < 45; y += 1) for (let x = 0; x < W; x += 1) box(x, y, 1, 1, hexOf(mix(top, low, Math.min(6, Math.floor((y / 44) * 6 + bayer(x, y))) / 6)))
    if (look === 'night') for (let i = 0; i < 26; i += 1) box(r() * W, r() * 30, 1, 1, i % 5 ? '#fff7dc' : '#ffd970')
    else {
      for (const [x, y] of [[6, 11], [34, 16]]) {
        box(x, y, 11, 3, '#fffdf8')
        box(x + 3, y - 2, 5, 2, '#fffdf8')
      }
    }
    for (let x = 0; x < W; x += 1) {
      const y = Math.round(39 - 6 * Math.sin(x * 0.07 + 1) - 3 * Math.sin(x * 0.19))
      box(x, y, 1, 45 - y, hexOf(far))
    }
    box(0, 44, W, 12, hexOf(grass))
    box(0, 44, W, 1, hexOf(mix(grass, [255, 255, 235], 0.45)))
    for (let i = 0; i < 26; i += 1) box(r() * W, 47 + r() * 8, 1, 2, hexOf(blade))
    // 만국기
    const flags = ['#d0604f', '#f0bf3f', '#fffdf5', '#4a90c9', '#5f8a45']
    for (let x = 0; x < W; x += 1) box(x, Math.round(2 + 3 * Math.sin((x / 79) * Math.PI)), 1, 1, '#50555e')
    for (let k = 0; k < 10; k += 1) {
      const x = k * 8 + 1
      const y = Math.round(3 + 3 * Math.sin(((x + 3) / 79) * Math.PI))
      for (let j = 0; j < 4; j += 1) box(x + j * 0.75, y + j, Math.max(1, 6 - j * 2), 1, flags[k % 5])
    }
  }
  // 펫이 서는 시상대(발바닥 무늬)와 상징을 올리는 받침대
  box(9, 43, 28, 9, '#fffdf5')
  box(9, 43, 28, 2, '#e9b949')
  box(9, 51, 28, 1, '#c9b98f')
  box(33, 45, 4, 6, '#ece2c6')
  box(21, 46, 4, 3, '#d0604f')
  for (const [x, w] of [[20, 1], [22, 2], [25, 1]]) box(x, 45, w, 1, '#d0604f')
  box(47, 42, 22, 3, '#e9b949')
  box(49, 45, 18, 6, '#fffdf5')
  box(63, 45, 4, 6, '#ece2c6')
  box(47, 51, 22, 1, '#c98a2b')
  // 색종이, 그 위에 흰 테두리를 두른 상징(두 배 크기)
  for (let i = 0; i < 24; i += 1) box(r() * W, 9 + r() * 28, 1, r() > 0.5 ? 2 : 1, ['#f0bf3f', '#fffdf5', '#d0604f', '#4a90c9'][i % 4])
  const rows = (ICONS[icon] ?? ICONS.paw).split('/')
  const last = rows.findLastIndex((row) => /[^.]/.test(row))
  const y0 = 42 - (last + 1) * 2
  const each = (f) => rows.forEach((row, y) => [...row].forEach((c, x) => c !== '.' && f(46 + x * 2, y0 + y * 2, PAL[c])))
  each((x, y) => box(x - 1, y - 1, 4, y + 2 >= 42 ? 3 : 4, '#fffdf5'))
  each((x, y, fill) => box(x, y, 2, 2, fill))
  return pathsOf(W, H, (x, y) => px[y * W + x])
}
/** 상장(id) 또는 펫을 처음 만난 날('meet' · 'meet-buddy')의 사진 배경. icon은 받침대 위 상징 */
export const photoPaths = (id, icon) => once(`photo:${id}:${icon}`, () => drawPhoto(id, icon))

// 상장 테두리(36×36칸, border-image): 금줄 두 겹 + 네 귀퉁이 발바닥
function drawFrame() {
  const px = new Array(36 * 36).fill(null)
  const box = (x, y, w, h, fill) => {
    for (let b = y; b < y + h; b += 1) for (let a = x; a < x + w; a += 1) px[b * 36 + a] = fill
  }
  for (const [inset, fill] of [[0, '#8f6420'], [1, '#ffe9a6'], [2, '#e9b949'], [6, '#ffe9a6'], [7, '#8f6420'], [8, '#fffdf5'], [10, '#e9b949'], [11, '#fffdf5']]) box(inset, inset, 36 - inset * 2, 36 - inset * 2, fill)
  for (const a of [14, 18, 22]) {
    box(a, 3, 1, 2, '#a4752a')
    box(a, 31, 1, 2, '#a4752a')
    box(3, a, 2, 1, '#a4752a')
    box(31, a, 2, 1, '#a4752a')
  }
  for (const [x, y] of [[0, 0], [25, 0], [0, 25], [25, 25]]) {
    box(x, y, 11, 11, '#8f6420')
    box(x + 1, y + 1, 9, 9, '#d0604f')
    for (const [a, b, w, h] of [[4, 5, 3, 1], [3, 6, 5, 2], [2, 4, 1, 1], [4, 2, 1, 2], [6, 2, 1, 2], [8, 4, 1, 1]]) box(x + a, y + b, w, h, '#fff3cf')
  }
  const body = pathsOf(36, 36, (x, y) => px[y * 36 + x]).map((p) => `<path fill="${p.fill}" d="${p.d}"/>`).join('')
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36" shape-rendering="crispEdges">${body}</svg>`)}")`
}
export const frameImage = () => once('frame', drawFrame)
