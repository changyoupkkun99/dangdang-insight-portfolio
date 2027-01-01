import { describe, expect, it } from 'vitest'
import { buildDiary, diaryText, eul, ga, guna, mergeDays, monthCalendars, neun, nicknameOf, petHours, rang, sourceStrip, wa, walkRuns, ya, yearReview } from '../../src/lib/diary.js'
import { suggestionsFor } from '../../src/lib/petAsk.js'
import { appRecords, diaryOf, googleDay, hoursOf } from './appDiary.fixtures.js'

const START = '2026-05-04'
const FAR = { lat: 35.18, lon: 129.08 }
const google = [googleDay('2026-05-04', 4200), googleDay('2026-05-06', 9000, FAR)]
const app = appRecords(START, [[0, 8000, 'haru', { 8: 3000, 19: 5000 }], [1, 12500, 'mochi', { 7: 12000 }], [8, 3000, 'haru']])

describe('앱 기록과 구글 지도 기록 합치기', () => {
  const { days } = diaryOf(app, google)

  it('같은 날짜는 한 장으로 합치고, 어느 기록에서 온 날인지 남긴다', () => {
    expect(days.map((d) => [d.date.slice(8), d.source])).toEqual([['04', 'both'], ['05', 'app'], ['06', 'google'], ['12', 'app']])
    const both = days[0]
    expect(both).toMatchObject({ steps: 8000, walkKm: 4.2, places: 1, peakHour: 19, hoursOk: true, hasRoute: true })
    expect(both.pet.id).toBe('haru')
    // 두 값을 더하거나 바꾸지 않는다
    expect(days[2]).toMatchObject({ steps: null, walkKm: 9 })
    expect(days[1]).toMatchObject({ steps: 12500, walkMeters: 0, trip: false, visits: [], moves: [] })
  })

  it('앱만 있는 날의 글에는 km · 타임라인 · 움직임이 없다는 말이 없다', () => {
    for (const d of days.filter((x) => x.source === 'app')) {
      for (const text of [...d.lines, ...diaryText(d), ...diaryText(d, { nick: '콩콩' })]) expect(text).not.toMatch(/km|타임라인|움직임|지도|null|undefined|NaN/)
    }
  })

  it('시간대 합이 하루 합계와 다르면 hoursOk가 false다', () => {
    expect(days[1]).toMatchObject({ hoursOk: false, peakHour: 7 })
    expect(yearReview(days).hourly).toMatchObject({ exact: true, days: 1, left: 1 })
    const off = diaryOf(appRecords(START, [[0, 5000, 'haru', { 9: 4000 }]])).days
    expect(yearReview(off).hourly).toMatchObject({ exact: false, days: 1 })
    const old = diaryOf(appRecords(START, [[0, 5000, 'haru']])).days
    expect(old[0]).toMatchObject({ hours: null, peakHour: null })
    expect(yearReview(old).hourly).toBeNull()
  })

  it('km 평균은 구글 기록이 있는 날로만, 걸음 평균은 앱 기록이 있는 날로만 센다', () => {
    const r = yearReview(days)
    expect(r).toMatchObject({ days: 4, googleDays: 2, appDays: 3, bothDays: 1, totalKm: 13.2, avgKm: 6.6, totalSteps: 23500, avgSteps: 7833 })
    expect(r.topSteps.map((d) => d.steps)).toEqual([12500, 8000, 3000])
    expect(r.trips.map((d) => d.date)).toEqual(['2026-05-06'])
    expect(r.months[0]).toMatchObject({ days: 4, googleDays: 2, stepDays: 3 })
  })

  it('하루 8만 보를 넘은 날은 합계 · 평균 · 최고 기록 · TOP 5에서 빼고 이어 걷기에는 센다', () => {
    const spike = diaryOf(appRecords(START, [[0, 5000], [1, 80001], [2, 7000], [3, 80000]])).days
    const r = yearReview(spike, { today: '2026-05-07' })
    expect(r).toMatchObject({ spikes: 1, totalSteps: 92000, stepDays: 3, appDays: 4 })
    expect(r.topSteps.map((d) => d.steps)).toEqual([80000, 7000, 5000])
    expect(r.runs).toMatchObject({ now: 4, best: 4 })
  })

  it('이어 걷기는 오늘이나 어제까지 이어졌을 때만 "지금"이다', () => {
    const list = diaryOf(appRecords(START, [[0, 3000], [1, 3000], [2, 3000]])).days
    expect(walkRuns(list, '2026-05-06').now).toBe(3)
    expect(walkRuns(list, '2026-05-07').now).toBe(3)
    expect(walkRuns(list, '2026-05-08')).toMatchObject({ now: 0, best: 3 })
  })

  it('앱만 있는 날의 달력 색은 걸음으로 정한다', () => {
    const list = diaryOf(appRecords(START, [[0, 3000], [1, 6000], [2, 9000], [3, 12000]])).days
    expect(monthCalendars(list)[0].cells.filter((c) => c.entry).map((c) => c.tone)).toEqual([1, 2, 3, 4])
  })

  it('앱 기록이 없으면 구글 지도 날만, 파일이 없으면 앱 날만 남는다', () => {
    expect(mergeDays(google, new Map())).toBe(google)
    expect(mergeDays([], new Map([['2026-05-05', { steps: 10 }], ['2026-05-04', { steps: 0 }]])).map((d) => d.date)).toEqual(['2026-05-05'])
    expect(buildDiary([], new Map())).toEqual([])
  })

  it('날짜 띠: 기록이 없는 날은 빈칸, 길면 주로 묶는다', () => {
    const strip = sourceStrip(days)
    expect(strip.unit).toBe('day')
    expect(strip.cells.map((c) => `${+c.app}${+c.google}`)).toEqual(['11', '10', '01', '00', '00', '00', '00', '00', '10'])
    expect(sourceStrip(diaryOf(appRecords(START, [[0, 10], [200, 10]])).days).unit).toBe('week')
  })

  it('파일이 없으면 추천 질문에 여행이 없다', () => {
    const only = diaryOf(app).days
    expect(suggestionsFor({ days: only, review: yearReview(only) }).join(' ')).not.toMatch(/여행|갔었어/)
  })
})

