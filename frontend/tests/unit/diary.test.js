import { describe, expect, it, vi } from 'vitest'
import { MOCHI_PORTRAIT } from '../../src/lib/mochi.js'
import { buildDiary, dayType, diaryPetId, diaryText, ga, guessHome, heroOf, loadAppSteps, monthCalendars, moodOf, petIndex, petLines, petStepDays, rang, ro, stepLevel, stepsBeyond, wa, yearReview } from '../../src/lib/diary.js'

const HOME = { lat: 36.9, lon: 128.3 }
const ms = (date, h, m = 0) => Date.parse(`${date}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+09:00`)

// lib/timeline.js의 parseTimeline이 돌려주는 하루 모양
function tday(date, { walk = 2000, at = HOME, flying = false, places = 2 } = {}) {
  const visits = Array.from({ length: places }, (_, i) => ({ start: ms(date, 8 + i * 3), end: ms(date, 10 + i * 3), lat: at.lat + i * 0.001, lon: at.lon }))
  const moves = [{ start: ms(date, 18), end: ms(date, 19), mode: 'walking', meters: walk, from: null, to: null }]
  if (flying) moves.push({ start: ms(date, 7), end: ms(date, 9), mode: 'flying', meters: 300000, from: null, to: null })
  const track = [0, 1, 2, 3].map((i) => ({ t: ms(date, 18, i * 10), lat: at.lat + i * 0.002, lon: at.lon + (i % 2) * 0.002 }))
  return { date, visits, moves, track, walkMeters: walk, hasRoute: true }
}

describe('stepLevel', () => {
  it('서버(insight_job.sql)와 같은 기준 5,000 / 7,500 / 10,000 / 12,500', () => {
    expect(stepLevel(0)).toBe('쉬는 날')
    expect(stepLevel(4759)).toBe('적게 걸은 날')
    expect([4999, 5000].map(stepLevel)).toEqual(['적게 걸은 날', '가벼운 날'])
    expect([7499, 7500].map(stepLevel)).toEqual(['가벼운 날', '보통'])
    expect([9999, 10000].map(stepLevel)).toEqual(['보통', '활발'])
    expect([12499, 12500].map(stepLevel)).toEqual(['활발', '아주 활발'])
    expect(stepLevel(null)).toBeNull()
  })
})

describe('rang', () => {
  it('받침이 있으면 이랑, 없으면 랑', () => {
    expect(rang('모찌')).toBe('모찌랑')
    expect(rang('콩')).toBe('콩이랑')
    expect(rang('호두')).toBe('호두랑')
    expect(rang('Max')).toBe('Max랑')
  })
})

describe('moodOf', () => {
  it('여행 > 많이 > 적당히 > 거의 안 걸음 > 조금 > 기본 순서로 고른다', () => {
    expect(moodOf({ trip: true, walkKm: 9, steps: 20000 })).toBe('surprised')
    expect(moodOf({ walkKm: 5, steps: null })).toBe('happy')
    expect(moodOf({ walkKm: 1, steps: 12000 })).toBe('happy')
    expect(moodOf({ walkKm: 2, steps: null })).toBe('calm')
    expect(moodOf({ walkKm: 0.1, steps: null })).toBe('sad')
    expect(moodOf({ walkKm: 1, steps: 4000 })).toBe('sleepy')
    expect(moodOf({ walkKm: 1, steps: null })).toBe('neutral')
  })
})

describe('buildDiary', () => {
  const tl = [tday('2026-08-01', { walk: 6200 }), tday('2026-08-02', { walk: 1200 }), tday('2026-08-03', { walk: 3000 }), tday('2026-08-04', { walk: 3000, at: { lat: 33.5, lon: 126.53 }, flying: true })]

  it('앱 걸음을 날짜로 맞추고, 없는 날은 null', () => {
    const days = buildDiary(tl, new Map([['2026-08-02', { steps: 4100 }]]))
    expect(days.map((d) => d.steps)).toEqual([null, 4100, null, null])
    expect(days[1].level).toBe('적게 걸은 날')
    expect(days[0].weekday).toBe('토')
    expect(days[0].weekend).toBe(true)
    expect(days[0].walkKm).toBe(6.2)
  })

  it('비행기를 탔거나 집에서 80km 넘게 떨어진 날을 여행으로 본다', () => {
    const days = buildDiary(tl)
    expect(days.map((d) => d.trip)).toEqual([false, false, false, true])
    expect(days[3].flying).toBe(true)
    expect(days[3].mood).toBe('surprised')
    const far = buildDiary([...tl.slice(0, 3), tday('2026-08-05', { at: { lat: 37.8, lon: 128.9 } })])
    expect(far[3].trip).toBe(true)
    expect(far[3].flying).toBe(false)
  })

  it('집은 가장 오래 머문 곳 근처로 추정한다', () => {
    const home = guessHome(tl)
    expect(Math.abs(home.lat - HOME.lat)).toBeLessThan(0.01)
    expect(guessHome([])).toBeNull()
  })

  it('모찌의 말은 기록에 있는 숫자만 쓴다', () => {
    const [d] = buildDiary([tl[0]], new Map([['2026-08-01', { steps: 13456 }]]))
    expect(d.lines[0]).toContain('6.2km')
    expect(d.lines.at(-1)).toContain('13,456걸음')
    const [none] = buildDiary([tl[1]])
    expect(none.steps).toBeNull()
    expect(petLines(none).at(-1)).toContain('알 수 없어')
  })

  it('불러온 걸음에 없는 날은 0걸음도 "앱을 쓰기 전"도 아니고 "알 수 없음"이다', () => {
    const app = new Map([[tl[1].date, { steps: 8000 }]])
    const ok = buildDiary(tl, app, { appStatus: 'ok' })
    expect(ok.map((d) => d.stepState)).toEqual(['unknown', 'ok', 'unknown', 'unknown'])
    expect(ok.map((d) => d.steps)).toEqual([null, 8000, null, null])
    for (const d of [ok[0], ok[2]]) {
      expect(d.lines.at(-1)).toContain('알 수 없어')
      expect(d.lines.join(' ')).not.toMatch(/쓰기 전|0걸음/)
    }
    for (const status of ['error', 'loading', 'off']) {
      const days = buildDiary(tl, new Map(), { appStatus: status })
      expect(days.every((d) => d.stepState === status)).toBe(true)
      expect(days.some((d) => d.lines.join(' ').includes('쓰기 전'))).toBe(false)
    }
    expect(buildDiary(tl, new Map(), { appStatus: 'error' })[0].lines.at(-1)).toContain('불러오지 못했어')
  })
})

