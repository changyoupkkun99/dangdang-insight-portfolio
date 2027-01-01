import { describe, expect, it } from 'vitest'
import { buildDiary, yearReview } from '../../src/lib/diary.js'
import { cityName, namesMap, placeCells, placementsByDate, poseRequest, safeName } from '../../src/lib/diaryAi.js'
import { CITIES, cellOf, needsAiName, withAiName } from '../../src/lib/places.js'
import { pickScenes } from '../../src/lib/scene.js'

// 지어낸 시험 일기: 집(대전 근처) 5일 + 도시 표에 없는 먼 곳(호주 한가운데) 하루 + 표에 있는 오사카 하루
const HOME = { lat: 36.9, lon: 128.3 }
const FAR = { lat: -25.34, lon: 131.03 }
const OSAKA = { lat: 34.69, lon: 135.5 }
const ms = (date, h, m = 0) => Date.parse(`${date}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+09:00`)
function tday(date, { walk = 2000, at = HOME, hour = 10, name = null } = {}) {
  const visits = [0, 1].map((i) => ({ start: ms(date, 8 + i * 3), end: ms(date, 10 + i * 3), lat: at.lat + i * 0.001, lon: at.lon, name: i === 0 ? name : null }))
  const moves = [{ start: ms(date, hour), end: ms(date, hour + 1), mode: 'walking', meters: walk, from: null, to: null }]
  const track = [0, 1, 2, 3].map((i) => ({ t: ms(date, hour, i * 10), lat: at.lat + i * 0.002, lon: at.lon + (i % 2) * 0.002 }))
  return { date, visits, moves, track, walkMeters: walk, hasRoute: true }
}
const TIMELINE = [
  tday('2026-08-01'), tday('2026-08-02', { walk: 3000 }), tday('2026-08-03'), tday('2026-08-04'), tday('2026-08-05', { hour: 20 }),
  tday('2026-08-20', { at: FAR, walk: 9000 }),
  tday('2026-08-29', { at: OSAKA, walk: 15900, name: '도톤보리 카페' }),
]
const days = buildDiary(TIMELINE, new Map(), { home: HOME })
const DATE_LIKE = /20\d\d-\d\d-\d\d|\d+월\s*\d+일|\((월|화|수|목|금|토|일)\)/

describe('칸 이름(선택 동의)', () => {
  it('표로 이름을 못 붙인 먼 곳만, 약 10km 칸으로 뭉개서 보낸다', () => {
    const far = days.find((d) => d.date === '2026-08-20')
    expect(far.place.km).toBeGreaterThan(30)
    expect(needsAiName(far.place, HOME)).toBe(true)
    expect(needsAiName(days[0].place, HOME)).toBe(false) // 집 근처
    expect(needsAiName(days.at(-1).place, HOME)).toBe(false) // 파일에 이름이 있는 날
    expect(placeCells(days, HOME)).toEqual([{ lat: -25.3, lon: 131 }])
    expect(cellOf({ lat: -0.04, lon: 0.04 })).toEqual({ lat: 0, lon: 0 })
  })

  it('집을 추정하지 못했으면(home이 null) 어떤 칸도 보내지 않는다', () => {
    const noHome = buildDiary(TIMELINE, new Map(), { home: null })
    expect(placeCells(noHome, null)).toEqual([])
    expect(needsAiName(days.find((d) => d.date === '2026-08-20').place, null)).toBe(false)
  })

  it('받은 이름은 목록 안의 kind일 때만 쓰고, 그날 장소를 바꾼다', () => {
    const names = namesMap({
      names: [
        { lat: -25.3, lon: 131, name: '울루루', country: '호주', kind: 'mountain' },
        { lat: 1, lon: 1, name: '아무데', country: 'x', kind: 'moon' },
        { lat: 2, lon: 2, name: '가'.repeat(21), country: 'x', kind: 'city' },
      ],
    })
    expect([...names.keys()]).toEqual(['-25.3,131.0'])
    const named = buildDiary(TIMELINE, new Map(), { home: HOME, aiNames: names })
    const far = named.find((d) => d.date === '2026-08-20')
    expect(far.place).toMatchObject({ name: '울루루', country: '호주', kind: 'mountain', fromAi: true })
    expect(cityName(far)).toBe('울루루')
    expect(named[0].place.fromAi).toBeUndefined()
    expect(withAiName(days[0].place, names, HOME)).toBe(days[0].place)
  })
})

describe('장면 속 펫 자리(선택 동의)', () => {
  it('날짜 대신 s0… 이름표, 장소는 도시 수준 이름만 보낸다', () => {
    const scenes = pickScenes(days, yearReview(days))
    const { scenes: sent, keys } = poseRequest(scenes)
    expect(sent.map((s) => s.key)).toEqual(['s0', 's1', 's2'].slice(0, sent.length))
    expect(JSON.stringify(sent)).not.toMatch(DATE_LIKE)
    expect(JSON.stringify(sent)).not.toContain('도톤보리')
    expect(sent.find((s) => keys.get(s.key) === '2026-08-29')?.place).toBe('오사카')
    const res = { placements: { s0: { slot: 'path_left', direction: 'left', pose: 'sit', caption: '와!' }, s9: { slot: 'path_left' } } }
    expect(placementsByDate(res, keys)).toEqual({ [keys.get('s0')]: res.placements.s0 })
  })
})

describe('AI로 보내는 장소 이름은 도시까지만', () => {
  // 표에 있는 곳의 중심(공개 값)에 머문 지어낸 날들
  const by = (name) => { const { lat, lon } = CITIES.find((c) => c.name === name); return { lat, lon } }
  const spots = { '2026-08-10': '남산', '2026-08-11': '잠실', '2026-08-12': '해운대' }
  const list = buildDiary([...TIMELINE.slice(0, 5), ...Object.entries(spots).map(([date, name], i) => tday(date, { at: by(name), walk: 9000 - i * 1000 }))], new Map(), { home: HOME })
  const ctx = { days: list, review: yearReview(list) }
  const SPOT = /남산|잠실|해운대/

  it('펫 자리 요청의 place', () => {
    const { scenes } = poseRequest(pickScenes(list, ctx.review))
    expect(scenes.map((s) => s.place)).toContain('서울')
    expect(JSON.stringify(scenes)).not.toMatch(SPOT)
  })
})

describe('보내도 되는 이름', () => {
  it('날짜 · 요일 · 좌표 모양이 섞인 이름은 보내지 않는다', () => {
    for (const bad of ['2026-08-30', '8월 29일', '토요일', '37.123456', '', null]) expect(safeName(bad), String(bad)).toBeNull()
    expect(safeName(' 호두 ')).toBe('호두')
  })
})
