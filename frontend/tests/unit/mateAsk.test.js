// 내 펫에게 묻기에서 다른 산책러의 닉네임을 대고 묻는 말. 이름과 기록은 모두 지어낸 것이다.
import { describe, expect, it } from 'vitest'
import { PRIVATE, REFUSALS, mateReply } from '../../src/demo/mate.js'
import { askRequest } from '../../src/lib/askNotes.js'
import { converse } from '../../src/lib/askTalk.js'
import { buildAwards } from '../../src/lib/awards.js'
import { yearReview } from '../../src/lib/diary.js'
import { walkerReply } from '../../src/lib/mateAsk.js'
import { appRecords, diaryOf } from './appDiary.fixtures.js'

const TODAY = '2026-06-10'
const { days, pets } = diaryOf(appRecords('2026-04-28', Array.from({ length: 44 }, (_, i) => [i, 5000 + ((i * 37) % 60) * 100, ['haru', 'mochi', 'haru', 'yopi'][i % 4], { 8: 2000, 19: 3000 + ((i * 37) % 60) * 100 }])))
const CTX = {
  days,
  pets,
  review: yearReview(days, { by: 'steps', today: TODAY }),
  awards: buildAwards(days, { today: TODAY }),
  hero: { id: 'haru', name: '하루' },
  nick: '산책대장',
  appNick: '산책대장',
  mine: ['김걷기'], // 로그인 이름
  overview: { has_data: true, me: { avg_steps: 8200, active_days: 17, peak_day_part: '저녁' }, peers: { peers: 41, avg_steps: 7800 }, daily: [], hourly: [], weekly: [], soulmate: { nickname: '걷는나무', score: 0.91, reasons: [], match: null }, similar: null },
  overviewState: 'ok',
  today: TODAY,
}
const ask = (q, memory = null, ctx = CTX) => converse(q, ctx, memory)
const talk = (...list) => list.reduce((last, q) => ask(q, last?.memory ?? null), null)
const WHO = /그건 너잖아/
const SECRET = /얼마나 걸었는지는 나도 몰라/

describe('닉네임을 대고 묻는 말 알아듣기', () => {
  it.each([
    ['나랑 두부랑 얼마나 닮았어?', '나랑 두부랑 얼마나 닮았어?'],
    ['두부랑 비슷해?', '두부랑 비슷해?'],
    ['하루야, 두부랑 나랑 비교해줘', '두부랑 나랑 비교해줘'],
    ['두부 라는 친구랑은?', '두부 라는 친구랑은 비슷해?'],
    ['두부 님이랑은?', '두부 님이랑은 비슷해?'],
    ['걷는나무랑 얼마나 닮았어?', '걷는나무랑 얼마나 닮았어?'],
    // 펫과 같은 이름이라도 사람이라고 하면 산책러다
    ['모찌 님이랑 나랑 닮았어?', '모찌 님이랑 나랑 닮았어?'],
    // 내 이름은 '나'로 바꿔 서버에도 보내지 않는다
    ['김걷기랑 두부랑 닮았어?', '나랑 두부랑 닮았어?'],
    ['산책대장이랑 두부 님은 얼마나 닮았어?', '나랑 두부 님은 얼마나 닮았어?'],
  ])('%s', (q, want) => {
    const r = ask(q)
    expect(r.walker?.replace(/\s+/g, ' ')).toBe(want)
    expect(r.secret).toBe(true)
    expect(r.evidence).toEqual([])
  })

  it('앞에서 닮은 사람을 이야기했으면 이름만 바꿔 물어도 알아듣는다', () => {
    expect(ask('두부는?').walker).toBeUndefined()
    expect(talk('나랑 콩이랑 닮았어?', '두부는?').walker).toBe('두부는 비슷해?')
    expect(talk('나랑 비슷한 사람 있어?', '그럼 두부랑은?').walker).toMatch(/두부랑은 비슷해\?$/)
    expect(talk('김걷기 이랑은 얼마나 닮았어?', '두부 라는 친구랑은?').walker).toBe('두부 라는 친구랑은 비슷해?')
    for (const q of ['요피는?', '너는?', '어제는?', '주말은?', '상장은?']) expect(talk('나랑 콩이랑 닮았어?', q).walker, q).toBeUndefined()
  })

  it('로그인 이름이나 내 닉네임을 대면 나라고 알아본다', () => {
    for (const q of ['김걷기 이랑은 얼마나 닮았어?', '나랑 김걷기랑 닮았어?', '김걷기랑 나랑 닮았어?', '내가 김걷기랑 닮았어?', '산책대장이랑 비슷해?']) {
      expect(ask(q).answer, q).toMatch(WHO)
      expect(ask(q).walker, q).toBeUndefined()
    }
    expect(talk('나랑 콩이랑 닮았어?', '김걷기는?').answer).toMatch(WHO)
  })

  it('남의 걸음은 묻지도 짐작하지도 않는다', () => {
    for (const q of ['두부는 얼마나 걸었어?', '두부 님은 어제 몇 걸음 걸었어?', '두부보다 내가 많이 걸어?', '두부랑 콩이랑 비슷해?']) expect(ask(q), q).toMatchObject({ secret: true, answer: expect.stringMatching(SECRET) })
    expect(talk('나랑 두부랑 닮았어?', '그 사람은 얼마나 걸어?').answer).toMatch(SECRET)
  })

  it('펫 · 장소 · 상장 · 날짜 · 내 이야기는 닉네임으로 보지 않는다', () => {
    const mine = ['나랑 비슷한 사람 있어?', '나랑 요피랑 얼마나 걸었어?', '요피는 며칠 걸었어?', '요피라는 친구랑 며칠 걸었어?', '너랑 나랑 닮았어?', '제주랑 서울이랑 비교해줘', '여행 간 날이랑 평소랑 차이가 커?', '봄날은 얼마나 걸었어?', '만보상이랑 개근상 차이가 뭐야?', '산책대장이는 6월 1일에 얼마나 걸었어?', '김걷기가 제일 많이 걸은 날은?', '또래보다 많이 걸어?', '지난달이랑 비슷하게 걸었어?', '건강하려면 하루에 얼마나 걸어야 해?', '강아지는 하루에 얼마나 걸어?', '디노랑 며칠 걸었어?', '걷는나무 님이랑 왜 닮았어?', '심심해', '내가 누구게?']
    for (const q of mine) {
      const r = ask(q)
      expect([r.walker, r.secret], q).toEqual([undefined, undefined])
    }
  })
})