describe('petIndex · 날짜별 펫', () => {
  const res = {
    status: 'ok',
    companion_id: 'haru',
    pets: [{ id: 'mochi', name: '모찌', owned: true, portrait: 'p1' }, { id: 'haru', name: '하루', owned: true, portrait: 'p2' }, { id: 'dino', name: null, owned: false, portrait: null }, null],
    days: { '2026-08-01': 'haru', '2026-08-02': 'mochi', '2026-08-03': 'ghost', '2026-08-04': 7 },
  }
  it('응답을 정리하고 이상한 값은 버린다', () => {
    const p = petIndex(res)
    expect(p.list.map((x) => x.id)).toEqual(['mochi', 'haru', 'dino'])
    expect(p.companionId).toBe('haru')
    expect([...p.days.keys()]).toEqual(['2026-08-01', '2026-08-02', '2026-08-03'])
    expect(petIndex(null)).toMatchObject({ list: [], companionId: null })
  })
  it('그날 같이 걸은 펫을 붙이고, 펫마다 함께 걸은 날을 센다', () => {
    const days = buildDiary([tday('2026-08-01'), tday('2026-08-02'), tday('2026-08-03'), tday('2026-08-05')], new Map(), { pets: petIndex(res) })
    expect(days.map((d) => d.pet.name)).toEqual(['하루', '모찌', 'ghost', '하루'])
    expect(days.map((d) => d.pet.assumed)).toEqual([false, false, false, true]) // 기록이 없는 날은 일기 주인공(기본: 앱 짝꿍)으로 대신
    expect(days[0].pet.portrait).toBe('p2')
    expect(days[3].pet.portrait).toBe('p2')
    // 대신 세운 펫은 같이 걸은 날로 세지 않는다
    expect(yearReview(days).petDays).toEqual({ haru: 1, mochi: 1, ghost: 1 })
    // 펫 정보를 못 받아도 모찌가 선다
    expect(buildDiary([tday('2026-08-01')]).map((d) => d.pet)).toEqual([{ id: 'mochi', name: '모찌', portrait: MOCHI_PORTRAIT, assumed: true }])
  })

  it('모찌도 다른 펫처럼 서버 그림을 쓰고, 그림이 없는 펫만 앱 모찌 그림으로 채운다', () => {
    const p = petIndex(res)
    expect(heroOf(p, 'mochi')).toEqual({ id: 'mochi', name: '모찌', portrait: 'p1' })
    expect(heroOf(p, null)).toEqual({ id: 'haru', name: '하루', portrait: 'p2' })
    expect(heroOf(null)).toEqual({ id: 'mochi', name: '모찌', portrait: MOCHI_PORTRAIT })
    expect(p.byId.get('dino').portrait).toBe(MOCHI_PORTRAIT)
    const days = buildDiary([tday('2026-08-02'), tday('2026-08-03')], new Map(), { pets: p })
    expect(days.map((d) => d.pet.portrait)).toEqual(['p1', MOCHI_PORTRAIT]) // 8/3은 목록에 없는 펫
  })

  it('일기 주인공: 고른 펫(가진 펫만) → 앱 짝꿍 → 모찌. 기록이 있는 날은 그대로', () => {
    const p = petIndex(res)
    expect(diaryPetId(p, 'mochi')).toBe('mochi')
    expect(diaryPetId(p, 'dino')).toBe('haru') // 안 가진 펫은 고를 수 없다
    expect(diaryPetId(p, null)).toBe('haru')
    expect(diaryPetId(petIndex({ ...res, companion_id: null }), null)).toBe('mochi')
    expect(diaryPetId(null, 'haru')).toBe('mochi')
    const days = buildDiary([tday('2026-08-01'), tday('2026-08-05')], new Map(), { pets: p, chosenPet: 'mochi' })
    expect(days.map((d) => [d.pet.name, d.pet.assumed])).toEqual([['하루', false], ['모찌', true]])
  })

  it('이름 뒤 조사: 와/과 · 가/이가', () => {
    expect([wa('모찌'), wa('요피'), wa('콩'), wa('Max')]).toEqual(['모찌와', '요피와', '콩과', 'Max와'])
    expect([ga('호두'), ga('콩')]).toEqual(['호두가', '콩이가'])
  })
})

