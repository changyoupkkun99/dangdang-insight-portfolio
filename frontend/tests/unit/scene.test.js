import { describe, expect, it } from 'vitest'
import { buildDiary, yearReview } from '../../src/lib/diary.js'
import {
  CAPTION_MAX, PET_DIRECTIONS, PET_POSES, SCENE_FOOT, SCENE_H, SCENE_LANDMARKS, SCENE_SLOTS, SCENE_THEMES, SCENE_W,
  checkPlacement, drawScene, petPlacement, pickScenes, sceneOf, seasonOf, seasonOfMonth,
} from '../../src/lib/scene.js'

const at = (date, h) => Date.parse(`${date}T${String(h).padStart(2, '0')}:00:00+09:00`)
function tday(date, p, { walk = 2000, hour = 17, flying = false } = {}) {
  const moves = [{ start: at(date, hour), end: at(date, hour + 1), mode: 'walking', meters: walk }]
  if (flying) moves.push({ start: at(date, 7), end: at(date, 9), mode: 'flying', meters: 300000 })
  return {
    date,
    visits: [{ start: at(date, 1), end: at(date, 9), ...p }],
    moves,
    track: [0, 1, 2].map((i) => ({ t: at(date, hour) + i * 60000, lat: p.lat + i * 0.001, lon: p.lon })),
    walkMeters: walk,
    hasRoute: true,
  }
}
const HOME = { lat: 36.9, lon: 128.3 } // 내륙 도시
const SEA = { lat: 37.806, lon: 128.905 } // 경포 근처
const JEJU = { lat: 33.5, lon: 126.53 }
const TOKYO = { lat: 35.68, lon: 139.76 }
const PLACES = {
  osaka: { lat: 34.68, lon: 135.51 },
  kyoto: { lat: 34.99, lon: 135.76 },
  fukuoka: { lat: 33.59, lon: 130.4 }, // 한국 상자 안이지만 일본
  busan: { lat: 35.159, lon: 129.16 }, // 해운대
  seoul: { lat: 37.52, lon: 126.94 },
  jamsil: { lat: 37.52, lon: 127.105 },
  far: { lat: 37.63, lon: 127.51 }, // 지역 표에 없는 산골
}

describe('sceneOf', () => {
  const [home, sea, jeju, abroad, inland] = buildDiary([
    tday('2026-07-20', HOME, { hour: 20 }),
    tday('2026-08-14', SEA),
    tday('2026-09-25', JEJU, { flying: true }),
    tday('2026-10-03', TOKYO, { flying: true }),
    tday('2026-12-01', { lat: 35.87, lon: 128.6 }), // 멀리 떨어진 내륙 도시
    tday('2026-07-21', HOME),
    tday('2026-07-22', HOME),
  ])

  it('장소: 동네 · 바닷가 · 섬 · 먼 나라 · 낯선 도시', () => {
    expect(sceneOf(home).place).toBe('park')
    expect(sceneOf(sea).place).toBe('sea')
    expect(sceneOf(jeju).place).toBe('island')
    expect(sceneOf(abroad).place).toBe('abroad')
    expect(sceneOf(inland).place).toBe('city')
  })

  it('지역에 맞는 그림과 이름', () => {
    expect(sceneOf(home)).toMatchObject({ theme: 'park', region: '동네 산책길' })
    expect(sceneOf(sea)).toMatchObject({ theme: 'sea', region: '경포' })
    expect(sceneOf(jeju)).toMatchObject({ theme: 'jeju', region: '제주' })
    expect(sceneOf(abroad)).toMatchObject({ theme: 'tokyo', region: '도쿄' })
    expect(sceneOf(inland)).toMatchObject({ theme: 'city', region: '대구' })
    const days = buildDiary([
      ...Object.entries(PLACES).map(([, p], i) => tday(`2026-08-${String(10 + i).padStart(2, '0')}`, p)),
      tday('2026-07-20', HOME), tday('2026-07-21', HOME), tday('2026-07-22', HOME),
      tday('2026-07-23', HOME), tday('2026-07-24', HOME), tday('2026-07-25', HOME), tday('2026-07-26', HOME), tday('2026-07-27', HOME),
    ])
    const got = Object.fromEntries(Object.keys(PLACES).map((k, i) => [k, [sceneOf(days[i]).theme, sceneOf(days[i]).region]]))
    expect(got).toEqual({
      osaka: ['osaka', '오사카'],
      kyoto: ['kyoto', '교토'],
      fukuoka: ['japan', '후쿠오카'],
      busan: ['busan', '해운대'],
      seoul: ['seoul', '여의도'],
      jamsil: ['jamsil', '잠실'],
      far: ['country', '양평'],
    })
    expect(sceneOf(days[0]).label).toBe('오사카 · 여름')
  })

  it('계절과 밤(저녁 6시 반 이후 걷기)', () => {
    expect(sceneOf(home)).toMatchObject({ season: 'summer', night: true })
    expect(sceneOf(sea).night).toBe(false)
    expect(sceneOf(home).label).toBe('동네 산책길 · 여름 밤')
    expect(['2026-03-01', '2026-06-01', '2026-09-01', '2026-12-01', '2026-02-28'].map((d) => seasonOf(d))).toEqual(['spring', 'summer', 'autumn', 'winter', 'winter'])
  })
})

