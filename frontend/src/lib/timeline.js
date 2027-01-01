// 구글 지도 타임라인 내보내기 파일을 브라우저 안에서만 읽어 하루 단위로 정리한다.
// 위치는 민감하므로 이 파일은 네트워크를 쓰지 않고, 아무것도 저장하지 않는다(받은 글자 → 메모리의 값).
//
// 읽을 수 있는 형식
//   ios-legacy      아이폰 구형: [{ startTime, endTime, visit | activity | timelinePath }]
//   semantic        신형: { semanticSegments: [...] }
//   android-legacy  안드로이드 구형: { timelineObjects: [{ placeVisit | activitySegment }] }
//   records         옛 위치 기록: { locations: [{ latitudeE7, longitudeE7, timestamp }] }
// 형식은 구글이 공개한 것이 아니므로 모르는 모양은 건너뛰고, 건너뛴 개수를 알려 준다.

const TZ = 'Asia/Seoul'
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })

const DAY_MS = 86400000
/**
 * 그날(한국 날짜) 0~24시 안에 든 부분 → { start, end }(ms).
 * 머문 곳은 시작한 날의 장에 들어가므로, 자정을 넘긴 시간을 그날 것으로 세지 않게 자른다.
 */
export function clipToDay(v, date) {
  const day0 = Date.parse(`${date}T00:00:00+09:00`)
  const at = (t) => (Number.isFinite(day0) ? Math.min(day0 + DAY_MS, Math.max(day0, t ?? 0)) : (t ?? 0))
  return { start: at(v.start), end: at(v.end) }
}
/** 그날 안에 머문(움직인) 시간(ms) */
export function clipStay(v, date) {
  const c = clipToDay(v, date)
  return Math.max(0, c.end - c.start)
}

/** 이보다 큰 파일은 브라우저가 멈출 수 있어 읽지 않는다. */
export const MAX_BYTES = 150 * 1024 * 1024

export class TimelineError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'TimelineError'
    this.code = code
  }
}

/** "in_subway", "IN_PASSENGER_VEHICLE", "in passenger vehicle" 모두 같은 이름으로 맞춘다. */
export function normalizeMode(raw) {
  if (typeof raw !== 'string') return 'other'
  const s = raw.trim().toLowerCase().replace(/[\s_-]+/g, ' ')
  if (/walk|hiking/.test(s)) return 'walking'
  if (/run|jog/.test(s)) return 'running'
  if (/cycl|bik/.test(s)) return 'cycling'
  if (/fly|flight|plane|air/.test(s)) return 'flying'
  if (/train|subway|tram|metro|rail|bus|ferry/.test(s)) return 'transit'
  if (/vehicle|driv|car|taxi|motorcycl/.test(s)) return 'vehicle'
  if (/still|stationary/.test(s)) return 'still'
  return 'other'
}

function inRange(lat, lon) {
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180
}

/** "geo:36.1,127.3" · "36.1°, 127.3°" · { latLng } · { latitudeE7, longitudeE7 } · { latE7, lngE7 } → { lat, lon } | null */
export function parseLatLon(value) {
  if (value == null) return null
  if (typeof value === 'string') {
    const m = value.replace(/^geo:/i, '').match(/(-?\d+(?:\.\d+)?)\s*°?\s*,\s*(-?\d+(?:\.\d+)?)/)
    if (!m) return null
    const lat = Number(m[1])
    const lon = Number(m[2])
    return inRange(lat, lon) ? { lat, lon } : null
  }
  if (typeof value !== 'object') return null
  if ('latLng' in value) return parseLatLon(value.latLng)
  const e7 = (a, b) => (value[a] != null && value[b] != null ? { lat: Number(value[a]) / 1e7, lon: Number(value[b]) / 1e7 } : null)
  const p = e7('latitudeE7', 'longitudeE7') || e7('latE7', 'lngE7')
  if (p) return inRange(p.lat, p.lon) ? p : null
  if (value.latitude != null && value.longitude != null) {
    const lat = Number(value.latitude)
    const lon = Number(value.longitude)
    return inRange(lat, lon) ? { lat, lon } : null
  }
  return null
}

