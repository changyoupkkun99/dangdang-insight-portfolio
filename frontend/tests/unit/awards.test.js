import { describe, expect, it } from 'vitest'
import { awardAnswer, buildAwards, leftText, progressPct } from '../../src/lib/awards.js'
import { appRecords, diaryOf, googleDay } from './appDiary.fixtures.js'

const START = '2026-03-02' // 월요일
const TODAY = '2026-12-01'
const many = (n, row) => Array.from({ length: n }, (_, i) => row(i))
const awardsOf = (rows, google) => buildAwards(diaryOf(appRecords(START, rows), google).days, { today: TODAY })
const at = (awards, id) => awards.list.find((a) => a.id === id)

describe('상장: 받은 날짜 · 지금 값 · 목표', () => {
  it('첫걸음상은 첫 기록, 만보상은 처음 1만 보를 넘은 날(정확히 1만 보도)', () => {
    const a = awardsOf([[0, 3000, 'haru'], [1, 9999, 'haru'], [2, 10000, 'tori'], [5, 15000, 'haru']])
    expect(at(a, 'first')).toMatchObject({ at: '2026-03-02', now: 1, goal: 1 })
    expect(at(a, 'first').pet.id).toBe('haru')
    expect(at(a, 'man')).toMatchObject({ at: '2026-03-04', now: 15000, goal: 10000 })
    expect(at(a, 'man').pet.id).toBe('tori') // 사진에는 받은 날의 펫
  })

  it('최고의 하루상은 기록이 7일 이상일 때만', () => {
    const rows = many(6, (i) => [i * 2, 4000 + i, 'haru'])
    expect(at(awardsOf(rows), 'best')).toMatchObject({ at: null, now: 6, goal: 7 })
    expect(at(awardsOf([...rows, [20, 8000, 'mochi']]), 'best')).toMatchObject({ at: '2026-03-22' })
  })

  it('개근상: 하루라도 비면 다시 세고, 7일째 · 30일째가 받은 날', () => {
    const six = awardsOf([...many(6, (i) => [i, 3000]), [7, 3000]])
    expect(at(six, 'streak7')).toMatchObject({ at: null, goal: 7 })
    const long = awardsOf([...many(6, (i) => [i, 3000]), ...many(30, (i) => [7 + i, 3000])])
    expect(at(long, 'streak7').at).toBe('2026-03-15')
    expect(at(long, 'streak30').at).toBe('2026-04-07')
    expect(at(long, 'streak30').body).toContain('3월 9일부터 4월 7일까지')
  })

  it('누적 상장은 합계가 목표를 넘은 날', () => {
    const a = awardsOf(many(50, (i) => [i * 2, 10000, 'haru'])) // 30번째 날에 30만, 50번째 날에 50만
    expect(at(a, 't300').at).toBe('2026-04-29')
    expect(at(a, 't500').at).toBe('2026-06-08')
    const short = awardsOf(many(12, (i) => [i, 10000, 'haru']))
    expect(at(short, 't300')).toMatchObject({ at: null, now: 120000, goal: 300000 })
    expect(leftText(at(short, 't300'))).toBe('180,000걸음')
    expect(progressPct(at(short, 't300'))).toBe(40)
  })

  it('단짝상은 제일 많이 함께한 펫과 10만 걸음, 골고루상은 서로 다른 펫 5마리', () => {
    const buddy = awardsOf([...many(12, (i) => [i, 9000, 'haru']), [20, 9000, 'mochi']])
    expect(at(buddy, 'buddy').at).toBe('2026-03-13') // 12일째에 108,000걸음
    expect(at(buddy, 'all')).toMatchObject({ at: null, now: 2, goal: 5 })
    const all = awardsOf([[0, 3000, 'haru'], [1, 3000, 'haru'], [2, 3000, 'mochi'], [3, 3000, 'tori'], [4, 3000, 'carrot'], [6, 3000, 'yopi']])
    expect(at(all, 'all').at).toBe('2026-03-08')
  })

  it('아침은 6~10시대 1,500걸음 10일, 밤은 21~23시대 1,200걸음 5일', () => {
    const morning = many(10, (i) => [i, 4000, 'haru', { 5: 1500, 6: 700, 10: 800, 11: 1000 }])
    expect(at(awardsOf(morning), 'morning').at).toBe('2026-03-11')
    expect(at(awardsOf(morning.slice(1)), 'morning')).toMatchObject({ at: null, now: 9, goal: 10 })
    // 6시 전과 11시는 아침이 아니다
    expect(at(awardsOf(many(10, (i) => [i, 4000, 'haru', { 5: 2000, 10: 1400, 11: 600 }])), 'morning').now).toBe(0)
    const night = many(5, (i) => [i * 3, 4000, 'haru', { 20: 2000, 21: 600, 23: 600, 12: 800 }])
    expect(at(awardsOf(night), 'night').at).toBe('2026-03-14')
  })

  it('시간대 기록이 없는 예전 응답이면 아침 · 밤 상장을 아예 보여 주지 않는다(0일이라고 하지 않는다)', () => {
    const a = awardsOf([[0, 4000, 'haru']])
    expect(a.list.some((x) => ['morning', 'night'].includes(x.id))).toBe(false)
  })

  it('주말 산책상은 토 · 일을 모두 걸은 주말 3번, 한쪽만 걸은 주말은 세지 않는다', () => {
    // 3월 2일이 월요일: 토 5, 일 6
    const rows = [[5, 3000], [6, 3000], [12, 3000], [19, 3000], [20, 3000], [27, 3000], [33, 3000], [34, 3000]]
    expect(at(awardsOf(rows), 'weekend').at).toBe('2026-04-05')
  })

  it('하루 8만 보를 넘은 날은 상장에서 빼지만 이어 걷기에는 센다', () => {
    const a = awardsOf([[0, 3000], [1, 3000], [2, 3000], [3, 90000], [4, 3000], [5, 3000], [6, 3000]])
    expect(at(a, 'streak7').at).toBe('2026-03-08')
    expect(at(a, 'man')).toMatchObject({ at: null, now: 3000 })
    expect(at(a, 't300').now).toBe(18000)
    expect(at(a, 'best')).toMatchObject({ at: null, now: 6 })
  })

  it('나들이상 · 길 탐험상은 구글 지도 기록이 있을 때만', () => {
    const app = many(3, (i) => [i, 3000])
    expect(awardsOf(app).list.some((x) => ['trip', 'road'].includes(x.id))).toBe(false)
    const FAR = { lat: 35.2, lon: 129.1 }
    const a = awardsOf(app, [googleDay('2026-05-01', 20000, FAR), googleDay('2026-05-02', 20000, FAR), googleDay('2026-05-09', 9000, FAR), googleDay('2026-05-20', 2000)])
    expect(at(a, 'trip')).toMatchObject({ at: '2026-05-09', now: 3, goal: 3 })
    expect(at(a, 'road')).toMatchObject({ at: '2026-05-20', now: 51, goal: 50 })
  })

  it('받은 순서대로 번호를 매기고, 곧 받을 상장은 많이 모은 순서다', () => {
    const a = awardsOf(many(8, (i) => [i, 3000, 'haru']))
    const got = [...a.got].sort((x, y) => x.no - y.no)
    expect(got.map((x) => x.no)).toEqual(got.map((_, i) => i + 1))
    expect(got.every((x, i) => !i || got[i - 1].at <= x.at)).toBe(true)
    expect(a.latest).toBe(got.at(-1))
    const pct = a.wait.map(progressPct)
    expect(pct).toEqual([...pct].sort((x, y) => y - x))
    expect(a.wait.every((x) => x.at === null)).toBe(true)
  })

  it('묻기: 받은 상장은 날짜로, 못 받은 상장은 남은 양으로 답한다', () => {
    const a = awardsOf(many(8, (i) => [i, 10000, 'haru']))
    expect(awardAnswer('만보상은 언제 받았어?', a)).toMatchObject({ date: '2026-03-02' })
    expect(awardAnswer('한 달 개근상까지 며칠 남았어?', a).answer).toContain('남았어')
    expect(awardAnswer('상장 몇 장 받았어?', a).answer).toContain(`${a.got.length}장`)
    expect(awardAnswer('세상에서 제일 좋은 길은?', a)).toBeNull()
  })
})
