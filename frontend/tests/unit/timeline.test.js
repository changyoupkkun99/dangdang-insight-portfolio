import { describe, expect, it } from 'vitest'
import {
  TimelineError, MAX_BYTES, detectFormat, kstDate, normalizeMode, parseLatLon,
  parseTimeline, parseTimelineText, readTimelineFile,
} from '../../src/lib/timeline.js'

// 좌표는 모두 시청 근처의 공개된 장소 값이다. 실제 사용자의 위치를 테스트에 넣지 않는다.
const A = { lat: 37.5665, lon: 126.978 }
const B = { lat: 37.5701, lon: 126.9768 }

const geo = (p) => `geo:${p.lat},${p.lon}`
const deg = (p) => `${p.lat}°, ${p.lon}°`

function iosLegacy() {
  return [
    { startTime: '2026-11-21T10:00:00.000+09:00', endTime: '2026-11-21T10:30:00.000+09:00',
      visit: { hierarchyLevel: '0', topCandidate: { probability: '0.9', semanticType: 'Unknown', placeID: 'P1', placeLocation: geo(A) }, probability: '0.9' } },
    { startTime: '2026-11-21T10:30:00.000+09:00', endTime: '2026-11-21T10:45:00.000+09:00',
      activity: { start: geo(A), end: geo(B), distanceMeters: '480.0', probability: '0.9', topCandidate: { type: 'walking', probability: '0.8' } } },
    { startTime: '2026-11-21T10:30:00.000+09:00', endTime: '2026-11-21T10:45:00.000+09:00',
      timelinePath: [
        { point: geo(A), durationMinutesOffsetFromStartTime: '0' },
        { point: geo({ lat: 37.568, lon: 126.9775 }), durationMinutesOffsetFromStartTime: '7' },
        { point: geo(B), durationMinutesOffsetFromStartTime: '15' },
      ] },
  ]
}

function semantic() {
  return {
    semanticSegments: [
      { startTime: '2026-11-21T10:00:00.000+09:00', endTime: '2026-11-21T10:30:00.000+09:00',
        visit: { hierarchyLevel: 0, probability: 0.9, topCandidate: { placeId: 'P1', semanticType: 'UNKNOWN', probability: 0.9, placeLocation: { latLng: deg(A) } } } },
      { startTime: '2026-11-21T10:30:00.000+09:00', endTime: '2026-11-21T10:45:00.000+09:00',
        activity: { start: { latLng: deg(A) }, end: { latLng: deg(B) }, distanceMeters: 480, probability: 0.9, topCandidate: { type: 'WALKING', probability: 0.8 } } },
      { startTime: '2026-11-21T10:30:00.000+09:00', endTime: '2026-11-21T10:45:00.000+09:00',
        timelinePath: [
          { point: deg(A), time: '2026-11-21T10:30:00.000+09:00' },
          { point: deg({ lat: 37.568, lon: 126.9775 }), time: '2026-11-21T10:37:00.000+09:00' },
          { point: deg(B), time: '2026-11-21T10:45:00.000+09:00' },
        ] },
    ],
    rawSignals: [],
  }
}

function android() {
  const e7 = (p) => ({ latitudeE7: Math.round(p.lat * 1e7), longitudeE7: Math.round(p.lon * 1e7) })
  return {
    timelineObjects: [
      { placeVisit: { location: { ...e7(A), placeId: 'P1' }, duration: { startTimestamp: '2026-11-21T01:00:00Z', endTimestamp: '2026-11-21T01:30:00Z' } } },
      { activitySegment: { startLocation: e7(A), endLocation: e7(B), duration: { startTimestamp: '2026-11-21T01:30:00Z', endTimestamp: '2026-11-21T01:45:00Z' },
        distance: 480, activityType: 'WALKING',
        simplifiedRawPath: { points: [
          { latE7: Math.round(A.lat * 1e7), lngE7: Math.round(A.lon * 1e7), timestamp: '2026-11-21T01:30:00Z' },
          { latE7: 375680000, lngE7: 1269775000, timestamp: '2026-11-21T01:37:00Z' },
          { latE7: Math.round(B.lat * 1e7), lngE7: Math.round(B.lon * 1e7), timestamp: '2026-11-21T01:45:00Z' },
        ] } } },
    ],
  }
}

describe('parseLatLon', () => {
  it('읽을 수 있는 모든 좌표 모양을 같은 값으로 바꾼다', () => {
    expect(parseLatLon(geo(A))).toEqual(A)
    expect(parseLatLon(deg(A))).toEqual(A)
    expect(parseLatLon({ latLng: deg(A) })).toEqual(A)
    expect(parseLatLon({ latitudeE7: 375665000, longitudeE7: 1269780000 })).toEqual({ lat: 37.5665, lon: 126.978 })
    expect(parseLatLon({ latE7: 375665000, lngE7: 1269780000 })).toEqual({ lat: 37.5665, lon: 126.978 })
  })
  it('범위를 벗어나거나 모양이 틀리면 null', () => {
    expect(parseLatLon('geo:91,0')).toBeNull()
    expect(parseLatLon('geo:abc')).toBeNull()
    expect(parseLatLon(null)).toBeNull()
    expect(parseLatLon(12)).toBeNull()
    expect(parseLatLon({})).toBeNull()
  })
})