describe('loadAppSteps', () => {
  it('날짜 범위만 보내고(위치 없음) 쪽을 넘기며 모은다', async () => {
    const page1 = Array.from({ length: 30 }, (_, i) => ({ date: `2026-08-${String(31 - i).padStart(2, '0')}`, steps: 1000 + i }))
    const search = vi.fn(async (q) => (q.page === 1 ? { items: page1, total: 32 } : { items: [{ date: '2026-07-31', steps: 7 }, { date: '2026-07-30', steps: 8 }], total: 32 }))
    const out = await loadAppSteps(['2026-08-10', '2026-07-30', '2026-08-31'], search)
    expect(search).toHaveBeenCalledTimes(2)
    expect(Object.keys(search.mock.calls[0][0]).sort()).toEqual(['date_from', 'date_to', 'page', 'size', 'sort'])
    expect(search.mock.calls[0][0]).toMatchObject({ date_from: '2026-07-30', date_to: '2026-08-31', size: 30 })
    expect(out.size).toBe(32)
    expect(out.get('2026-07-30')).toEqual({ steps: 8 })
  })

  it('걸음 값이 없는 줄을 0걸음으로 채우지 않는다', async () => {
    const search = async () => ({ items: [{ date: '2026-08-02', steps: null }, { date: '2026-08-01', steps: 0 }], total: 2 })
    const out = await loadAppSteps(['2026-08-01', '2026-08-02'], search)
    expect([...out]).toEqual([['2026-08-01', { steps: 0 }]])
  })

  // 지어낸 걸음 90일치(최신순 30줄씩 3쪽)
  const all = Array.from({ length: 90 }, (_, i) => new Date(Date.parse('2026-08-31T00:00:00Z') - i * 86400000).toISOString().slice(0, 10))
  const pageOf = (q) => ({ items: all.slice((q.page - 1) * 30, q.page * 30).map((date) => ({ date, steps: 5000 })), total: 90 })
  const failAt = (page, error) => vi.fn(async (q) => { if (q.page === page) throw error; return pageOf(q) })
  const timeout = Object.assign(new Error('늦음'), { status: 0, code: 'timeout' })

  it('받는 도중에 실패하면 이미 받은 쪽은 쓰고, 못 받은 날은 partialBefore로 알 수 없음이 된다', async () => {
    const out = await loadAppSteps([all.at(-1), all[0]], failAt(2, timeout))
    expect(out.size).toBe(30)
    expect(out.partialBefore).toBe(all[29])
    const built = buildDiary([tday(all[60]), tday(all[0])], out, { home: HOME })
    expect(built.map((d) => d.stepState)).toEqual(['unknown', 'ok'])
  })

  it('첫 쪽부터 실패하거나 404 · 401 · 429면 던진다', async () => {
    await expect(loadAppSteps([all.at(-1), all[0]], failAt(1, timeout))).rejects.toBe(timeout)
    for (const status of [404, 401, 429]) {
      await expect(loadAppSteps([all.at(-1), all[0]], failAt(2, Object.assign(new Error('x'), { status }))), status).rejects.toMatchObject({ status })
    }
  })

  it('날짜가 없으면 부르지 않는다', async () => {
    const search = vi.fn()
    expect((await loadAppSteps([], search)).size).toBe(0)
    expect(search).not.toHaveBeenCalled()
  })
})

describe('yearReview · monthCalendars', () => {
  const days = buildDiary(
    [tday('2026-07-30', { walk: 1000 }), tday('2026-07-31', { walk: 5000 }), tday('2026-08-01', { walk: 2500 }), tday('2026-08-05', { walk: 0 })],
    new Map([['2026-07-31', { steps: 15000 }], ['2026-08-01', { steps: 6000 }]]),
  )
  const r = yearReview(days)

  it('합계 · 최고 · 달 · 이어 쓴 날', () => {
    expect(r.days).toBe(4)
    expect(r.totalKm).toBe(8.5)
    expect(r.walkDays).toBe(3)
    expect(r.bestDay.date).toBe('2026-07-31')
    expect(r.bestSteps.date).toBe('2026-07-31')
    expect(r.totalSteps).toBe(21000)
    expect(r.stepDays).toBe(2)
    expect(r.months.map((m) => [m.month, m.km, m.days])).toEqual([['2026-07', 6, 2], ['2026-08', 2.5, 2]])
    expect(r.topMonth.month).toBe('2026-07')
    expect(r.streak).toBe(3)
    expect(r.topDays.map((d) => d.date)).toEqual(['2026-07-31', '2026-08-01', '2026-07-30'])
    expect(r.modes[0]).toEqual({ mode: 'walking', minutes: 240 })
    expect(yearReview([])).toBeNull()
  })

  it('달력은 1일의 요일만큼 비우고, 걸은 거리로 진하기를 정한다', () => {
    const cals = monthCalendars(days)
    expect(cals.map((c) => c.month)).toEqual(['2026-07', '2026-08'])
    expect(cals[0].lead).toBe(3) // 2026-07-01은 수요일
    expect(cals[0].cells).toHaveLength(31)
    const tone = (c, day) => c.cells[day - 1].tone
    expect(tone(cals[0], 31)).toBe(4)
    expect(tone(cals[1], 1)).toBe(3)
    expect(tone(cals[1], 5)).toBe(1)
    expect(tone(cals[1], 2)).toBe(0)
  })
})

