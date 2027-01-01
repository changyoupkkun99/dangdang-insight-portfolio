// 산책 일기 AI 도우미 중 장소가 들어가는 것(파일을 고를 때 선택 동의를 켠 사람만): 먼 곳의 칸 이름 · 장면 속 펫 자리.
// 서버에 보낼 값을 만들고, 받은 값을 일기에 맞게 푼다. 서버 API는 api/index.js의 diaryPlaceNames · diaryPetPose(docs/api-spec.md).
// 보내는 것: 약 10km 칸, 계절 · 낮밤, 도시 수준 이름. 가게 · 건물 이름(파일에 적힌 이름)은 보내지 않는다. 받은 값은 목록 안인지 다시 확인한 뒤에만 쓴다.
import { scanDates } from './dateText.js'
import { KINDS, cellKey, cellOf, needsAiName, parentOf } from './places.js'

export const MAX_CELLS = 20
export const MAX_SCENES = 3
const NAME_MAX = 20

/** 보낼 이름(장소 · 펫): 날짜 · 달 · 요일 · 좌표 모양이 섞였으면 보내지 않는다(null) */
export function safeName(v) {
  if (typeof v !== 'string') return null
  const t = v.trim().slice(0, NAME_MAX)
  return t && !scanDates(t).length && !/[월화수목금토일]요일/.test(t) ? t : null
}

/** 그날 장소의 도시 수준 이름: AI가 붙인 칸 이름, 아니면 표의 도시(150km 안, 잠실 → 서울) · 나라 */
export function cityName(d) {
  const p = d?.place
  if (!p) return null
  if (p.fromAi) return p.name
  return p.km <= 150 ? parentOf(p.city) : p.country
}

// ---- 1) 칸 이름 ---------------------------------------------------------------------

/** 이름을 붙여 달라고 할 칸들: 표로 이름을 못 붙인 먼 곳만, 자주 간 칸 먼저, 20칸까지 */
export function placeCells(days, home = null) {
  const count = new Map()
  for (const d of days ?? []) {
    if (!needsAiName(d.place, home)) continue
    const c = cellOf(d.place)
    const k = cellKey(c)
    const e = count.get(k) ?? { c, n: 0 }
    e.n += 1
    count.set(k, e)
  }
  return [...count.values()].sort((a, b) => b.n - a.n).slice(0, MAX_CELLS).map((e) => e.c)
}

/** 서버 답 → Map(칸 → { name, country, kind }). kind가 목록 밖이거나 이름이 비었거나 길면 버린다. */
export function namesMap(res) {
  const out = new Map()
  for (const n of Array.isArray(res?.names) ? res.names : []) {
    if (!n || !Number.isFinite(n.lat) || !Number.isFinite(n.lon) || !KINDS.includes(n.kind)) continue
    const name = typeof n.name === 'string' ? n.name.trim() : ''
    if (!name || name.length > NAME_MAX) continue
    const country = typeof n.country === 'string' && n.country.trim() ? n.country.trim().slice(0, NAME_MAX) : null
    out.set(cellKey(cellOf(n)), { name, country, kind: n.kind })
  }
  return out
}

// ---- 2) 장면 속 펫 자리 ----------------------------------------------------------------

/** '올해의 장면'([{ d, scene }]) → { scenes: 서버에 보낼 장면(날짜 대신 s0…), keys: Map(이름표 → 날짜) } */
export function poseRequest(picked) {
  const keys = new Map()
  const scenes = (picked ?? []).slice(0, MAX_SCENES).map((s, i) => {
    const key = `s${i}`
    keys.set(key, s.d.date)
    const place = s.scene.place === 'park' ? '동네 산책길' : cityName(s.d)
    return { key, theme: s.scene.theme, season: s.scene.season, night: Boolean(s.scene.night), place: safeName(place) }
  })
  return { scenes, keys }
}

/** 서버 답 → { 날짜: { slot, direction, pose, caption } } (목록 안인지는 scene.js petPlacement가 한 번 더 본다) */
export function placementsByDate(res, keys) {
  const out = {}
  for (const [key, value] of Object.entries(res?.placements ?? {})) {
    const date = keys.get(key)
    if (date && value && typeof value === 'object') out[date] = value
  }
  return out
}

// ---- 3) 가게 이름 ------------------------------------------------------------------------
// 묻기와 일기 글에 보낼 쪽지는 lib/askNotes.js가 만든다.

/** 파일에서 온 가게·건물 이름 → 그날의 도시 이름(긴 이름 먼저 바꾸게 정렬) */
export function shopNames(days) {
  const shops = new Map()
  for (const d of days ?? []) {
    const city = cityName(d) ?? '그곳'
    if (d.place?.fromFile && d.place.name?.length >= 2) shops.set(d.place.name, city)
    for (const v of d.visits ?? []) if (typeof v.name === 'string' && v.name.length >= 2 && !shops.has(v.name)) shops.set(v.name, city)
  }
  return [...shops].sort((a, b) => b[0].length - a[0].length)
}