describe('pickScenes', () => {
  it('되도록 장소가 겹치지 않게 고르고, 제일 긴 길을 걸은 날을 먼저 둔다', () => {
    const days = buildDiary([
      tday('2026-07-20', HOME, { walk: 9000 }),
      tday('2026-07-21', HOME, { walk: 8000 }),
      tday('2026-08-14', SEA, { walk: 3000 }),
      tday('2026-09-25', JEJU, { walk: 2000, flying: true }),
      tday('2026-07-22', HOME, { walk: 1000 }),
    ])
    const s = pickScenes(days, yearReview(days))
    expect(s.map((x) => [x.d.date, x.title])).toEqual([
      ['2026-07-20', '제일 긴 길을 걸은 날'],
      ['2026-09-25', '제주에서'],
      ['2026-08-14', '경포에서'],
    ])
    expect(pickScenes([], null)).toEqual([])
  })

  it('장소가 한 가지뿐이면 다른 날로 채운다', () => {
    const days = buildDiary([tday('2026-07-20', HOME, { walk: 5000 }), tday('2026-07-21', HOME, { walk: 3000, hour: 21 }), tday('2026-08-02', HOME, { walk: 4000 })])
    const s = pickScenes(days, yearReview(days))
    expect(s).toHaveLength(3)
    expect(new Set(s.map((x) => x.d.date)).size).toBe(3)
    expect(s.map((x) => x.title)).toContain('밤 산책')
  })
})

describe('drawScene', () => {
  const covers = (b, x, y) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h

  it('모든 그림 · 계절 · 낮밤이 80×56칸 안에 그려지고, 펫이 서는 줄은 땅이다', () => {
    for (const theme of SCENE_THEMES) {
      for (const season of ['spring', 'summer', 'autumn', 'winter']) {
        for (const night of [false, true]) {
          const rects = drawScene({ theme, season, night }, '2026-08-29')
          expect(rects.length).toBeGreaterThan(20)
          for (const b of rects) {
            expect(Number.isInteger(b.x) && Number.isInteger(b.y) && b.w > 0 && b.h > 0).toBe(true)
            expect(b.x + b.w <= SCENE_W && b.y + b.h <= SCENE_H).toBe(true)
            expect(typeof b.fill).toBe('string')
          }
          // 처음 두 칸은 하늘: 그 뒤에 그린 땅이 펫 발밑(가운데, SCENE_FOOT 줄)을 덮어야 한다
          expect(rects.slice(2).some((b) => covers(b, 38, SCENE_FOOT))).toBe(true)
        }
      }
    }
  })

  it('공통 대표 건물도 칸 안에 그려지고, 길 위 펫 자리는 땅이다', () => {
    for (const theme of ['city', 'sea', 'japan', 'abroad']) {
      for (const landmark of SCENE_LANDMARKS) {
        for (const night of [false, true]) {
          const plain = drawScene({ theme, season: 'summer', night }, 'lm')
          const rects = drawScene({ theme, season: 'summer', night, landmark, color: '#c0533f' }, 'lm')
          // 바다 그림은 원래 등대가 있다
          if (!(theme === 'sea' && landmark === 'lighthouse')) expect(rects, `${theme}/${landmark}`).not.toEqual(plain)
          for (const b of rects) expect(b.x >= 0 && b.y >= 0 && b.x + b.w <= SCENE_W && b.y + b.h <= SCENE_H).toBe(true)
          for (const slot of SCENE_SLOTS[theme]) expect(rects.slice(2).some((b) => covers(b, slot.x, SCENE_FOOT))).toBe(true)
        }
      }
    }
    // 목록 밖 건물 · 색은 무시
    expect(drawScene({ theme: 'city', season: 'summer', landmark: 'ufo', color: 'red' }, 'x')).toEqual(drawScene({ theme: 'city', season: 'summer' }, 'x'))
  })

  it('같은 날은 같은 그림, 모르는 그림 이름은 동네로', () => {
    const a = drawScene({ theme: 'kyoto', season: 'autumn', night: false }, '2026-08-30')
    expect(drawScene({ theme: 'kyoto', season: 'autumn', night: false }, '2026-08-30')).toEqual(a)
    expect(drawScene({ theme: 'nowhere', season: 'summer' }, 'x')).toEqual(drawScene({ theme: 'park', season: 'summer' }, 'x'))
  })
})