describe('tripLabel', () => {
  it('해외면 비행기를 탄 날이 아니어도 ✈, 국내는 비행기를 탄 날만 ✈', async () => {
    const { tripLabel } = await import('../../src/lib/diary.js')
    expect(tripLabel({ flying: true, place: { name: '오사카', country: '일본' } })).toBe('✈ 오사카')
    expect(tripLabel({ flying: false, place: { name: '교토', country: '일본' } })).toBe('✈ 교토')
    expect(tripLabel({ flying: false, place: { name: '서울', country: '한국' } })).toBe('서울')
    expect(tripLabel({ flying: true, place: { name: '제주', country: '한국' } })).toBe('✈ 제주')
    expect(tripLabel({ flying: false, place: null })).toBe('먼 곳')
  })
})

describe('앱 걸음: 다 못 받은 날 · 기록 없는 계정', () => {
  it('내 펫 응답의 steps를 날짜별 걸음으로 읽고, 응답이 ok가 아니거나 steps가 없으면 못 받은 것(null)으로 본다', () => {
    const got = petStepDays({ status: 'ok', steps: { '2026-08-01': 1200, '2026-08-02': 0, '2026-08-03': '9', x: 5 } })
    expect([...got]).toEqual([['2026-08-01', { steps: 1200 }]])
    expect(petStepDays({ status: 'ok', steps: {} }).size).toBe(0)
    expect(petStepDays({ status: 'ok' })).toBeNull()
    expect(petStepDays({ status: 'unavailable', steps: {} })).toBeNull()
    expect(petStepDays(null)).toBeNull()
  })

  it('긴 기간은 total만큼 받고, 요청 한도로 다 못 받았으면 오래된 날을 "알 수 없음"으로 둔다', async () => {
    // 지어낸 걸음: 매일 한 줄. 최신순으로 30줄씩
    const all = Array.from({ length: 700 }, (_, i) => new Date(Date.parse('2026-12-01T00:00:00Z') - i * 86400000).toISOString().slice(0, 10))
    const search = vi.fn(async (q) => {
      const rows = all.filter((d) => d >= q.date_from && d <= q.date_to)
      return { items: rows.slice((q.page - 1) * q.size, q.page * q.size).map((date) => ({ date, steps: 5000 })), total: rows.length }
    })
    const full = await loadAppSteps([all.at(-1), all[0]], search)
    expect(full.size).toBe(700) // 예전 20쪽(600일) 제한이 없다
    expect(full.partialBefore).toBeNull()
    search.mockClear()
    const part = await loadAppSteps([all.at(-1), all[0]], search, { maxRequests: 3 })
    expect(search).toHaveBeenCalledTimes(3)
    expect(part.size).toBe(90)
    expect(part.partialBefore).toBe(all[89])
    const old = all.at(-1)
    const built = buildDiary([tday(old), tday(all[0])], part, { home: HOME })
    expect(built[0].stepState).toBe('unknown')
    expect(petLines(built[0]).at(-1)).toContain('알 수 없어')
    expect(petLines(built[0]).join(' ')).not.toContain('쓰기 전')
  })

  it('서버가 기록 없음(empty)이면 오류가 아니라 "앱 기록이 없어요"', () => {
    const built = buildDiary([tday('2026-08-01')], new Map(), { home: HOME, appStatus: 'empty' })
    expect(built[0].stepState).toBe('empty')
    expect(petLines(built[0]).at(-1)).toContain('앱 기록이 없어요')
  })
})

describe('집으로 추정한 곳의 이름', () => {
  it('집 · 회사 표시가 없어도 추정한 집(가장 오래 머문 약 1km 칸) 안의 방문 이름은 쓰지 않는다', () => {
    // 지어낸 이름: 집 칸에 '우리아파트 101동', 먼 곳에 '바닷가 카페'
    const homeDay = tday('2026-08-01')
    homeDay.visits[0] = { ...homeDay.visits[0], end: ms('2026-08-01', 23), name: '우리아파트 101동' }
    const trip = tday('2026-08-02', { at: { lat: 35.16, lon: 129.16 } })
    trip.visits[0] = { ...trip.visits[0], name: '바닷가 카페' }
    const home = guessHome([homeDay, trip])
    expect(home.cell).toBe('3690,12830')
    const built = buildDiary([homeDay, trip], new Map(), { home })
    expect(JSON.stringify(built[0])).not.toContain('우리아파트')
    expect(built[0].visits[0]).toMatchObject({ name: null, place: 'home' })
    expect(built[1].visits[0].name).toBe('바닷가 카페')
  })

  it('머문 곳이 없으면 집을 찾지 못한다(null)', () => {
    expect(guessHome([{ ...tday('2026-08-01'), visits: [] }])).toBeNull()
  })
})