describe('시간대 · 닉네임 응답 읽기', () => {
  it('hours: 숫자 24칸이 아닌 줄은 버리고, 예전 응답이면 비어 있다', () => {
    const got = petHours({ status: 'ok', hours: { '2026-05-04': hoursOf({ 8: 10 }), '2026-05-05': [1, 2, 3], '2026-05-06': hoursOf({ 8: 'x' }), '2026-05-07': hoursOf({}) } })
    expect([...got.keys()]).toEqual(['2026-05-04'])
    expect(petHours({ status: 'ok' }).size).toBe(0)
    expect(petHours(null).size).toBe(0)
  })

  it('nickname: 없거나 빈 글이면 null', () => {
    expect(nicknameOf({ nickname: ' 콩콩 ' })).toBe('콩콩')
    for (const res of [{ nickname: '' }, { nickname: null }, { nickname: 3 }, {}, null]) expect(nicknameOf(res)).toBeNull()
  })
})

describe('닉네임 조사', () => {
  it.each([
    ['콩콩', { ya: '콩콩아', neun: '콩콩은', rang: '콩콩이랑', wa: '콩콩과', eul: '콩콩을', ga: '콩콩이가', guna: '콩콩이구나' }],
    ['바다', { ya: '바다야', neun: '바다는', rang: '바다랑', wa: '바다와', eul: '바다를', ga: '바다가', guna: '바다구나' }],
  ])('%s', (name, want) => {
    expect({ ya: ya(name), neun: neun(name), rang: rang(name), wa: wa(name), eul: eul(name), ga: ga(name), guna: guna(name) }).toEqual(want)
  })

  it('닉네임이 없으면 이름 없이 자연스러운 문장으로 쓴다', () => {
    const { days } = diaryOf(app)
    for (const d of days) for (const t of diaryText(d, { nick: null })) expect(t).not.toMatch(/null|undefined|(^|\s)(이랑|랑|은|는|아|야)\s/)
  })
})