describe('장면 속 펫 자리', () => {
  const scene = { theme: 'osaka', season: 'summer', night: false }

  it('테마마다 길 위의 자리가 있고, 도장 칸(x 62~)과 겹치지 않는다', () => {
    for (const t of SCENE_THEMES) {
      const slots = SCENE_SLOTS[t]
      expect(slots.length).toBeGreaterThanOrEqual(2)
      for (const s of slots) {
        expect(s.x - 13).toBeGreaterThanOrEqual(0)
        expect(s.x + 13).toBeLessThan(62)
        expect(s.note).toBeTruthy()
      }
    }
  })

  it('AI 값이 목록 안이면 그대로 쓴다', () => {
    const p = petPlacement(scene, '2026-08-28', { slot: 'path_right', direction: 'left', pose: 'sit', caption: '  성이 엄청 커!  ' })
    expect(p).toEqual({ slot: 'path_right', x: 46, direction: 'left', pose: 'sit', caption: '성이 엄청 커!', from: 'ai' })
  })

  it('목록 밖이거나 이상한 값이면 버리고 시드 고정 규칙으로 놓는다', () => {
    const rule = petPlacement(scene, '2026-08-28')
    expect(rule.from).toBe('rule')
    expect(rule.caption).toBeNull()
    expect(PET_POSES).toContain(rule.pose)
    expect(PET_DIRECTIONS).toContain(rule.direction)
    // 같은 날·같은 그림은 늘 같은 자리
    expect(petPlacement(scene, '2026-08-28')).toEqual(rule)
    for (const bad of [
      { slot: 'roof', direction: 'left', pose: 'sit' },
      { slot: 'path_left', direction: 'up', pose: 'sit' },
      { slot: 'path_left', direction: 'left', pose: 'fly' },
      { slot: 'path_left', direction: 'left', pose: 'sit', caption: 'x'.repeat(CAPTION_MAX + 1) },
      { slot: 'path_left', direction: 'left', pose: 'sit', caption: 3 },
      'path_left',
      null,
    ]) {
      expect(checkPlacement('osaka', bad)).toBeNull()
      expect(petPlacement(scene, '2026-08-28', bad)).toEqual(rule)
    }
    // 밤에는 앉아서 쉰다
    expect(petPlacement({ ...scene, night: true }, '2026-08-28').pose).toBe('sit')
  })
})

describe('남반구 · 열대 계절', () => {
  it('위도가 음수면 계절을 뒤집고, 위도 20도 안(열대)이면 늘 여름', () => {
    expect(seasonOfMonth(7, 37.5)).toBe('summer')
    expect(seasonOfMonth(7, -33.9)).toBe('winter') // 시드니 쪽 7월
    expect(seasonOfMonth(12, -33.9)).toBe('summer')
    expect(seasonOfMonth(4, -33.9)).toBe('autumn')
    expect(seasonOfMonth(1, 13.7)).toBe('summer') // 열대(방콕 쪽) 1월
    expect(seasonOfMonth(1, -8.6)).toBe('summer') // 열대 남반구(발리 쪽) 1월
    for (let m = 1; m <= 12; m += 1) expect(seasonOfMonth(m, 13.7), `${m}월`).toBe('summer') // 봄 · 가을도 없다
    expect(seasonOfMonth(4, 21)).toBe('spring')
    expect(seasonOfMonth(1)).toBe('winter') // 위도를 모르면 한국 기준
  })

  it('장면도 그날 위치의 계절로 그리고, 그림은 80×56 칸 안에 있다', () => {
    const t = Date.parse('2026-07-10T10:00:00+09:00')
    const south = { date: '2026-07-10', visits: [], moves: [], walkMeters: 3000, trip: true, track: [0, 1, 2].map((i) => ({ t: t + i * 60000, lat: -33.86 + i * 0.001, lon: 151.21 })) }
    const sc = sceneOf(south)
    expect(sc.season).toBe('winter')
    for (const b of drawScene(sc, south.date)) expect(b.x >= 0 && b.y >= 0 && b.x + b.w <= 80 && b.y + b.h <= 56).toBe(true)
  })
})

describe('동네 산책길(종류 모름) 장면 글귀', () => {
  it('AI 글귀가 공원 · 카페 같은 종류를 말하면 글귀만 버리고, 종류를 아는 장면은 그대로', async () => {
    const { mentionsKind } = await import('../../src/lib/visitIcons.js')
    expect(mentionsKind('공원 산책 좋아')).toBe(true)
    expect(mentionsKind('산책 좋아!')).toBe(false)
    const park = { place: 'park', theme: 'park', season: 'summer', night: false }
    const slot = petPlacement(park, 'x').slot
    expect(petPlacement(park, 'x', { slot, direction: 'left', pose: 'sit', caption: '공원 냄새 좋아' }).caption).toBe(null)
    expect(petPlacement(park, 'x', { slot, direction: 'left', pose: 'sit', caption: '바람 좋다' }).caption).toBe('바람 좋다')
    const sea = { place: 'sea', theme: 'sea', season: 'summer', night: false }
    const seaSlot = petPlacement(sea, 'x').slot
    expect(petPlacement(sea, 'x', { slot: seaSlot, direction: 'left', pose: 'sit', caption: '파도 소리 좋아' }).caption).toBe('파도 소리 좋아')
  })
})