describe('오늘의 일기(diaryText)', () => {
  // 지어낸 하루(실제 기록 아님)
  const T = (date, h, m = 0) => Date.parse(`${date}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+09:00`)
  const mk = (date, o = {}) => ({ date, weekday: '토', weekend: true, walkKm: 2.4, walkMeters: 2400, visits: [], moves: [], modes: {}, trip: false, flying: false, place: null, steps: null, pet: null, ...o })
  const walkAt = (date, h, meters) => [{ mode: 'walking', meters, start: T(date, h), end: T(date, h, 40) }]
  const KINDS = /카페|공원|식당|가게|역|숙소|공항|회사/
  const sample = (date) => ({
    fly: mk(date, { walkKm: 15.9, flying: true, trip: true, place: { name: '오사카' }, moves: walkAt(date, 13, 7000), modes: { flying: 120 } }),
    trip: mk(date, { walkKm: 6.1, trip: true, place: { name: '강릉' }, moves: walkAt(date, 11, 3000) }),
    ride: mk(date, { walkKm: 1.1, moves: walkAt(date, 9, 900), modes: { transit: 130 } }),
    long: mk(date, { walkKm: 9.1, moves: walkAt(date, 10, 6000) }),
    night: mk(date, { weekday: '수', weekend: false, walkKm: 2.6, moves: walkAt(date, 21, 2600) }),
    short: mk(date, { weekday: '화', weekend: false, walkKm: 0.2 }),
    weekend: mk(date, { moves: walkAt(date, 14, 2400) }),
    weekday: mk(date, { weekday: '화', weekend: false, moves: walkAt(date, 8, 1800) }),
  })

  it('같은 날은 늘 같은 글, 날의 성격을 맞게 고르고 2~6줄', () => {
    for (const [type, d] of Object.entries(sample('2026-08-12'))) {
      expect(dayType(d), type).toBe(type)
      expect(diaryText(d)).toEqual(diaryText({ ...d }))
      const n = diaryText(d).length
      expect(n >= 2 && n <= 6, `${type} ${n}줄`).toBe(true)
    }
  })

  it('날의 성격마다 여는 문장이 다르고, 같은 성격도 날마다 틀이 3개 넘게 돈다', () => {
    const firsts = Object.values(sample('2026-08-12')).map((d) => diaryText(d)[0])
    expect(new Set(firsts).size).toBe(firsts.length)
    for (const type of Object.keys(sample('2026-08-01'))) {
      const seen = new Set()
      for (let i = 1; i <= 28; i += 1) seen.add(diaryText(sample(`2026-08-${String(i).padStart(2, '0')}`)[type])[0].replace(/[\d.]+km/g, 'Nkm'))
      expect(seen.size, type).toBeGreaterThanOrEqual(3)
    }
    expect(diaryText(sample('2026-08-12').fly)[0]).toMatch(/비행기|하늘길/)
    expect(diaryText(sample('2026-08-12').fly).join(' ')).not.toMatch(/비행기 \d/) // 비행기를 두 번 말하지 않는다
  })

  it('지어내지 않는다: 들른 곳 · 펫 · 장소 종류는 기록에 있을 때만', () => {
    // 방문 0 · 펫 기록 없음(주인공이 대신 선 날)
    const none = mk('2026-08-08', { moves: walkAt('2026-08-08', 14, 2400), pet: { id: 'yopi', name: '요피', assumed: true } })
    const t0 = diaryText(none).join(' ')
    expect(t0).not.toMatch(/들렀|머물|머문/)
    expect(t0).not.toContain('요피')
    // 실제로 같이 걸은 펫
    expect(diaryText({ ...none, pet: { id: 'yopi', name: '요피', assumed: false } }).join(' ')).toContain('요피')
    // 이름 · 종류 모르는 곳: 몇 곳인지만, 종류 낱말 없음
    const unknown = { ...none, visits: [{ start: T('2026-08-08', 15), end: T('2026-08-08', 15, 50), name: null }, { start: T('2026-08-08', 16), end: T('2026-08-08', 16, 10), name: null }] }
    const t1 = diaryText(unknown).join(' ')
    expect(t1).toContain('2곳')
    expect(t1).not.toMatch(KINDS)
    // 파일의 이름은 그대로, 종류만 알면 종류 이름
    expect(diaryText({ ...none, visits: [{ start: T('2026-08-08', 15), end: T('2026-08-08', 15, 50), name: '시청 앞 빵집' }] }).join(' ')).toContain('시청 앞 빵집')
    expect(diaryText({ ...none, visits: [{ start: T('2026-08-08', 15), end: T('2026-08-08', 15, 50), name: null, type: 'cafe' }] }).join(' ')).toContain('카페')
    // 집 · 회사는 들른 곳으로 쓰지 않는다(집에 돌아온 시각은 기록이므로 쓸 수 있다)
    const home = diaryText({ ...none, visits: [{ start: T('2026-08-08', 15), end: T('2026-08-08', 18), name: null, place: 'home' }] }).join(' ')
    expect(home).not.toMatch(/들렀|머물|집에서/)
    expect(diaryText({ ...none, visits: [{ start: T('2026-08-08', 15), end: T('2026-08-08', 18), name: null, place: 'work' }] }).join(' ')).not.toMatch(/들렀|머물|회사/)
  })

  it('집을 나선 · 돌아온 시각은 기록 그대로, 밤을 넘겨 집에 있던 때는 밖에 있던 때로 세지 않는다', () => {
    const date = '2026-08-08'
    const d = mk(date, {
      moves: walkAt(date, 8, 2400),
      visits: [
        { start: T(date, 0, 5), end: T(date, 8), name: null, place: 'home' },
        { start: T(date, 8, 50), end: T(date, 23), name: null, place: 'home' },
      ],
    })
    const t = diaryText(d).join(' ')
    expect(t).toMatch(/아침 8시에 집을 나섰다|집을 나선 건 아침 8시/)
    expect(t).toMatch(/아침 8시 50분/)
    // 걸음이 짧은 날: 0시 5분부터 집에 있던 것 때문에 '밤부터' 같은 말이 붙지 않는다
    const short = mk(date, { walkKm: 0.3, moves: [{ mode: 'walking', meters: 300, start: T(date, 14), end: T(date, 14, 40) }], visits: [{ start: T(date, 0, 5), end: T(date, 13), name: null, place: 'home' }] })
    expect(dayType(short)).toBe('short')
    const s = diaryText(short)
    expect(s.join(' ')).not.toMatch(/밤|새벽/)
    expect(s.length).toBeGreaterThanOrEqual(2)
    // 같은 말을 되풀이하지 않는다
    expect(new Set(s).size).toBe(s.length)
  })

  it('시간대는 길 카드와 같은 이름(노을 포함), 숫자는 기록 그대로', () => {
    const eve = mk('2026-08-08', { weekday: '토', moves: walkAt('2026-08-08', 19, 1500), walkKm: 3.0 })
    expect(diaryText(eve).join(' ')).toMatch(/노을 질 무렵/)
    const t = diaryText(sample('2026-08-12').weekday).join(' ')
    expect(t).toContain('2.4km')
    expect(t).toMatch(/아침/)
  })
})