describe('normalizeMode', () => {
  it('대소문자, 밑줄, 공백 표기를 같게 본다', () => {
    expect(normalizeMode('walking')).toBe('walking')
    expect(normalizeMode('WALKING')).toBe('walking')
    expect(normalizeMode('in passenger vehicle')).toBe('vehicle')
    expect(normalizeMode('IN_PASSENGER_VEHICLE')).toBe('vehicle')
    expect(normalizeMode('in_subway')).toBe('transit')
    expect(normalizeMode('IN_TRAIN')).toBe('transit')
    expect(normalizeMode('flying')).toBe('flying')
    expect(normalizeMode('cycling')).toBe('cycling')
    expect(normalizeMode('something new')).toBe('other')
    expect(normalizeMode(undefined)).toBe('other')
  })
})

describe('detectFormat', () => {
  it('형식을 알아본다', () => {
    expect(detectFormat(iosLegacy())).toBe('ios-legacy')
    expect(detectFormat(semantic())).toBe('semantic')
    expect(detectFormat(android())).toBe('android-legacy')
    expect(detectFormat({ locations: [] })).toBe('records')
    expect(detectFormat({ a: 1 })).toBeNull()
    expect(detectFormat('x')).toBeNull()
  })
})

describe('parseTimeline', () => {
  it('아이폰 구형: 하루로 묶고 걷기 거리와 경로를 만든다', () => {
    const r = parseTimeline(iosLegacy())
    expect(r.format).toBe('ios-legacy')
    expect(r.days).toHaveLength(1)
    const d = r.days[0]
    expect(d.date).toBe('2026-11-21')
    expect(d.visits).toHaveLength(1)
    expect(d.moves).toHaveLength(1)
    expect(d.moves[0].mode).toBe('walking')
    expect(d.walkMeters).toBe(480)
    expect(d.track).toHaveLength(3)
    expect(d.hasRoute).toBe(true)
    expect(r.stats).toMatchObject({ days: 1, daysWithRoute: 1, skipped: 0 })
  })

  it('세 형식이 같은 하루를 같은 값으로 읽는다', () => {
    const [i, s, a] = [iosLegacy(), semantic(), android()].map((x) => parseTimeline(x).days[0])
    for (const d of [s, a]) {
      expect(d.date).toBe(i.date)
      expect(d.walkMeters).toBe(i.walkMeters)
      expect(d.track).toHaveLength(i.track.length)
      expect(d.visits).toHaveLength(i.visits.length)
      expect(d.track[0].t).toBe(i.track[0].t)
      expect(d.hasRoute).toBe(true)
    }
  })

  it('방문 이름: 이름 칸이 있으면 읽고, 없으면(아이폰 실제 파일) 비워 둔다. 집·회사 이름은 쓰지 않는다', () => {
    // 이름이 없는 파일(placeID와 semanticType만)
    expect(parseTimeline(iosLegacy()).days[0].visits[0]).toMatchObject({ name: null, place: null })
    // 아이폰 구형의 topCandidate.name
    const ios = iosLegacy()
    ios[0].visit.topCandidate.name = '시청 앞 광장'
    expect(parseTimeline(ios).days[0].visits[0]).toMatchObject({ name: '시청 앞 광장', place: null })
    ios[0].visit.topCandidate.semanticType = 'Home'
    expect(parseTimeline(ios).days[0].visits[0]).toMatchObject({ name: null, place: 'home' })
    // 신형의 topCandidate.semanticType(대문자)
    const sem = semantic()
    sem.semanticSegments[0].visit.topCandidate.semanticType = 'INFERRED_WORK'
    expect(parseTimeline(sem).days[0].visits[0]).toMatchObject({ name: null, place: 'work' })
    // 안드로이드 구형의 placeVisit.location.name
    const and = android()
    and.timelineObjects[0].placeVisit.location.name = '  시청 앞 광장 '
    expect(parseTimeline(and).days[0].visits[0]).toMatchObject({ name: '시청 앞 광장', place: null })
    and.timelineObjects[0].placeVisit.location.semanticType = 'TYPE_HOME'
    expect(parseTimeline(and).days[0].visits[0]).toMatchObject({ name: null, place: 'home' })
  })

  it('날짜는 한국 시간 기준으로 나눈다(UTC 15:30은 한국 다음 날 00:30)', () => {
    expect(kstDate(Date.parse('2026-11-21T14:59:59Z'))).toBe('2026-11-21')
    expect(kstDate(Date.parse('2026-11-21T15:30:00Z'))).toBe('2026-11-22')
    const data = [
      { startTime: '2026-11-21T14:50:00Z', endTime: '2026-11-21T15:10:00Z', visit: { topCandidate: { placeLocation: geo(A) } } },
      { startTime: '2026-11-21T15:30:00Z', endTime: '2026-11-21T16:00:00Z', visit: { topCandidate: { placeLocation: geo(B) } } },
    ]
    expect(parseTimeline(data).days.map((d) => d.date)).toEqual(['2026-11-21', '2026-11-22'])
  })

  it('거리가 없으면 경로 점으로 거리를 계산한다', () => {
    const data = android()
    delete data.timelineObjects[1].activitySegment.distance
    const d = parseTimeline(data).days[0]
    expect(d.walkMeters).toBeGreaterThan(300)
    expect(d.walkMeters).toBeLessThan(700)
  })

  it('점이 3개 미만인 날은 경로 없음으로 본다(희철 님 파일처럼 점이 1개뿐인 경우)', () => {
    const data = [{ startTime: '2026-12-12T08:00:00Z', endTime: '2026-12-12T10:00:00Z', timelinePath: [{ point: geo(A), durationMinutesOffsetFromStartTime: '15' }] }]
    const r = parseTimeline(data)
    expect(r.days[0].hasRoute).toBe(false)
    expect(r.stats.daysWithRoute).toBe(0)
  })

  it('모르는 모양의 조각은 건너뛰고 개수를 알려 준다', () => {
    const data = iosLegacy()
    data.push({ foo: 1 }, null, { startTime: 'x', endTime: 'y', visit: {} })
    const r = parseTimeline(data)
    expect(r.stats.skipped).toBe(3)
    expect(r.days).toHaveLength(1)
  })

  it('records 형식은 점만으로 하루 경로를 만든다', () => {
    const t = (min) => `2026-11-21T01:${String(min).padStart(2, '0')}:00Z`
    const data = { locations: [10, 11, 12, 13].map((m, i) => ({ latitudeE7: 375665000 + i * 1000, longitudeE7: 1269780000, timestamp: t(m) })) }
    const r = parseTimeline(data)
    expect(r.format).toBe('records')
    expect(r.days[0].track).toHaveLength(4)
    expect(r.days[0].hasRoute).toBe(true)
  })

  it('같은 시각의 같은 점이 겹쳐도 한 번만 센다', () => {
    const data = iosLegacy()
    data.push({ ...data[2] })
    expect(parseTimeline(data).days[0].track).toHaveLength(3)
  })
})

