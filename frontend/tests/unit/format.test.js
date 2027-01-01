import { describe, expect, it } from 'vitest'
import {
  formatDate,
  formatDateTime,
  formatNumber,
  formatRelative,
  formatShortDate,
  formatHour,
  formatTime,
} from '../../src/lib/format.js'

describe('formatNumber', () => {
  it('천 단위 쉼표를 넣는다', () => {
    expect(formatNumber(0)).toBe('0')
    expect(formatNumber(1234)).toBe('1,234')
    expect(formatNumber(512340)).toBe('512,340')
    expect(formatNumber(-9876543)).toBe('-9,876,543')
  })
  it('소수 자릿수를 고를 수 있다', () => {
    expect(formatNumber(76.25, { digits: 1 })).toBe('76.3')
    expect(formatNumber(76, { digits: 1 })).toBe('76')
  })
  it('숫자가 아니면 "-"', () => {
    expect(formatNumber(null)).toBe('-')
    expect(formatNumber(undefined)).toBe('-')
    expect(formatNumber(Number.NaN)).toBe('-')
    expect(formatNumber('12')).toBe('-')
  })
})

describe('날짜·시각', () => {
  const iso = '2026-12-11T16:38:55+09:00'
  it('한국 시간으로 "12월 11일 16:38"', () => {
    expect(formatDateTime(iso)).toBe('12월 11일 16:38')
    expect(formatDateTime(iso, { seconds: true })).toBe('12월 11일 16:38:55')
  })
  it('다른 시간대로 적힌 시각도 한국 시간으로 바꾼다', () => {
    expect(formatDateTime('2026-12-11T07:38:55Z')).toBe('12월 11일 16:38')
    expect(formatDateTime('2026-12-10T15:05:00Z')).toBe('12월 11일 00:05')
  })
  it('시각만, 날짜만', () => {
    expect(formatTime(iso)).toBe('16:38')
    expect(formatTime(iso, { seconds: true })).toBe('16:38:55')
    expect(formatDate('2026-12-11')).toBe('12월 11일')
    expect(formatDate('2026-12-11', { weekday: true })).toBe('12월 11일 (금)')
    expect(formatShortDate('2026-12-05')).toBe('12/5')
  })
  it('잘못된 값은 "-"', () => {
    expect(formatDateTime('')).toBe('-')
    expect(formatDateTime('not a date')).toBe('-')
    expect(formatDate(null)).toBe('-')
  })
})

describe('formatRelative', () => {
  const now = Date.parse('2026-12-11T16:41:00+09:00')
  it('초·분·시간·일 단위', () => {
    expect(formatRelative('2026-12-11T16:40:30+09:00', now)).toBe('방금 전')
    expect(formatRelative('2026-12-11T16:38:00+09:00', now)).toBe('3분 전')
    expect(formatRelative('2026-12-11T14:40:00+09:00', now)).toBe('2시간 전')
    expect(formatRelative('2026-12-08T16:41:00+09:00', now)).toBe('3일 전')
  })
  it('미래 시각은 "방금 전", 30일 넘으면 날짜', () => {
    expect(formatRelative('2026-12-11T16:45:00+09:00', now)).toBe('방금 전')
    expect(formatRelative('2026-10-02T09:12:00+09:00', now)).toBe('10월 2일')
  })
})

describe('시각 이름', () => {
  it('시각 이름', () => {
    expect(formatHour(7)).toBe('오전 7시')
    expect(formatHour(12)).toBe('낮 12시')
    expect(formatHour(19)).toBe('오후 7시')
    expect(formatHour(0)).toBe('밤 12시')
  })
})

describe('또래 위치·퍼센트', () => {
  it('percentile → "상위 N%" (100 - percentile 반올림, 1~100)', async () => {
    const { formatTopPercent } = await import('../../src/lib/format.js')
    expect(formatTopPercent(72.4)).toBe('상위 28%')
    expect(formatTopPercent(72.6)).toBe('상위 27%')
    expect(formatTopPercent(50)).toBe('상위 50%')
    expect(formatTopPercent(0)).toBe('상위 100%')
    expect(formatTopPercent(99.8)).toBe('상위 1%')
    expect(formatTopPercent(100)).toBe('상위 1%')
    expect(formatTopPercent(null)).toBe('')
    expect(formatTopPercent(undefined)).toBe('')
  })
  it('이미 퍼센트인 값에 부호를 붙인다', async () => {
    const { formatSignedPct } = await import('../../src/lib/format.js')
    expect(formatSignedPct(12)).toBe('+12%')
    expect(formatSignedPct(-5)).toBe('-5%')
    expect(formatSignedPct(0)).toBe('0%')
    expect(formatSignedPct(-0.4)).toBe('0%')
    expect(formatSignedPct(null)).toBe('-')
  })
  it('주말 날짜', async () => {
    const { isWeekendDate } = await import('../../src/lib/format.js')
    expect(isWeekendDate('2026-12-19')).toBe(true) // 토
    expect(isWeekendDate('2026-12-20')).toBe(true) // 일
    expect(isWeekendDate('2026-12-21')).toBe(false) // 월
    expect(isWeekendDate('bad')).toBe(false)
  })
})

describe('labels', () => {
  it('shortWeekday: "토요일"과 "토"를 모두 받는다', async () => {
    const { shortWeekday } = await import('../../src/lib/labels.js')
    expect(shortWeekday('토요일')).toBe('토')
    expect(shortWeekday('토')).toBe('토')
    expect(shortWeekday(null)).toBe('')
  })
})