// ---- 하루 안에서 말이 맞는지(값은 모두 지어낸 것, 좌표는 공개된 도시 중심 근처) ------------------------------------

const OSAKA = { lat: 34.69, lon: 135.5 }
const KYOTO = { lat: 35.01, lon: 135.77 }
const KANSAI = { lat: 34.4347, lon: 135.244 }
const INCHEON = { lat: 37.4602, lon: 126.4407 }
const SEOUL = { lat: 37.5665, lon: 126.978 }
const stay = (date, h, end, p, extra = {}) => ({ start: ms(date, h), end: typeof end === 'number' ? ms(date, end) : ms(...end), lat: p.lat, lon: p.lon, name: null, place: null, ...extra })
const fly = (date, h, from, to) => ({ start: ms(date, h), end: ms(date, h + 2), mode: 'flying', meters: 800000, from, to })
const walkMove = (date, h, meters) => ({ start: ms(date, h), end: ms(date, h, 30), mode: 'walking', meters, from: null, to: null })
const made = (date, visits, moves = [], walk = 3000) => ({ date, visits, moves: [...moves, walkMove(date, 15, walk)], track: visits.map((v) => ({ t: v.start, lat: v.lat, lon: v.lon })), walkMeters: walk, hasRoute: true })
const one = (raw, steps = null, opts = {}) => buildDiary([raw], new Map(steps == null ? [] : [[raw.date, { steps }]]), { home: HOME, ...opts })[0]
const DATES = Array.from({ length: 28 }, (_, i) => `2026-08-${String(i + 1).padStart(2, '0')}`)
const isHome = { place: 'home' }

describe('비행기 날의 방향', () => {
  const out = (date) => made(date, [stay(date, 8, 9, INCHEON), stay(date, 14, 15, KANSAI), stay(date, 17, 21, OSAKA)], [fly(date, 11, INCHEON, KANSAI)])
  const back = (date) => made(date, [stay(date, 1, 9, KYOTO), stay(date, 11, 12, KANSAI), stay(date, 16, 17, INCHEON)], [fly(date, 13, KANSAI, INCHEON)])

  it('도착이 집에서 멀면 간 날: 내려서 머문 도시', () => {
    for (const date of DATES) {
      const d = one(out(date))
      expect([d.flyDir, d.flyCity]).toEqual(['out', '오사카'])
      expect(diaryText(d)[0]).toContain('오사카')
      expect(diaryText(d)[0]).not.toMatch(/돌아/)
      expect(d.lines[0]).toContain('오사카')
    }
  })

  it('도착이 집에 가까우면 돌아온 날: "간 날" · "멀리 왔어"라고 하지 않는다', () => {
    const seen = new Set()
    for (const date of DATES) {
      const d = one(back(date))
      expect([d.flyDir, d.flyCity]).toEqual(['back', '교토'])
      const open = diaryText(d)[0]
      seen.add(open.replace('비행기를 타고', '비행기로'))
      expect(open).toMatch(/교토에서.*(돌아온 날|돌아왔다)\./)
      expect(diaryText(d).join(' ')).not.toMatch(/에 갔다|까지|간 날/)
      expect(d.lines[0]).toMatch(/돌아왔|돌아오는/)
      expect(d.lines[0]).not.toContain('멀리')
    }
    expect(seen).toContain('교토에서 비행기로 돌아온 날.')
  })

  it('같은 날 갔다가 돌아오면 다녀온 날', () => {
    const date = '2026-08-12'
    const d = one(made(date, [stay(date, 10, 15, OSAKA)], [fly(date, 7, INCHEON, KANSAI), fly(date, 18, KANSAI, INCHEON)]))
    expect([d.flyDir, d.flyCity]).toEqual(['round', '오사카'])
    expect(diaryText(d)[0]).toMatch(/다녀/)
  })

  it('머문 기록이 없으면 그쪽 공항 이름을 쓴다', () => {
    const date = '2026-08-12'
    expect(one(made(date, [stay(date, 16, 17, INCHEON)], [fly(date, 13, KANSAI, INCHEON)])).flyCity).toBe('간사이공항')
  })

  it('집이나 좌표를 모르면 방향을 말하지 않는다', () => {
    for (const date of DATES) {
      const noPoint = one(made(date, [stay(date, 14, 15, OSAKA)], [fly(date, 11, null, null)]))
      const noHome = one(out(date), null, { home: null })
      for (const d of [noPoint, noHome]) {
        expect(d.flyDir).toBeNull()
        expect(diaryText(d)[0]).toMatch(/^(비행기를 탄 날|하늘길을 지난 날|비행기에 오른 날)\.$/)
        expect(d.lines[0]).not.toMatch(/왔어|에 갔|다녀|돌아/)
      }
    }
  })
})