function toMs(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string' || value === '') return null
  if (/^\d{10,}$/.test(value)) return Number(value) // timestampMs
  const t = Date.parse(value)
  return Number.isNaN(t) ? null : t
}

/** 시각(ms) → 한국 시간 기준 날짜 "2026-12-21". */
export function kstDate(ms) {
  return dayFmt.format(new Date(ms))
}

export function haversineMeters(a, b) {
  const R = 6371000
  const r = (x) => (x * Math.PI) / 180
  const dLat = r(b.lat - a.lat)
  const dLon = r(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

function pathMeters(points) {
  let sum = 0
  for (let i = 1; i < points.length; i++) sum += haversineMeters(points[i - 1], points[i])
  return sum
}

export function detectFormat(data) {
  if (Array.isArray(data)) return 'ios-legacy'
  if (data && typeof data === 'object') {
    if (Array.isArray(data.semanticSegments)) return 'semantic'
    if (Array.isArray(data.timelineObjects)) return 'android-legacy'
    if (Array.isArray(data.locations)) return 'records'
  }
  return null
}

// ---- 형식별로 같은 모양의 조각 목록으로 바꾼다 ----------------------------------------
// 조각: { kind: 'visit', start, end, point, placeId, name, place } | { kind: 'move', start, end, mode, meters, from, to }
//       | { kind: 'path', start, end, points: [{ t, lat, lon }] }
// 알 수 없는 조각은 null로 돌려준다.

/** 장소 종류: 집·회사만 알아본다("HOME", "INFERRED_HOME", "Home", "TYPE_HOME", "Inferred Work" …). */
export function placeKindOf(semanticType) {
  if (typeof semanticType !== 'string') return null
  const s = semanticType.toLowerCase()
  if (s.includes('home')) return 'home'
  if (s.includes('work')) return 'work'
  return null
}

// 파일의 장소 종류 표시(semanticType 등) → 아이콘 종류. 집·회사 말고는 파일에 있을 때만 쓴다.
const TYPE_WORDS = [
  ['airport', /airport|공항/i],
  ['station', /station|subway|metro|train|transit|역/i],
  ['cafe', /cafe|café|coffee|카페/i],
  ['food', /restaurant|food|meal|bakery|식당/i],
  ['hotel', /lodging|hotel|hostel|motel|숙소/i],
  ['park', /park|garden|beach|campground|공원/i],
  ['shop', /store|shop|mall|market|supermarket|가게|마트/i],
]
/** 장소 종류 글 → 아이콘 종류(airport · station · cafe · food · hotel · park · shop) | null */
export function placeTypeOf(semanticType) {
  if (typeof semanticType !== 'string') return null
  for (const [kind, re] of TYPE_WORDS) if (re.test(semanticType)) return kind
  return null
}

/** 파일에 적힌 장소 이름 · 종류. 집·회사로 표시된 곳은 이름을 쓰지 않는다(화면에 집 이름이 나오지 않게). */
function visitInfo(name, semanticType) {
  const place = placeKindOf(semanticType)
  const clean = typeof name === 'string' ? name.trim().slice(0, 60) : ''
  return { place, type: place ? null : placeTypeOf(semanticType), name: place || !clean ? null : clean }
}

function iosLegacyItem(x) {
  const start = toMs(x.startTime)
  const end = toMs(x.endTime)
  if (start == null || end == null) return null
  if (x.visit) {
    const c = x.visit.topCandidate
    const point = parseLatLon(c?.placeLocation)
    return point ? { kind: 'visit', start, end, point, placeId: c?.placeID ?? null, ...visitInfo(c?.name, c?.semanticType) } : null
  }
  if (x.activity) {
    const a = x.activity
    return {
      kind: 'move', start, end,
      mode: normalizeMode(a.topCandidate?.type),
      meters: Number(a.distanceMeters),
      from: parseLatLon(a.start), to: parseLatLon(a.end),
    }
  }
  if (Array.isArray(x.timelinePath)) {
    const points = []
    for (const q of x.timelinePath) {
      const p = parseLatLon(q.point)
      const off = Number(q.durationMinutesOffsetFromStartTime)
      if (p && Number.isFinite(off)) points.push({ t: start + off * 60000, ...p })
    }
    return { kind: 'path', start, end, points }
  }
  return null
}

function semanticItem(x) {
  const start = toMs(x.startTime)
  const end = toMs(x.endTime)
  if (start == null || end == null) return null
  if (x.visit) {
    const c = x.visit.topCandidate
    const point = parseLatLon(c?.placeLocation)
    return point ? { kind: 'visit', start, end, point, placeId: c?.placeId ?? null, ...visitInfo(c?.name, c?.semanticType) } : null
  }
  if (x.activity) {
    const a = x.activity
    return {
      kind: 'move', start, end,
      mode: normalizeMode(a.topCandidate?.type),
      meters: Number(a.distanceMeters),
      from: parseLatLon(a.start), to: parseLatLon(a.end),
    }
  }
  if (Array.isArray(x.timelinePath)) {
    const points = []
    for (const q of x.timelinePath) {
      const p = parseLatLon(q.point)
      const t = toMs(q.time)
      if (p && t != null) points.push({ t, ...p })
    }
    return { kind: 'path', start, end, points }
  }
  return null
}

function androidItem(x) {
  const v = x.placeVisit
  if (v) {
    const start = toMs(v.duration?.startTimestamp ?? v.duration?.startTimestampMs)
    const end = toMs(v.duration?.endTimestamp ?? v.duration?.endTimestampMs)
    const point = parseLatLon(v.location)
    const info = visitInfo(v.location?.name, v.location?.semanticType)
    return start != null && end != null && point ? { kind: 'visit', start, end, point, placeId: v.location?.placeId ?? null, ...info } : null
  }
  const s = x.activitySegment
  if (s) {
    const start = toMs(s.duration?.startTimestamp ?? s.duration?.startTimestampMs)
    const end = toMs(s.duration?.endTimestamp ?? s.duration?.endTimestampMs)
    if (start == null || end == null) return null
    const raw = s.simplifiedRawPath?.points ?? s.waypointPath?.waypoints ?? []
    const points = []
    for (const q of raw) {
      const p = parseLatLon(q)
      const t = toMs(q.timestamp ?? q.timestampMs)
      if (p) points.push({ t: t ?? start, ...p })
    }
    return {
      kind: 'move', start, end,
      mode: normalizeMode(s.activityType),
      meters: Number(s.distance),
      from: parseLatLon(s.startLocation), to: parseLatLon(s.endLocation),
      points,
    }
  }
  return null
}

/** 옛 위치 기록: 점을 한국 시간 날짜별로 나눠 날마다 경로 한 조각을 만든다(큰 파일도 배열을 펼치지 않고 하나씩 넣는다). */
function recordsItems(list) {
  const points = []
  for (const q of list) {
    const p = q && typeof q === 'object' ? parseLatLon(q) : null
    const t = p ? toMs(q.timestamp ?? q.timestampMs) : null
    if (p && t != null) points.push({ t, ...p })
  }
  points.sort((a, b) => a.t - b.t)
  const pieces = []
  let cur = null
  for (const p of points) {
    const key = kstDate(p.t)
    if (!cur || cur.key !== key) {
      cur = { key, piece: { kind: 'path', start: p.t, end: p.t, points: [] } }
      pieces.push(cur.piece)
    }
    cur.piece.points.push(p)
    cur.piece.end = p.t
  }
  return pieces
}

/** 읽은 JSON 값 → 조각 목록. */
function toPieces(data, format) {
  const items = format === 'ios-legacy' ? data : format === 'semantic' ? data.semanticSegments : format === 'android-legacy' ? data.timelineObjects : null
  if (format === 'records') return { pieces: recordsItems(data.locations), skipped: 0 }
  const fn = format === 'ios-legacy' ? iosLegacyItem : format === 'semantic' ? semanticItem : androidItem
  const pieces = []
  let skipped = 0
  for (const x of items) {
    const p = x && typeof x === 'object' ? fn(x) : null
    if (p) pieces.push(p)
    else skipped += 1
  }
  return { pieces, skipped }
}

// ---- 하루 단위로 묶기 ----------------------------------------------------------------

/**
 * 타임라인 값(이미 JSON.parse한 것)을 하루 목록으로 정리한다.
 * 반환: { format, stats, days: [{ date, visits, moves, track, walkMeters, hasRoute }] } (날짜 오름차순)
 */
export function parseTimeline(data) {
  const format = detectFormat(data)
  if (!format) throw new TimelineError('unknown-format', '구글 타임라인 파일이 아닌 것 같아요. 구글 지도에서 내보낸 JSON 파일을 올려 주세요.')
  const { pieces, skipped } = toPieces(data, format)
  if (pieces.length === 0) throw new TimelineError('empty', '파일에 쓸 수 있는 기록이 없어요. 타임라인이 꺼져 있었거나 기간이 비어 있을 수 있어요.')

  const byDay = new Map()
  const day = (ms) => {
    const key = kstDate(ms)
    if (!byDay.has(key)) byDay.set(key, { date: key, visits: [], moves: [], paths: [] })
    return byDay.get(key)
  }
  for (const p of pieces) {
    const d = day(p.start)
    if (p.kind === 'visit') d.visits.push({ start: p.start, end: p.end, ...p.point, placeId: p.placeId, name: p.name ?? null, place: p.place ?? null, type: p.type ?? null })
    else if (p.kind === 'move') d.moves.push({ start: p.start, end: p.end, mode: p.mode, meters: Number.isFinite(p.meters) ? p.meters : null, from: p.from, to: p.to, points: p.points || [] })
    else d.paths.push(p.points)
  }

  const days = []
  for (const d of [...byDay.values()].sort((a, b) => (a.date < b.date ? -1 : 1))) {
    // 점이 수십만 개여도 터지지 않게 펼치기(push(...)) 대신 하나씩 넣는다
    const track = []
    for (const pts of d.paths) for (const p of pts) track.push(p)
    for (const m of d.moves) for (const p of m.points) track.push(p)
    track.sort((a, b) => a.t - b.t)
    // 같은 시각의 같은 점은 한 번만
    const uniq = track.filter((p, i) => i === 0 || p.t !== track[i - 1].t || p.lat !== track[i - 1].lat || p.lon !== track[i - 1].lon)
    d.visits.sort((a, b) => a.start - b.start)
    d.moves.sort((a, b) => a.start - b.start)
    let walkMeters = 0
    for (const m of d.moves) {
      if (m.mode !== 'walking') continue
      // walked: 하루 합계에 더한 거리. 파일에 거리가 없으면 지나간 점으로 잰다
      m.walked = m.meters ?? (m.points.length > 1 ? pathMeters(m.points) : 0)
      walkMeters += m.walked
    }
    days.push({
      date: d.date,
      visits: d.visits,
      moves: d.moves.map(({ points, ...rest }) => rest),
      track: uniq,
      walkMeters: Math.round(walkMeters),
      hasRoute: uniq.length >= 3,
    })
  }
  return {
    format,
    stats: { pieces: pieces.length, skipped, days: days.length, daysWithRoute: days.filter((x) => x.hasRoute).length },
    days,
  }
}

/** 파일 글자 → parseTimeline. 형식이 JSON이 아니면 TimelineError. */
export function parseTimelineText(text) {
  let data
  try {
    data = JSON.parse(text)
  } catch {
    throw new TimelineError('not-json', 'JSON 파일이 아니에요. 구글 지도에서 내보낸 Timeline.json 파일을 올려 주세요.')
  }
  return parseTimeline(data)
}

/** 브라우저 File → parseTimeline. 서버로 보내지 않고 이 브라우저 안에서만 읽는다. */
export async function readTimelineFile(file) {
  if (!file) throw new TimelineError('no-file', '파일을 골라 주세요.')
  if (file.size > MAX_BYTES) throw new TimelineError('too-large', '파일이 너무 커요(150MB 이하). 기간을 줄여서 다시 내보내 주세요.')
  return parseTimelineText(await file.text())
}