describe('오류', () => {
  it('JSON이 아니면 not-json', () => {
    expect(() => parseTimelineText('<html>')).toThrowError(TimelineError)
    try { parseTimelineText('<html>') } catch (e) { expect(e.code).toBe('not-json') }
  })
  it('구글 타임라인이 아니면 unknown-format', () => {
    try { parseTimeline({ hello: 'world' }) } catch (e) { expect(e.code).toBe('unknown-format') }
  })
  it('기록이 하나도 없으면 empty(창엽 님의 빈 파일 "[ ]")', () => {
    try { parseTimeline([]) } catch (e) { expect(e.code).toBe('empty') }
    try { parseTimelineText('[\n\n]') } catch (e) { expect(e.code).toBe('empty') }
  })
  it('파일이 없거나 너무 크면 거절', async () => {
    await expect(readTimelineFile(null)).rejects.toMatchObject({ code: 'no-file' })
    await expect(readTimelineFile({ size: MAX_BYTES + 1 })).rejects.toMatchObject({ code: 'too-large' })
  })
  it('File을 읽을 수 있다', async () => {
    const file = new File([JSON.stringify(iosLegacy())], 'Timeline.json', { type: 'application/json' })
    const r = await readTimelineFile(file)
    expect(r.days).toHaveLength(1)
  })
})

describe('옛 위치 기록(Records) 형식', () => {
  const e7 = (x) => Math.round(x * 1e7)
  it('점을 한국 시간 날짜별로 나눠 하루씩 만든다', () => {
    // 지어낸 점: 8월 1일 밤 11시 50분(KST)과 8월 2일 0시 10분(KST)은 다른 날
    const locations = [
      { latitudeE7: e7(36.9), longitudeE7: e7(128.3), timestamp: '2026-08-01T14:50:00Z' },
      { latitudeE7: e7(36.901), longitudeE7: e7(128.301), timestamp: '2026-08-01T14:55:00Z' },
      { latitudeE7: e7(36.902), longitudeE7: e7(128.302), timestamp: '2026-08-01T15:10:00Z' },
      { latitudeE7: e7(36.903), longitudeE7: e7(128.303), timestamp: '2026-08-02T03:00:00Z' },
    ]
    const out = parseTimeline({ locations })
    expect(out.format).toBe('records')
    expect(out.days.map((d) => [d.date, d.track.length])).toEqual([['2026-08-01', 2], ['2026-08-02', 2]])
  })

  it('30만 점짜리 큰 파일도 배열 펼치기 없이 읽는다', () => {
    const start = Date.parse('2026-01-01T00:00:00Z')
    const locations = Array.from({ length: 300000 }, (_, i) => ({
      latitudeE7: e7(36.3 + (i % 1000) * 1e-5),
      longitudeE7: e7(127.3 + (i % 777) * 1e-5),
      timestampMs: String(start + i * 60000),
    }))
    const out = parseTimeline({ locations })
    expect(out.days.length).toBeGreaterThan(200)
    expect(out.days.reduce((n, d) => n + d.track.length, 0)).toBe(300000)
  })
})