describe('서버의 답을 펫의 말로', () => {
  const got = (more) => walkerReply({ source: 'rule', ...(({ text, facts }) => ({ answer: text, facts }))(mateReply(more)) })
  it('닮은 정도와 비교 막대만 보인다', () => {
    const r = got({ state: 'ok', nickname: '두부', score: 0.72, parts: 0.81, days: 0.77, average: 0.6, soulmate: { nickname: '걷는나무', score: 0.91 } })
    expect(r.answer).toBe('두부 님이랑은 72% 닮았어. 걷는 시간대는 81%, 요일은 77% 비슷해.')
    expect(r.note.bars).toEqual([{ label: '두부', value: 72, on: true }, { label: '소울메이트', value: 91, on: false }, { label: '산책러 평균', value: 60, on: false }])
    expect(JSON.stringify(r)).not.toMatch(/걷는나무|걸음 수/)
    expect(got({ state: 'ok', nickname: '걷는나무', score: 0.91, parts: null, soulmate: { nickname: '걷는나무', score: 0.91 }, average: null }).answer).toBe('걷는나무 님이 나랑 제일 닮은 산책러야! 걷는 모습이 91% 닮았어.')
  })
  it('비교할 수 없으면 다른 사람 이야기 없이 까닭만 말한다', () => {
    for (const state of Object.keys(REFUSALS).filter((s) => s !== 'alone')) {
      const r = got({ state, soulmate: { nickname: '걷는나무', score: 0.91 } })
      expect(r.note, state).toBeUndefined()
      expect(r.answer, state).not.toMatch(/걷는나무|%|요\.$/)
      expect(r.answer, state).not.toMatch(/찾아보지 못했어/)
    }
    expect(got({ state: PRIVATE }).answer).toMatch(SECRET)
    // 닉네임 비교가 아닌 답이 오면 보여 주지 않는다
    expect(walkerReply({ source: 'ai', answer: '하루 평균 8,000걸음이에요.', facts: null }).answer).toMatch(/찾아보지 못했어/)
    expect(walkerReply(null).answer).toMatch(/찾아보지 못했어/)
  })
})

describe('로그인 이름은 AI로 보내지 않는다', () => {
  const body = (names) => askRequest('김걷기는 어떤 산책러야?', { ctx: CTX, rule: ask('김걷기는 어떤 산책러야?'), names: { mate: null, me: '김걷기', ...names } }).body
  it('닉네임이 있으면 이름표로, 없으면 "나"로 바꾼다', () => {
    expect(body({ nick: ['산책대장'] }).question).toBe('{nick}는 어떤 산책러야?')
    expect(body({ nick: [] })).toMatchObject({ question: '나는 어떤 산책러야?', nick: false })
  })
})
