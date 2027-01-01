import { describe, expect, it } from 'vitest'
import { findMonth, findMonthDay, findYear, scanDates } from '../../src/lib/dateText.js'

const kinds = (t) => scanDates(t).map((x) => `${x.kind}:${t.slice(x.at, x.at + x.len)}`)

describe('글 속의 날짜 · 좌표 모양 찾기(읽기와 가리기가 같이 쓴다)', () => {
  it('연도까지 있는 날짜 → 좌표 → 달·일 순서로 찾는다', () => {
    expect(kinds('2026.08.29에 뭐 했어?')).toEqual(['date:2026.08.29'])
    expect(kinds('20260829에 갔던 곳')).toEqual(['date:20260829'])
    expect(kinds('2026-08에 많이')).toEqual(['ym:2026-08'])
    expect(kinds('35.1234, 129.0567')).toEqual(['coord:35.1234, 129.0567'])
    expect(kinds('10.24에 35.12, 129.05 근처')).toEqual(['md:10.24', 'coord:35.12, 129.05'])
    expect(kinds('1월 5일과 11월 5일')).toEqual(['md:1월 5일', 'md:11월 5일'])
    expect(kinds('8.29일 어땠어?')).toEqual(['md:8.29일'])
  })

  it('양을 말하는 숫자는 날짜가 아니다', () => {
    for (const t of ['3.5km', '12.5키로', '1.5시간', '1.5배', '3일 동안', '2박 3일', '3.5~4.2km', '3일에 한 번', '12,345걸음', '13.40에']) expect(kinds(t), t).toEqual([])
  })

  it('달 이름 뒤에 오는 걸음 수를 날짜로 읽지 않는다', () => {
    for (const t of ['4월 20,100걸음', '4월 10만 걸음', '4월 8천 보', '8월 3.5km', '8월 3번']) expect(kinds(t), t).toEqual([`month:${t.slice(0, 2)}`])
    expect(kinds('2026년 4월 20,100걸음')).toEqual(['ym:2026년 4월'])
    expect(kinds('26년 4월 20,100걸음')).not.toContainEqual(expect.stringMatching(/^date|^md/))
    expect(kinds('8월 29에 3,500걸음')).toEqual(['md:8월 29'])
    expect(kinds('26.8.29에')).toEqual(['date:26.8.29'])
  })

  it('달을 말한 뒤의 "29일(토)"은 그 달의 날로 읽는다', () => {
    expect(scanDates('8월에는 29일(토)에').at(-1)).toMatchObject({ kind: 'day', month: 8, day: 29 })
    expect(scanDates('29일에 어디 갔어?')).toEqual([expect.objectContaining({ kind: 'day', day: 29 })])
  })

  it('날짜 · 달 · 연도 읽기', () => {
    expect(findMonthDay('10.24에 뭐 했어?')).toEqual({ year: null, mmdd: '10-24' })
    expect(findMonthDay('2026.8.29 어땠어?')).toEqual({ year: '2026', mmdd: '08-29' })
    expect(findMonthDay('3.5km 넘게')).toBeNull()
    expect(findMonth('2026-08에 많이 걸었어?')).toBe('08')
    expect(findYear('2026-08에 많이 걸었어?')).toBe('2026')
    expect(findMonth('요즘 어때?')).toBeNull()
  })
})
