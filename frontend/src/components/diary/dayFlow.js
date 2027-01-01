// 하루 흐름(DayClock.vue)의 자리 계산: 머문 곳을 도착한 차례로 놓고, 시간대마다 띠로 묶고, 그 사이를 길로 잇는다.
// 높이는 기록으로만 정한다. 화면 상자를 재서 맞추지 않는다(예전에 늘린 높이가 상자를 다시 키워 쪽이 끝없이 길어졌다).
// 기록에 없는 말은 만들지 않는다: 이름 · 종류를 모르는 곳은 이름 없이 막대만 두고, 제일 오래 머문 곳만 그렇게 적는다.
import { MODE_COLOR, MODE_LABEL, stayText } from '../../lib/diary.js'
import { formatTime } from '../../lib/format.js'
import { partOf } from '../../lib/hours.js'
import { clipStay, clipToDay } from '../../lib/timeline.js'
import { PART_LOOK } from './dayParts.js'

const HOUR = 3600000
export const HEAD_H = 28 // 맨 윗줄(px, 아래 띄움까지)
const LABEL_H = 28 // 시간대 이름 줄
const ROW_H = 36 // 머문 곳 한 줄
const FAR_H = 16 // "제일 길게 걸은 길" 줄
const BAND_GAP = 4
const END_H = 2
const LANE = [26, 54] // 돌이 번갈아 놓이는 자리(왼쪽 길 칸 안의 x)
const MIN_PCT = 5 // 막대의 가장 짧은 길이(%)
const ROAD = { walk: '#c3a78f', far: '#e0a52a' }

const kmText = (meters) => `${(meters / 1000).toFixed(1)}km`
const hasKm = (meters) => meters >= 50 // 반올림해서 0.0km가 되는 거리는 적지 않는다
const walkedOf = (m) => (m.mode === 'walking' ? (m.walked ?? m.meters ?? 0) : 0)

/**
 * → null(기록 없음) | { title, sub, height(지도 높이, 맨 윗줄 빼고), bands, roads, items(읽는 차례), pet }
 * events: [{ kind: 'visit', start, end, icon, n(돌 번호), label(파일의 이름이나 종류. 모르면 null), city(도시 이름. 모르면 null) }
 *          | { kind: 'move', start, end, mode, meters, walked(하루 걷기 합계에 더한 거리) }]
 * city: 맨 윗줄에 쓸 도시(여행이 아니거나 모르면 null)
 */