describe('여행지에서 옮겨 간 날', () => {
  it('처음과 마지막에 머문 도시가 다르면 "A에서 B로 옮겨 간 날", "집을 떠나"는 쓰지 않는다', () => {
    for (const date of DATES) {
      const moved = one(made(date, [stay(date, 0, 9, OSAKA), stay(date, 13, 22, KYOTO)]))
      expect(diaryText(moved)[0]).toBe('오사카에서 교토로 옮겨 간 날.')
      const stayed = one(made(date, [stay(date, 9, 12, OSAKA), stay(date, 13, 22, OSAKA)]))
      expect(stayed.moved).toBeNull()
      expect(diaryText(stayed)[0]).not.toMatch(/집을 떠나|옮겨/)
    }
    expect(ro('서울')).toBe('서울로')
    expect(ro('양평')).toBe('양평으로')
  })

  it('집 근처에서 나갔거나 집 근처로 돌아왔으면 옮겨 간 날이 아니다', () => {
    const date = '2026-08-12'
    const near = { lat: HOME.lat + 0.05, lon: HOME.lon }
    expect(one(made(date, [stay(date, 7, 8, near), stay(date, 12, 20, OSAKA)])).moved).toBeNull()
    expect(one(made(date, [stay(date, 7, 12, OSAKA), stay(date, 20, 21, near)])).moved).toBeNull()
  })
})

describe('들른 곳 · 머문 시간', () => {
  const date = '2026-08-08'
  const shop = { lat: HOME.lat + 0.03, lon: HOME.lon }

  it('숫자 칸 · 펫 말 · 일기 글이 모두 집 · 회사를 빼고 센다', () => {
    const work = { lat: HOME.lat + 0.05, lon: HOME.lon }
    const d = one(made(date, [stay(date, 0, 9, HOME, isHome), stay(date, 9, 12, work, { place: 'work' }), stay(date, 13, 14, shop), stay(date, 16, 23, HOME)]))
    expect(d.places).toBe(1)
    expect(d.lines.join(' ')).not.toMatch(/\d곳/)
    expect(diaryText(d).join(' ')).toMatch(/한 곳/)
    const two = one(made(date, [stay(date, 0, 9, HOME, isHome), stay(date, 13, 14, shop), stay(date, 16, 18, shop)]))
    expect(two.places).toBe(2)
    expect(two.lines.join(' ')).toContain('2곳에 들렀고, 제일 오래 머문 곳에서는 2시간 있었어.') // 집에 있던 9시간이 아니다
    expect(one(made(date, [stay(date, 0, 9, HOME, isHome)])).places).toBe(0)
  })

  it('자정을 넘겨 머문 시간은 그날 24시까지만 센다', () => {
    const late = one({ ...made(date, [{ ...stay(date, 23, ['2026-08-09', 14], shop), start: ms(date, 23, 53) }], [], 0), moves: [], track: [] })
    const text = diaryText(late).join(' ')
    expect(text).not.toMatch(/14시간|밖에|머물렀다/)
    expect(text).toMatch(/한 곳에 들렀다|들른 곳이 한 곳/)
    const evening = one(made(date, [stay(date, 13, 14, shop), stay(date, 21, ['2026-08-09', 9], shop)]))
    expect(evening.lines.join(' ')).toContain('3시간 있었어')
  })
})

describe('앱 걸음과 타임라인이 크게 다를 때', () => {
  it('걸음 × 0.7m가 3km 이상이고 타임라인의 2배 이상일 때만', () => {
    expect(stepsBeyond({ steps: 5877, walkMeters: 1000 })).toBe(true)
    expect(stepsBeyond({ steps: 4286, walkMeters: 0 })).toBe(true) // 3.0002km
    expect(stepsBeyond({ steps: 4285, walkMeters: 0 })).toBe(false) // 2.9995km
    expect(stepsBeyond({ steps: 10000, walkMeters: 3500 })).toBe(true)
    expect(stepsBeyond({ steps: 10000, walkMeters: 3501 })).toBe(false)
    expect(stepsBeyond({ steps: null, walkMeters: 0 })).toBe(false)
  })

  it('일기와 펫이 둘 다 말하고, "걸은 기록이 거의 없는 날"이라고 하지 않는다', () => {
    const seen = new Set()
    for (const date of DATES) {
      const bare = one({ ...made(date, [], [], 0), moves: [] }, 5877)
      const text = diaryText(bare).join(' ')
      seen.add(diaryText(bare)[0])
      expect(text).toContain('5,877걸음')
      expect(text).toMatch(/타임라인/)
      expect(text).not.toMatch(/거의 걷지 않았다|걸은 기록이 거의 없는 날|조금만 움직였다/)
      expect(bare.lines[0]).toContain('5,877걸음')
      expect(bare.lines.join(' ')).toContain("'가벼운 날'")
      const some = one(made(date, [], [], 1000), 5877)
      expect(diaryText(some)[0]).toMatch(/1km/)
      expect(diaryText(some)[0]).toContain('5,877걸음')
      expect(diaryText(one(made(date, [], [], 4000), 5877)).join(' ')).not.toContain('타임라인')
    }
    expect(seen).toContain('타임라인에는 걷기가 거의 안 남았지만, 앱에는 5,877걸음이 남았다.')
  })

  it('여행한 날은 여는 문장은 그대로 두고 둘 다 말하는 줄을 넣는다', () => {
    const date = '2026-08-12'
    const d = one(made(date, [stay(date, 9, 20, OSAKA)], [], 1000), 9000)
    expect(diaryText(d)[0]).toContain('오사카')
    expect(diaryText(d).join(' ')).toContain('9,000걸음')
    expect(d.lines.join(' ')).toContain('9,000걸음')
  })
})

