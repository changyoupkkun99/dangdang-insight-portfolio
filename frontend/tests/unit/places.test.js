import { describe, expect, it } from 'vitest'
import { AROUND_KM, CITIES, KINDS, LANDMARKS, NEAR_KM, STAY_KM, cityLabel, citiesInText, dayPlace, lookupCity, nearestStay, stayPlace, stayedAt } from '../../src/lib/places.js'

// 좌표는 모두 도시 중심·유명한 공개 장소의 대략값이다. 실제 사용자의 위치를 넣지 않는다.
const DAEJEON = { lat: 36.3504, lon: 127.3845 }
const OSAKA = { lat: 34.6937, lon: 135.5023 }
const at = (date, h) => Date.parse(`${date}T${String(h).padStart(2, '0')}:00:00+09:00`)
const visit = (p, h, extra = {}) => ({ start: at('2026-08-28', h), end: at('2026-08-28', h + 1), lat: p.lat, lon: p.lon, name: null, place: null, ...extra })

describe('도시 표', () => {
  it('150~300곳이고, 칸마다 정해진 목록 안의 값만 쓴다', () => {
    expect(CITIES.length).toBeGreaterThanOrEqual(150)
    expect(CITIES.length).toBeLessThanOrEqual(300)
    for (const c of CITIES) {
      expect(c.name, JSON.stringify(c)).toBeTruthy()
      expect(KINDS).toContain(c.kind)
      if (c.landmark) expect(LANDMARKS).toContain(c.landmark)
      expect(c.color).toMatch(/^#[0-9a-f]{6}$/i)
      expect(Math.abs(c.lat)).toBeLessThanOrEqual(90)
      expect(Math.abs(c.lon)).toBeLessThanOrEqual(180)
    }
    // 같은 이름은 한 번만
    expect(new Set(CITIES.map((c) => c.name)).size).toBe(CITIES.length)
  })
})

describe('도시 이름 규칙', () => {
  it(`${STAY_KM}km 안은 도시 이름, ${AROUND_KM}km 안은 "근처", 더 멀면 나라와 집에서 거리`, () => {
    expect(cityLabel(OSAKA)).toBe('오사카')
    // 오사카 중심에서 약 50km 떨어진 바다 위 지점(표의 다른 도시보다 오사카가 가깝다)
    const nearOsaka = { lat: 34.3, lon: 135.2 }
    expect(lookupCity(nearOsaka).km).toBeGreaterThan(NEAR_KM)
    expect(cityLabel(nearOsaka)).toMatch(/ 근처$/)
    // 남태평양 한가운데: 표의 어느 도시와도 150km 넘게 떨어짐
    const ocean = { lat: -30, lon: -140 }
    expect(cityLabel(ocean, DAEJEON)).toMatch(/^.+ · [\d,]+km$/)
    expect(cityLabel(null)).toBeNull()
  })

  it('좁은 곳(반경 안)은 도시보다 먼저 쓴다', () => {
    expect(cityLabel({ lat: 37.5133, lon: 127.1028 })).toBe('잠실')
    expect(cityLabel({ lat: 35.1587, lon: 129.1604 })).toBe('해운대')
  })
})

describe('dayPlace', () => {
  it('파일의 이름이 먼저, 없으면 표의 도시, 멀리 간 날은 집에서 가장 먼 곳 기준', () => {
    const day = { date: '2026-08-28', visits: [visit(DAEJEON, 1, { place: 'home' }), visit(OSAKA, 10)], track: [] }
    expect(dayPlace(day, DAEJEON)).toMatchObject({ name: '오사카', fromFile: false, city: '오사카', country: '일본', kind: 'japan', landmark: 'osaka_castle' })
    day.visits[1].name = '오사카성 공원'
    expect(dayPlace(day, DAEJEON)).toMatchObject({ name: '오사카성 공원', fromFile: true, city: '오사카' })
  })

  it('집·회사 방문은 이름으로 쓰지 않고, 위치가 없으면 null', () => {
    const day = { date: '2026-08-28', visits: [visit(DAEJEON, 1, { place: 'home', name: null })], track: [] }
    expect(dayPlace(day, DAEJEON).fromFile).toBe(false)
    expect(dayPlace({ date: '2026-08-28', visits: [], track: [] }, DAEJEON)).toBeNull()
  })
})

describe('질문 속 장소', () => {
  it('글 속의 도시 이름을 찾는다', () => {
    expect(citiesInText('가평은?').map((c) => c.name)).toEqual(['가평'])
    expect(citiesInText('오사카 갔던 날').map((c) => c.name)).toEqual(['오사카'])
    expect(citiesInText('오늘 뭐 했어?')).toEqual([])
    // 낱말 안에 든 이름은 도시가 아니다
    expect(citiesInText('테니스 친 날')).toEqual([])
    expect(citiesInText('부산역 갔던 날').map((c) => c.name)).toEqual(['부산'])
    expect(citiesInText('수원시에서').map((c) => c.name)).toEqual(['수원'])
    // 흔한 낱말과 같은 이름은 표시해 둔다
    expect(citiesInText('다른 나라 간 날')[0]).toMatchObject({ name: '나라', ambiguous: true })
    expect(citiesInText('오사카 갔던 날')[0].ambiguous).toBe(false)
  })
})

describe('머문 곳의 이름은 하나', () => {
  const by = (name) => CITIES.find((c) => c.name === name)
  const at = (name) => ({ visits: [visit(by(name), 10)], track: [] })

  it('좁은 곳 반경 안이면 그 이름, 아니면 20km 안의 가장 가까운 도시, 더 멀면 이름 없음', () => {
    expect(stayPlace(by('잠실')).name).toBe('잠실')
    expect(stayPlace(OSAKA).name).toBe('오사카')
    // 바다 위: 가장 가까운 도시는 있어도 20km 밖
    const sea = { lat: 34.3, lon: 135.2 }
    expect(lookupCity(sea).km).toBeGreaterThan(STAY_KM)
    expect(stayPlace(sea)).toBeNull()
    expect(stayPlace(null)).toBeNull()
    // 간사이공항은 고베가 아니다
    expect(stayPlace({ lat: 34.4347, lon: 135.244 }).name).toBe('간사이공항')
  })

  it('물어본 이름과 같거나 그 도시에 속하면 간 날이다', () => {
    const inCity = {
      서울: ['서울', '잠실', '여의도', '남산', '경복궁', '북촌 한옥마을', '김포공항'], 인천: ['인천', '인천공항'], 부산: ['해운대', '광안리'],
      강릉: ['경포'], 제주: ['서귀포', '성산', '한라산'], 전주: ['전주 한옥마을'], 오사카: ['간사이공항'],
    }
    for (const [city, spots] of Object.entries(inCity)) for (const s of spots) expect(stayedAt(at(s), city), `${s} → ${city}`).toBe(s)
    expect(stayedAt(at('서울'), '잠실')).toBeNull() // 거꾸로는 아니다
    expect(stayedAt({ visits: [visit(by('잠실'), 9), visit(by('서울'), 12)] }, '서울')).toBe('서울')
  })

  it('30km 안에 머물렀어도 다른 도시면 간 날이 아니고, 가장 가까운 곳으로만 알려 준다', () => {
    const suwon = by('수원')
    expect(stayedAt(at('안양'), '수원')).toBeNull()
    expect(nearestStay(at('안양'), suwon)).toMatchObject({ name: '안양' })
    expect(nearestStay(at('안양'), suwon).km).toBeLessThan(NEAR_KM)
    expect(nearestStay(at('대전'), suwon)).toBeNull()
    expect(nearestStay({ visits: [visit({ lat: 34.47, lon: 135.1 }, 9)] }, by('고베')).name).toBeNull() // 어느 도시에도 속하지 않는 바다
  })
})