export function dayFlow(events, { date, city = null }) {
  const known = events.filter((e) => Number.isFinite(e.start) && Number.isFinite(e.end) && e.mode !== 'still').sort((a, b) => a.start - b.start)
  if (!known.length) return null
  const day0 = Date.parse(`${date}T00:00:00+09:00`)
  const at = (e) => clipToDay(e, date)
  const partAt = (t) => partOf(Math.min(23, Math.max(0, Math.floor((t - day0) / HOUR))))
  const minutes = (e) => Math.max(1, Math.round(clipStay(e, date) / 60000)) // 자정을 넘긴 곳은 그날 시간만
  const timeOf = (t) => (t >= day0 + 24 * HOUR ? '24:00' : formatTime(t))
  const stops = known.filter((e) => e.kind === 'visit')
  const moves = known.filter((e) => e.kind === 'move')
  const read = (list) => list.map((m) => `${MODE_LABEL[m.mode] ?? MODE_LABEL.other} ${hasKm(m.walked ?? m.meters ?? 0) ? `${kmText(m.walked ?? m.meters)}, ` : ''}${stayText(minutes(m))}`).join(' · ')

  const bands = []
  const items = []
  const roads = []
  let y = 0
  const openBand = (part, sums) => {
    if (bands.length) {
      bands.at(-1).height = y - bands.at(-1).top
      y += BAND_GAP
    }
    const band = { name: part.name, ...PART_LOOK[part.name], top: y }
    bands.push(band)
    const text = [sums.n && `${sums.n}곳`, hasKm(sums.meters) && kmText(sums.meters)].filter(Boolean).join(' · ')
    items.push({ kind: 'band', key: `b${part.name}`, name: part.name, icon: band.icon, ink: band.ink, top: y, text })
    y += LABEL_H
  }
  const done = (pet = null) => {
    y += END_H
    bands.at(-1).height = y - bands.at(-1).top
    const last = Math.max(...known.map((e) => at(e).end))
    return {
      title: city ? `${city}에서 보낸 하루` : '이날 걸은 길',
      sub: [stops.length && `${stops.length}곳`, `${timeOf(at(known[0]).start)}~${timeOf(last)}`].filter(Boolean).join(' · '),
      height: y, bands, roads, items, pet,
    }
  }

  // 걸은 거리는 도착한 곳의 시간대에 더한다(모두 더하면 그날 걸은 거리). 마지막 곳 뒤에 걸은 것은 마지막 띠에
  const sums = new Map()
  const add = (name, n, meters) => {
    const s = sums.get(name) ?? { n: 0, meters: 0 }
    sums.set(name, { n: s.n + n, meters: s.meters + meters })
  }
  if (!stops.length) {
    // 이동만 있는 날: 띠와 걸은 거리만. 이동이 끝난 시각의 시간대에 넣는다
    const parts = [...new Map([...moves].sort((a, b) => a.end - b.end).map((m) => [partAt(at(m).end - 1).name, partAt(at(m).end - 1)])).values()]
    for (const m of moves) add(partAt(at(m).end - 1).name, 0, walkedOf(m))
    for (const p of parts) openBand(p, sums.get(p.name))
    return done()
  }

  const partOfStop = stops.map((s) => partAt(at(s).start))
  // 이동은 그 앞에 도착한 곳 뒤에 붙인다. legs[0]은 첫 곳에 오기 전, legs[i]는 i번째 곳에서 떠난 뒤
  const legs = Array.from({ length: stops.length + 1 }, () => [])
  for (const m of moves) legs[stops.filter((s) => s.start <= m.start).length].push(m)
  partOfStop.forEach((p) => add(p.name, 1, 0))
  legs.forEach((list, i) => list.forEach((m) => add(partOfStop[Math.min(i, stops.length - 1)].name, 0, walkedOf(m))))
  const farWalk = moves.reduce((best, m) => (walkedOf(m) > walkedOf(best ?? {}) ? m : best), null)
  const far = farWalk && hasKm(walkedOf(farWalk)) ? legs.findIndex((list) => list.includes(farWalk)) : -1
  const longest = Math.max(...stops.map((s) => clipStay(s, date)))
  const best = stops.findIndex((s) => clipStay(s, date) === longest)

  /** 두 자리를 잇는 길과, 그 구간의 이동을 읽어 줄 줄 */
  const road = (i, [ax, ay], [bx, by]) => {
    const list = legs[i]
    const h = (ay + by) / 2
    const main = [...list].sort((a, b) => clipStay(b, date) - clipStay(a, date))[0]
    const other = main && main.mode !== 'walking' ? (MODE_COLOR[main.mode] ?? MODE_COLOR.other) : ROAD.walk
    roads.push({ key: i, d: `M${ax} ${ay}C${ax} ${h} ${bx} ${h} ${bx} ${by}`, color: i === far ? ROAD.far : other, width: i === far ? 4 : 3 })
  }
  const leg = (i, top, height, lineTop) => {
    if (!legs[i].length) return
    const text = read(legs[i])
    items.push({
      kind: 'leg', key: `l${i}`, top, height, title: text, read: i === far ? `제일 길게 걸은 길, ${text}` : text,
      far: i === far ? { top: lineTop - top, text: `제일 길게 걸은 길 ${kmText(walkedOf(farWalk))}` } : null,
    })
  }

  let part = null
  let town = city?.replace(/ 근처$/, '') ?? null
  let prev = null // 앞 돌의 자리
  let lineTop = 0
  stops.forEach((s, i) => {
    const p = partOfStop[i]
    const x = LANE[i % 2]
    if (i === 0) {
      openBand(p, sums.get(p.name))
      part = p
      if (far === 0) {
        lineTop = y - 1
        y += FAR_H
      }
      if (legs[0].length) {
        road(0, [LANE[1], 8], [x, y + 16])
        leg(0, 0, y + 4, lineTop)
      }
    } else {
      const cy = y + 16 + (p === part ? 0 : BAND_GAP + LABEL_H)
      road(i, prev, [x, cy])
      leg(i, prev[1] + 12, cy - prev[1] - 24, lineTop)
      if (p !== part) openBand(p, sums.get(p.name))
      part = p
    }
    // 도시가 바뀐 첫 곳에만 새 도시 이름(집 · 회사는 도시를 적지 않는다)
    const moved = town && s.city && s.city !== town && !['home', 'work'].includes(s.icon) ? s.city : null
    if (town && s.city) town = s.city
    const name = [moved, s.label ?? (i === best ? '제일 오래 머문 곳' : null)].filter(Boolean).join(' · ') || null
    const n = s.n ?? i + 1
    const time = formatTime(at(s).start)
    const stay = stayText(minutes(s))
    items.push({
      kind: 'stop', key: `s${i}`, n, icon: s.icon && s.icon !== 'pin' ? s.icon : null, x, top: y + 4, ink: PART_LOOK[p.name].ink, wash: PART_LOOK[p.name].wash,
      time, stay, name, best: i === best, pct: Math.max(MIN_PCT, longest ? (clipStay(s, date) / longest) * 100 : 0),
      read: [`${n}번`, time, name, stay].filter(Boolean).join(', '),
    })
    prev = [x, y + 16]
    y += ROW_H
    if (far === i + 1) {
      lineTop = y - 1
      y += FAR_H
    }
  })
  const tail = legs.length - 1
  if (legs[tail].length) {
    road(tail, prev, [prev[0], y - 1])
    leg(tail, prev[1] + 12, y + END_H - prev[1] - 12, lineTop)
  }
  // 그날의 펫은 마지막 돌 옆의 빈 쪽에 선다(바로 앞 돌은 같은 쪽 위에 있어 4px 띄운다)
  return done({ left: prev[0] > 40 ? prev[0] - 54 : prev[0] + 18, top: prev[1] - 20 })
}