describe('일기 문장', () => {
  const shop = { lat: HOME.lat + 0.03, lon: HOME.lon }
  const many = DATES.flatMap((date) => [
    one(made(date, [stay(date, 9, 10, shop), stay(date, 12, 16, shop)], [{ start: ms(date, 16), end: ms(date, 16, 19), mode: 'vehicle', meters: 9000 }], 500)),
    one(made(date, [stay(date, 10, 13, shop)], [], 200)),
    one(made(date, [stay(date, 9, 12, SEOUL), stay(date, 13, 14, SEOUL)], [{ start: ms(date, 5), end: ms(date, 9, 6), mode: 'vehicle', meters: 150000 }], 3000)),
    one(made(date, [stay(date, 10, 13, SEOUL)], [{ start: ms(date, 7), end: ms(date, 9, 6), mode: 'transit', meters: 150000 }, { start: ms(date, 14), end: ms(date, 14, 10), mode: 'other', meters: 900 }], 3000)),
  ])
  const texts = many.map((d) => diaryText(d))
  const all = texts.flat()

  it('어색한 틀 · 소수 시간 · 사실 없는 채움 줄을 쓰지 않는다', () => {
    for (const t of all) {
      expect(t).not.toMatch(/어딘가|하루 모두|탄 것|분을 탔다|시간을 탔다|\d\.\d시간/)
      expect(t).not.toMatch(/어느 날의 기록|한 장 더|월의 일기|(봄|여름|가을|겨울)/)
    }
    expect(all).toContain('하루 동안 모두 3km를 걸었다.')
    expect(all).toContain('한 곳에서 4시간 머물렀다.')
    expect(all).toContain('가장 오래 머문 곳에서 4시간을 보냈다.')
    expect(all).toContain('서울의 한 곳에서 3시간 머물렀다.')
    expect(all).toContain('차로 19분 이동했다.')
    expect(all).toContain('차로 4시간 6분 이동했다.')
    expect(all).toContain('버스·기차로 2시간 6분, 그 밖에 10분 이동했다.')
  })

  it('쓸 사실이 적은 날은 짧게 끝낸다', () => {
    const date = '2026-08-08'
    const quiet = one({ date, visits: [stay(date, 23, ['2026-08-09', 7], HOME, isHome)], moves: [], track: [], walkMeters: 0, hasRoute: false })
    expect(diaryText(quiet)).toHaveLength(2)
    expect(diaryText(quiet)[1]).toBe('기록에는 집에 머문 시간만 남았다.')
  })
})

describe('펫 첫마디', () => {
  const shop = { lat: HOME.lat + 0.03, lon: HOME.lon }
  const firsts = (make) => new Set(DATES.map((date) => one(make(date)).lines[0].replace(/[\d.]+km/g, 'Nkm')))

  it('기분마다 4개 이상이 날짜로 돌고, 같은 날은 늘 같은 말', () => {
    for (const [name, walk] of [['happy', 7000], ['calm', 3000], ['neutral', 1000], ['sad', 0]]) {
      expect(one(made('2026-08-08', [], [], walk)).mood).toBe(name)
      expect(firsts((date) => made(date, [], [], walk)).size, name).toBeGreaterThanOrEqual(4)
    }
    const d = one(made('2026-08-08', [], [], 3000))
    expect(petLines(d)).toEqual(petLines({ ...d }))
  })

  it('여행은 도시 이름을 넣는다', () => {
    const seen = firsts((date) => made(date, [stay(date, 9, 20, OSAKA)]))
    expect(seen.size).toBeGreaterThanOrEqual(4)
    for (const t of seen) expect(t).toContain('오사카')
    expect(seen).toContain('오사카다! 냄새부터 완전 달라.')
    // 파일에 적힌 가게 이름은 도시 이름 자리에 쓰지 않는다
    expect(one(made('2026-08-08', [stay('2026-08-08', 9, 20, OSAKA, { name: '지어낸 가게' })])).lines[0]).not.toContain('지어낸 가게')
  })

  it('"여기저기"는 들른 곳이 2곳 이상일 때만 쓴다', () => {
    for (const date of DATES) {
      const d = one(made(date, [stay(date, 9, 10, shop)], [], 1000))
      expect([...d.lines, ...diaryText(d)].join(' ')).not.toContain('여기저기')
    }
    const base = { date: '2026-08-08', walkKm: 0, walkMeters: 0, mood: 'neutral', visits: [], steps: null, stepState: 'unknown' }
    expect(petLines({ ...base, places: 1 })[0]).not.toContain('여기저기')
    expect(petLines({ ...base, places: 2 })[0]).toContain('여기저기')
  })
})
