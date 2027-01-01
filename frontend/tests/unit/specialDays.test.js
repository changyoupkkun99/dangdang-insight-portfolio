import { describe, expect, it } from 'vitest'
import { buildAwards } from '../../src/lib/awards.js'
import { dayTalk, specialDays } from '../../src/lib/specialDays.js'
import { appRecords, diaryOf, googleDay } from './appDiary.fixtures.js'

const START = '2026-03-02'
function pick(rows, { google, nick = null } = {}) {
  const { days, pets } = diaryOf(appRecords(START, rows), google)
  const awards = buildAwards(days, { today: '2026-12-01' })
  return { days, special: specialDays(days, { awards, pets, nick }) }
}
const FAR = { lat: 35.18, lon: 129.08 }

describe('특별한 날 고르기', () => {
  it('까닭이 여러 개면 모두 담고, 단짝을 처음 만난 날이 상장보다 앞이다', () => {
    const { special } = pick([[0, 11000, 'haru'], [1, 3000, 'haru'], [2, 3000, 'mochi']])
    const why = special.get('2026-03-02')
    expect(why.map((w) => w.kind)).toEqual(['meet', 'award', 'award'])
    expect(why[0].title).toBe('단짝 하루를 처음 만난 날')
    expect(why.slice(1).map((w) => w.award.id)).toEqual(['first', 'man'])
    // 다른 펫을 처음 만난 날
    expect(special.get('2026-03-04')[0]).toMatchObject({ kind: 'meet', petId: 'mochi', title: '모찌를 처음 만난 날' })
    // 아무 까닭이 없는 날은 들어 있지 않다
    expect(special.has('2026-03-03')).toBe(false)
  })

  it('다른 펫을 처음 만난 날은 상장 받은 날 다음이다', () => {
    const { special } = pick([[0, 3000, 'haru'], [1, 3000, 'haru'], [2, 12000, 'mochi']])
    expect(special.get('2026-03-04').map((w) => w.kind)).toEqual(['award', 'meet'])
  })

  it('파일이 있으면 여행이 맨 앞이고, 앱만 있으면 여행이라는 까닭은 없다', () => {
    const rows = [[0, 12000, 'haru'], [1, 3000, 'haru']]
    const { special } = pick(rows, { google: [googleDay('2026-03-02', 5000, FAR), googleDay('2026-03-03', 4000, FAR)] })
    expect(special.get('2026-03-02').map((w) => w.kind)).toEqual(['trip', 'meet', 'award', 'award'])
    expect(special.get('2026-03-03')[0]).toMatchObject({ kind: 'trip' })
    expect(special.get('2026-03-03')[0].title).toContain('둘째 날')
    expect([...pick(rows).special.values()].flat().some((w) => w.kind === 'trip')).toBe(false)
  })

  it('처음 만난 날은 내 펫 응답에서 그 펫이 처음 나온 날이다. 그날 걸음이 없으면 장을 만들지 않는다', () => {
    const app = appRecords(START, [[3, 3000, 'tori'], [5, 3000, 'haru']])
    app.days['2026-03-03'] = 'tori' // 펫만 있고 걸음은 없는 날
    const { days, pets } = diaryOf(app)
    const special = specialDays(days, { awards: null, pets })
    expect([...special.keys()]).toEqual(['2026-03-07'])
  })

  it('펫의 말은 2~4마디이고, 첫마디는 그날이 특별한 까닭이다. 닉네임은 한 번만 부른다', () => {
    const { days, special } = pick([[0, 11000, 'haru'], [1, 3000, 'haru'], [2, 3000, 'mochi'], [3, 3000, 'haru']], { nick: '콩콩' })
    for (const d of days) {
      const lines = dayTalk(d, special.get(d.date) ?? [], '콩콩')
      expect(lines.length).toBeGreaterThanOrEqual(2)
      expect(lines.length).toBeLessThanOrEqual(4)
      expect(lines.join(' ').match(/콩콩/g)).toHaveLength(1)
    }
    expect(dayTalk(days[0], special.get('2026-03-02'), '콩콩')[0]).toBe('네가 콩콩이구나? 안녕, 나는 하루야! 오늘 처음 같이 걸었어. 우리가 제일 오래 걷게 될 줄은 몰랐지?')
    expect(dayTalk(days[1], [], '콩콩')[0]).toMatch(/^콩콩아, /)
    expect(dayTalk(days[1], [], null).join(' ')).not.toMatch(/null|undefined|^, /)
  })
})
