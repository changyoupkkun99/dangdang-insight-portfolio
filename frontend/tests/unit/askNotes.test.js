// 묻기에서 AI로 보내는 것과 받은 답 풀기. 기록 · 이름 · 통계는 모두 지어낸 것이다.
import { describe, expect, it } from 'vitest'
import { aiAnswer, askRequest, asksPlace, isPlaceTalk, makeTags, memoryAfter } from '../../src/lib/askNotes.js'
import { converse } from '../../src/lib/askTalk.js'
import { buildAwards } from '../../src/lib/awards.js'
import { addDays, weekdayOf, yearReview } from '../../src/lib/diary.js'
import { fillTags, hideName } from '../../src/lib/nameTags.js'
import { CITIES } from '../../src/lib/places.js'
import { appRecords, diaryOf, googleDay } from './appDiary.fixtures.js'

const TODAY = '2026-06-10'
const PETS = ['haru', 'mochi', 'haru', 'yopi']
const app = appRecords('2026-04-28', Array.from({ length: 44 }, (_, i) => [i, 5000 + ((i * 37) % 60) * 100, PETS[i % 4], { 8: 2000, 19: 3000 + ((i * 37) % 60) * 100 }]))
const overview = {
  has_data: true,
  me: { avg_steps: 8200, total_steps: 139400, active_days: 17, weekday_avg: 8000, weekend_avg: 8800, weekend_vs_weekday_pct: 10, change_pct: 12, prev_avg_steps: 7300, percentile: 84, vs_peer_pct: 5, peak_hour: 19, peak_day_part: '저녁', streak_days: 17 },
  peers: { peers: 41, avg_steps: 7800 },
  daily: Array.from({ length: 28 }, (_, i) => ({ date: addDays('2026-05-13', i), steps: 7000 + i * 150, weekday: weekdayOf(addDays('2026-05-13', i)) })),
  hourly: Array.from({ length: 24 }, (_, hour) => ({ hour, avg_steps: { 8: 2000, 19: 6000 }[hour] ?? 0 })),
  weekly: [{ week_start: '2026-06-01', avg_steps: 8300, active_days: 7 }, { week_start: '2026-06-08', avg_steps: 9250, active_days: 3 }],
  soulmate: { nickname: '걷는나무', score: 0.91, reasons: ['걷는나무 님도 저녁에 많이 걸어요.'], match: null },
  similar: { count: 5, avg_steps: 7900, peak_day_part: '저녁' },
  latest_summary: { summary: { headline: '저녁형 꾸준 산책러' } },
}
function contextOf(google = [], more = {}) {
  const { days, pets } = diaryOf(app, google)
  return { days, pets, review: yearReview(days, { by: google.length ? null : 'steps', today: TODAY }), awards: buildAwards(days, { today: TODAY }), hero: { id: 'haru', name: '하루' }, nick: '산책대장', appNick: '산책대장', overview, overviewState: 'ok', today: TODAY, ...more }
}
const OSAKA = { lat: 34.69, lon: 135.5 }
const APP = contextOf()
const cafe = googleDay('2026-05-04', 5200, OSAKA)
cafe.visits[0].name = '도톤보리 카페'
const FILE = contextOf([googleDay('2026-06-03', 4200), cafe, googleDay('2026-05-05', 9100, OSAKA), googleDay('2026-04-20', 3100)])
const NAMES = { nick: ['산책대장', '창고지기'], mate: '걷는나무' }

/** 앞 대화(talk)를 규칙 답으로 이어 가다가 q를 물었을 때의 요청 */
function request(q, { ctx = APP, scope = 'app', talk = [], names = NAMES } = {}) {
  let memory = null
  const messages = []
  for (const me of talk) {
    const r = converse(me, ctx, memory)
    memory = r.memory
    messages.push({ role: 'me', text: me }, { role: 'pet', text: r.answer, evidence: r.evidence })
  }
  const rule = converse(q, ctx, memory)
  return { rule, ...askRequest(q, { ctx, rule, memory, messages, scope, names }) }
}
const note = (r, id) => r.body.notes.find((n) => n.id === id)?.text ?? null
const DATE_LIKE = /20\d\d|\d+\s*월|(?<![\d,])(?:[1-9]|[12]\d|3[01])일(?:에|은|이|엔)/

describe('기록 쪽지', () => {
  it('정한 쪽지를 모두 담는다: 산책러 · 또래 · 변화 · 주말 · 요일 · 시간대 · 이어 걷기 · 만 보 · 달 · 순위 · 펫 · 상장 · 합계 · 비슷한 산책러', () => {
    const r = request('심심해')
    const ids = new Set(r.body.notes.map((n) => n.id))
    for (const id of ['type', 'average', 'peer', 'change', 'weekend', 'weekday', 'week', 'hour', 'streak', 'tenk', 'similar', 'mate', 'total', 'first', 'most-1', 'most-5', 'least-5', 'month-1', 'pets', 'pet-1', 'pet-3', 'awards', 'next-1']) expect(ids, id).toContain(id)
    expect(ids.size).toBe(r.body.notes.length)
    expect(ids).not.toContain('most-6')
    expect(note(r, 'type')).toContain('저녁형 꾸준 산책러')
    expect(note(r, 'peer')).toMatch(/41명 중 상위 16%.*400걸음 더 걸음/)
    expect(note(r, 'change')).toContain('그 전 4주보다 12% 늘었음')
    expect(note(r, 'weekend')).toContain('평일보다 10% 더 걸음')
    expect(note(r, 'hour')).toContain('저녁 7시')
    expect(note(r, 'similar')).toMatch(/^나와 비슷한 산책러 5명 묶음 평균.*: 하루 평균 7,900걸음, 많이 걷는 때 저녁\.$/)
    expect(note(r, 'mate')).toMatch(/^나와 가장 닮은 산책러는 \{mate\}: 91% 닮음/)
    expect(note(r, 'peer')).toContain('또래 평균보다 5% 더 걸음')
    expect(note(r, 'total')).toMatch(/44일 걸었고 348,200걸음/)
    expect(note(r, 'most-1')).toMatch(/1위: \{d\d+\}, 10,800걸음, 하루랑/)
    expect(note(r, 'pet-1')).toMatch(/하루\(너\): 22일 같이 걸음, [\d,]+걸음, 처음 만난 날 \{d\d+\}/)
    expect(note(r, 'awards')).toMatch(/9장: 첫걸음상 \{d\d+\}/)
    expect(note(r, 'next-1')).toMatch(/오십만 걸음상: 목표 500,000걸음\(지금 348,200걸음\), 앞으로 151,800걸음 남음/)
    // 앱 기록만: 장소 · 여행 · km 쪽지는 없다
    expect(JSON.stringify(r.body)).not.toMatch(/km|여행|오사카/)
  })

  it('모르는 값은 0으로 쓰지 않고 뺀다', () => {
    const thin = { has_data: true, me: { avg_steps: 8200, total_steps: null, percentile: null, peak_hour: null, change_pct: null, weekend_avg: null, streak_days: null }, peers: null, daily: [], hourly: [], weekly: [], soulmate: null, similar: { count: 0 } }
    const r = request('나는 어떤 산책러야?', { ctx: contextOf([], { overview: thin }) })
    const ids = r.body.notes.map((n) => n.id)
    for (const id of ['peer', 'change', 'weekend', 'weekday', 'week', 'hour', 'streak', 'similar', 'mate']) expect(ids).not.toContain(id)
    expect(note(r, 'average')).toMatch(/8,200걸음/)
    expect(r.body.mate).toBe(false)
    expect(JSON.stringify(r.body.notes)).not.toMatch(/null|undefined|NaN/)
  })

  it('통계를 못 받았으면 일기에서 센 값으로 채운다', () => {
    const r = request('하루에 얼마나 걸어?', { ctx: contextOf([], { overview: null, overviewState: 'error' }) })
    expect(note(r, 'average')).toBe('일기 전체의 하루 평균: 7,914걸음.')
    expect(note(r, 'peer')).toBeNull()
  })

  it('쪽지 글은 가리개를 다시 거쳐도 그대로다(서버가 바꾸지 않는다)', () => {
    const tags = makeTags(APP.days, { today: TODAY })
    for (const n of [...request('제일 많이 걸은 날은?').body.notes, ...request('여행 언제 갔어?', { ctx: FILE, scope: 'place' }).body.notes]) expect(tags.hide(n.text)).toBe(n.text)
  })
})

describe('물어본 날 · 달', () => {
  it.each([
    ['오늘 얼마나 걸었어?', '오늘', '8,100걸음'],
    ['어제는?', '어제', '10,400걸음'],
    ['6월 1일에 누구랑 걸었어?', '물어본 날', '10,800걸음'],
  ])('%s', (q, mark, want) => {
    const r = request(q)
    const day = r.body.notes.find((n) => n.id.startsWith('day-') && n.text.includes(mark))
    expect(day.text).toContain('물어본 날')
    expect(day.text).toContain(want)
  })

  it.each([
    ['이번 달 얼마나 걸었어?', '물어본 달, 이번 달', '82,500걸음'],
    ['지난달엔?', '물어본 달, 지난달', '245,600걸음'],
    ['4월은?', '물어본 달', '20,100걸음'],
  ])('%s', (q, mark, want) => {
    const month = request(q).body.notes.find((n) => n.id.startsWith('month-') && n.text.includes(mark))
    expect(month.text).toContain(want)
  })

  it('달을 두 개 이상 물으면 모두 더한 쪽지를 넣고, 하나만 물으면 넣지 않는다', () => {
    const sum = (q, ctx = APP) => note(request(q, { ctx }), 'total-1')
    expect(sum('4월이랑 5월 합치면 몇 걸음이야?')).toBe('물어본 달을 모두 합치면: 34일, 265,700걸음.')
    expect(sum('이번 달이랑 지난달 합치면?')).toBe('물어본 달을 모두 합치면: 41일, 328,100걸음.')
    expect(sum('4월부터 6월까지 얼마나 걸었어?')).toBe('물어본 달을 모두 합치면: 44일, 348,200걸음.')
    expect(sum('2024년 7월이랑 8월 합치면?')).toBe('물어본 달을 모두 합치면: 걸음 기록 없음.')
    for (const q of ['5월은?', '지난달엔?', '6월 1일이랑 6월 2일 중 언제 더 걸었어?', '다 합치면 얼마나 걸었어?']) expect(sum(q), q).toBeNull()
    // 물어본 달마다의 쪽지도 있고, 서버가 아는 모양의 id다
    const ids = request('4월이랑 5월 합치면?').body.notes.map((n) => n.id)
    expect(ids.every((id) => /^[a-z]{2,8}(?:-\d{1,3})?$/.test(id))).toBe(true)
  })

  it('기록이 없는 날 · 달 · 해에는 "기록 없음" 쪽지를 넣는다', () => {
    const late = contextOf([], { today: '2026-08-20' })
    for (const [q, mark] of [['오늘 얼마나 걸었어?', '(물어본 날, 오늘): 기록 없음'], ['어제는?', '(물어본 날, 어제): 기록 없음'], ['이번 달 얼마나 걸었어?', '(물어본 달, 이번 달): 걸음 기록 없음'], ['11월은?', '(물어본 달): 걸음 기록 없음'], ['7월 3일엔?', '(물어본 날): 기록 없음'], ['2024년엔 얼마나 걸었어?', '물어본 해(그해): 걸음 기록 없음']])
      expect(request(q, { ctx: late }).body.notes.some((n) => n.text.includes(mark)), q).toBe(true)
  })
})

describe('이름과 날짜는 이름표로', () => {
  it('질문 · 초안 · 앞 대화 · 쪽지 어디에도 닉네임 · 소울메이트 · 정확한 날짜 · 달이 없다', () => {
    const talk = ['내가 누구게?', '나랑 비슷한 사람 있어?', '6월 1일에 뭐 했어?', '2026-05-30은 어땠어?', '4월엔 얼마나 걸었어?', '창고지기가 제일 많이 걸은 날은?']
    for (const q of ['산책 대장아, 6월 3일(수)에 뭐 했어?', '산책대장이랑 걷는나무 님은 얼마나 닮았어?', '다음은?', '2026.06.01 어땠어?', '3일에 뭐 했어?', '창고지기 이름 알아?']) {
      const sent = JSON.stringify(request(q, { talk }).body)
      expect(sent, q).not.toMatch(/산책\s*대장|창고지기|걷는나무/)
      expect(sent.replace(/\d+일 (?:걸었고|같이|평균|중)/g, ''), q).not.toMatch(DATE_LIKE)
      expect(sent, q).not.toMatch(/\([월화수목금토일]\)/)
    }
    const r = request('산책대장이는 6월 1일에 얼마나 걸었어?')
    expect(r.body.question).toMatch(/^\{nick\}이는 \{d\d+\}에 얼마나 걸었어\?$/)
    expect(r.body).toMatchObject({ nick: true, mate: true, speaker: '하루' })
    expect(note(r, 'mate')).toMatch(/\{mate\}: 91% 닮음\. \{mate\}도 저녁에/)
  })

  it('닉네임이 없으면 없다고 알리고, 답하는 펫 이름이 날짜 모양이면 보내지 않는다', () => {
    expect(request('안녕', { names: {} }).body.nick).toBe(false)
    expect(request('안녕', { ctx: { ...APP, hero: { id: 'x', name: '8월 29일' } } }).body.speaker).toBeNull()
  })

  it('평범한 낱말과 같은 닉네임은 부를 때만, 펫 이름과 같으면 펫으로 본다', () => {
    expect(hideName('하루에 얼마나 걸어, 하루야?', '하루', 'nick')).toBe('하루에 얼마나 걸어, {nick}야?')
    expect(hideName('산책 대장님, Coco랑 coco', 'coco', 'nick')).toBe('산책 대장님, {nick}랑 {nick}')
    const r = request('모찌랑 며칠 걸었어?', { names: { nick: ['모찌'] } })
    expect(r.body.question).toBe('모찌랑 며칠 걸었어?')
  })

  it.each([
    ['{nick아}, 안녕! {d1}이 최고야', '콩콩아, 안녕! 8월 29일이 최고야', '콩콩'],
    ['{nick아}, {nick은} 멋져', '모모야, 모모는 멋져', '모모'],
    ['{nick}이랑 {nick이잖아}!', '모모랑 모모잖아!', '모모'],
    ['{nick이랑} {nick은} {nick아}', '산책이랑 산책이는 산책이야', '산책이'], // '이'로 끝나도 받침이 없다
    ['{nick이잖아}! {nick의} 하루', '콩콩이잖아! 콩콩의 하루', '콩콩'],
    ['{mate}랑 닮았어. {mate} 님은 저녁에 걸어', '걷는나무 님이랑 닮았어. 걷는나무 님은 저녁에 걸어', '콩콩'],
    ['{d1}는 {d1}야. {d1}였어', '8월 29일은 8월 29일이야. 8월 29일이었어', '콩콩'],
    ['{d9}에도, {m9}엔 {x}', '그날에도, 그달엔', '콩콩'],
  ])('조사 맞추기: %s', (text, want, nick) => {
    expect(fillTags(text, (t) => ({ d1: '8월 29일' })[t] ?? null, { nick, mate: '걷는나무' })).toBe(want)
  })

  it.each([
    ['나는 {nick아} 옆에서 졸졸 따라갈게', '나는 콩콩 옆에서 졸졸 따라갈게', '콩콩'],
    ['나는 {nick}아 옆에서 걸을게', '나는 콩콩 옆에서 걸을게', '콩콩'],
    ['오늘도 {nick아} 발걸음이 좋아', '오늘도 모모 발걸음이 좋아', '모모'],
    ['{nick아}, 안녕!', '콩콩아, 안녕!', '콩콩'],
    ['{nick아} 안녕', '콩콩아 안녕', '콩콩'],
    ['고마워, {nick아}!', '고마워, 콩콩아!', '콩콩'],
    ['잘 자 {nick아}~ 내일 또 걷자', '잘 자 모모야~ 내일 또 걷자', '모모'],
    ['정말 고마워 {nick아}', '정말 고마워 콩콩아', '콩콩'],
    ['신난다! {nick아} 우리 또 걷자', '신난다! 콩콩아 우리 또 걷자', '콩콩'], // 새 문장의 첫머리
  ])('부르는 말은 부르는 자리에만: %s', (text, want, nick) => {
    expect(fillTags(text, () => null, { nick })).toBe(want)
  })

  it('닉네임이 없는데 이름표가 오면 지운다', () => {
    expect(fillTags('{nick아}, 안녕!', () => null)).toBe('안녕!')
  })
})

describe('또래 쪽지', () => {
  const peer = (me) => note(request('또래보다 많이 걸어?', { ctx: contextOf([], { overview: { ...overview, me: { ...overview.me, ...me } } }) }), 'peer')
  it('등수와 평균이 엇갈리면 까닭을 한 줄 넣는다', () => {
    expect(peer({ percentile: 56, avg_steps: 7491, vs_peer_pct: -4 })).toMatch(/상위 44%, 또래 평균보다 하루 309걸음 덜 걸음, 또래 평균보다 4% 덜 걸음\. 많이 걷는 몇 사람이 평균을 끌어올려서, 등수는 가운데보다 위인데 평균보다는 적다\./)
    expect(peer({ percentile: 40, avg_steps: 7900, vs_peer_pct: 1 })).toMatch(/상위 60%.*적게 걷는 몇 사람이 평균을 끌어내려서, 등수는 가운데보다 아래인데 평균보다는 많다\./)
    expect(peer({})).not.toContain('몇 사람')
  })
})

describe('앞 대화', () => {
  it('최근 6번 주고받은 말만, 날짜는 이름표로 보낸다. 순위는 규칙 답이 초안으로 간다', () => {
    const r = request('다음은?', { talk: ['ㅎㅇ', '뭐해?', '안녕', '하루에 얼마나 걸어?', '심심해', '상장 몇 장 받았어?', '제일 많이 걸은 날은?'] })
    expect(r.body.history).toHaveLength(12)
    expect(r.body.history[0].text).toBe('뭐해?')
    expect(r.body.history.at(-1).text).toMatch(/\{d\d+\}이 최고야! 그날 10,800걸음/)
    expect(r.body.draft).toMatch(/두 번째는 \{d\d+\}이야\. 10,700걸음/)
  })

  it('"그날 누구랑?"에는 방금 이야기한 날의 쪽지를 넣는다', () => {
    const r = request('그날 누구랑 걸었어?', { talk: ['6월 1일에 얼마나 걸었어?'] })
    expect(r.body.notes.find((n) => n.text.includes('방금 이야기한 날')).text).toMatch(/10,800걸음.*하루랑 같이 걸음/)
  })

  it('기다리는 말 · 보내지 않기로 한 말 · (앱 기록만일 때) 장소 이야기는 붙이지 않는다', () => {
    const messages = [{ role: 'me', text: '비밀이름', secret: true }, { role: 'me', text: '강릉 언제 갔어?', place: true }, { role: 'pet', text: '강릉엔 안 갔어', place: true }, { role: 'pet', text: '생각하는 중', waiting: true }, { role: 'me', text: '고마워' }]
    const body = (scope) => askRequest('심심해', { ctx: APP, rule: null, messages, scope }).body
    expect(body('app').history).toEqual([{ role: 'me', text: '고마워' }])
    expect(body('place').history.map((h) => h.text)).toEqual(['강릉 언제 갔어?', '강릉엔 안 갔어', '고마워'])
  })

  it('가벼운 말 · 못 알아들은 말에는 초안을 보내지 않고, 기록에 없는 것을 물으면 보낸다', () => {
    expect(request('심심해').body.draft).toBeNull()
    expect(request('우주는 왜 까매?').body.draft).toBeNull()
    expect(request('오늘 날씨 어때?').body.draft).toContain('모르겠어')
    expect(request('다음은?').body.draft).toBeNull()
  })
})

describe('장소가 들어가는 것(scope: place)', () => {
  const ask = (q, more) => request(q, { ctx: FILE, scope: 'place', ...more })
  it('동의한 사람의 요청에만 consent와 도시 이름 · 여행 · km 쪽지가 들어간다. 가게 이름과 좌표는 없다', () => {
    const r = ask('여행 언제 갔어?')
    expect(r.body).toMatchObject({ scope: 'place', consent: true })
    expect(note(r, 'trips')).toMatch(/여행한 날 2일: \{d\d+\} 오사카/)
    expect(note(r, 'places')).toBe('여행 간 곳: 오사카 2일.')
    expect(note(r, 'km')).toContain('21.6km')
    expect(r.body.notes.some((n) => n.id.startsWith('route-') && /오사카 여행, 지도에 남은 걷기 9\.1km/.test(n.text))).toBe(true)
    for (const q of ['도톤보리 카페 언제 갔어?', '5월 4일엔 뭐 했어?', '집에서 제일 먼 곳은?']) expect(JSON.stringify(ask(q).body), q).not.toMatch(/도톤보리|카페|34\.\d|135\.\d|36\.\d|127\.\d|lat|lon|집에서 \d/)
    expect(request('여행 언제 갔어?', { ctx: APP }).body.consent).toBeUndefined()
  })

  it('도시 안의 이름(잠실 · 남산)은 도시 이름으로 바꿔 보낸다', () => {
    const { lat, lon } = CITIES.find((c) => c.name === '잠실')
    const ctx = contextOf([...Array.from({ length: 5 }, (_, i) => googleDay(addDays('2026-05-20', i), 2000)), googleDay('2026-06-03', 9000, { lat, lon })])
    const r = request('잠실 간 날은?', { ctx, scope: 'place', talk: ['제일 멀리 간 곳은?'] })
    expect(r.body.question).toBe('서울 간 날은?')
    expect(JSON.stringify(r.body)).not.toContain('잠실')
  })

  it('장소 · 여행 · km를 묻는 말인지 가린다(동의하지 않았으면 규칙이 답한다)', () => {
    const is = (q, ctx = APP, before = null) => asksPlace(q, converse(q, ctx, before), ctx.days, before)
    const shown = (q, ctx) => isPlaceTalk(q, converse(q, ctx, null), ctx.days)
    for (const q of ['여행 간 날 알려 줘', '부산 언제 갔어?', '몇 km 걸었어?', '5킬로 넘게 걸은 날은?', '어디 어디 갔었어?', '제일 멀리 간 곳은?', '비행기 탄 날은?']) expect(is(q), q).toBe(true)
    for (const q of ['심심해', '제일 많이 걸은 날은?', '오늘 얼마나 걸었어?', '우리 놀러 가자', '나는 무슨 유형이야?', '다음 상장은 뭐야?']) expect(is(q), q).toBe(false)
    expect(is('도톤보리 카페 좋았지?', FILE)).toBe(true) // 파일의 가게 이름
    // 규칙 답에 km와 도시가 들어 있어도 질문에 없으면 앱 기록만으로 AI가 답한다. 그 규칙 답은 앞 대화로 보내지 않는다
    for (const q of ['5월 5일엔 뭐 했어?', '총 몇 걸음이야?', '5월은?', '이번 달 얼마나 걸었어?']) {
      expect(is(q, FILE), q).toBe(false)
      expect(shown(q, FILE), q).toBe(true)
    }
    // 앞 이야기가 장소 · 여행이던 이어 묻기는 규칙으로
    for (const [first, then] of [['제일 멀리 간 곳은?', '그날 누구랑 걸었어?'], ['여행 간 날은?', '또 있어?'], ['몇 km 걸었어?', '5월은?'], ['놀러 간 날은?', '또 있어?']]) expect(is(then, FILE, converse(first, FILE, null).memory), then).toBe(true)
    expect(is('5월은?', FILE, converse('총 몇 걸음이야?', FILE, null).memory)).toBe(false)
    expect(is('심심해', FILE, converse('여행 간 날은?', FILE, null).memory)).toBe(false)
  })
})

describe('받은 답', () => {
  const r = request('제일 많이 걸은 날은?')
  const ref = /\{(d\d+)\}/.exec(note(r, 'most-1'))[1]
  const give = (res, req = r, ctx = APP) => aiAnswer({ source: 'ai', expression: 'happy', sources: [], used: [], next: [], ...res }, req, { days: ctx.days })

  it('이름표를 되돌리고, 근거는 고른 날과 답에 나온 날 중 일기에 있는 날만', () => {
    const a = give({ answer: `{nick아}, {${ref}}이 최고야! {d88}도 좋았어.`, sources: [ref, 'd88'] })
    expect(a.text).toBe('산책대장아, 6월 1일이 최고야! 그날도 좋았어.')
    expect(a.evidence).toEqual([{ date: '2026-06-01', label: '6월 1일', note: '10,800걸음' }])
    expect(give({ answer: `{${ref}}이야` }).evidence.map((e) => e.date)).toEqual(['2026-06-01'])
    expect(give({ answer: '같이 걷자!', expression: 'party' })).toMatchObject({ text: '같이 걷자!', expression: 'neutral', evidence: [], local: true, note: null })
  })

  it('근거에 적는 값은 어느 질문이든 그날 걸음 수다(앱 걸음이 없는 날만 km)', () => {
    for (const [q, scope] of [['6월 3일엔 뭐 했어?', 'app'], ['6월 3일엔 뭐 했어?', 'place'], ['오사카에 간 날은?', 'place']]) {
      const asked = request(q, { ctx: FILE, scope })
      const tag = (iso) => /\{(d\d+)\}/.exec(asked.tags.d(iso))[1]
      const a = give({ answer: '좋았어!', sources: [tag('2026-06-03'), tag('2026-05-04'), tag('2026-04-20')] }, asked, FILE)
      expect(a.evidence.map((e) => e.note), q).toEqual(['6,200걸음', expect.stringMatching(/^[\d,]+걸음$/), '3.1km'])
    }
  })

  it('쓴 쪽지 중 통계가 있으면 막대 · 숫자 칸을 붙인다', () => {
    const a = give({ answer: '또래보다 더 걸어!', used: ['most-1', 'peer'] })
    expect(a).toMatchObject({ stat: true, note: { unit: '걸음', bars: [{ label: '나', value: 8200 }, { label: '또래 평균', value: 7800 }] } })
    expect(give({ answer: '비슷한 사람들도 저녁에 걸어', used: ['similar'] }).note.tiles[0]).toEqual({ label: '하루 평균', value: '7,900걸음' })
    expect(give({ answer: '최고야', used: ['most-1'] }).note).toBeNull()
  })

  it('이어서 물을 질문 2개: 이름표를 되돌리고, 앱 기록만일 때 장소 질문과 기록에 없는 질문은 뺀다', () => {
    expect(give({ answer: '좋아', next: ['여행 언제 갔어?', '오늘 날씨는?', '{m1}엔 얼마나 걸었어?', '다음은?', '또?'] }).next).toEqual(['6월엔 얼마나 걸었어?', '다음은?'])
  })

  it('규칙 답이거나 모양이 틀리면 null', () => {
    expect(give({ source: 'rule', answer: null })).toBeNull()
    expect(give({ answer: ['x'] })).toBeNull()
    expect(give({ answer: '{nick아}' }, { ...r, tags: makeTags([], { today: TODAY }) })).toBeNull()
  })

  it('AI가 규칙과 다른 날을 말했으면 다음 말은 그날에서 이어진다', () => {
    const at = (date) => ({ evidence: [{ date }] })
    expect(memoryAfter(at('2026-06-01'), r.rule)).toBe(r.rule.memory)
    expect(memoryAfter({ evidence: [] }, r.rule)).toBe(r.rule.memory)
    expect(memoryAfter(at('2026-05-02'), r.rule)).toEqual({ kind: 'day', date: '2026-05-02' })
    expect(memoryAfter(at('2026-05-02'), { unclear: true, memory: null })).toEqual({ kind: 'day', date: '2026-05-02' })
  })
})

describe('날짜 가리기: 읽을 수 있는 날짜는 모두 가려진다', () => {
  // 서버(insight/tests/test_units.py)와 같은 예시
  const tags = () => makeTags([{ date: '2026-08-29' }, { date: '2026-10-24' }], { today: '2026-11-01' })
  it.each([
    ['10.24에 뭐 했어?', '{d1}에 뭐 했어?'],
    ['8.29일 어땠어?', '{d1} 어땠어?'],
    ['2026.08.29에 뭐 했어?', '{d1}에 뭐 했어?'],
    ['20260829에 갔던 곳', '{d1}에 갔던 곳'],
    ['2026-08에 많이 걸었어?', '{m1}에 많이 걸었어?'],
    ['29일에 어디 갔어?', '그날에 어디 갔어?'],
    ['8월에는 29일(토)에 걸었어', '{m1}에는 {d1}에 걸었어'],
    ['집에서 약 774km 떨어진 곳', '떨어진 곳'],
    ['35.1234, 129.0567', ''],
    ['1월 5일과 11월 5일', '{d1}과 {d2}'],
    ['2025년에 많이 걸었어?', '그해에 많이 걸었어?'],
  ])('%s → %s', (text, want) => expect(tags().hide(text)).toBe(want))

  it('연도 없는 날은 일기에 있는 가장 최근 해로 되돌린다', () => {
    const t = makeTags([{ date: '2025-08-29' }, { date: '2026-03-01' }], { today: '2026-11-01' })
    t.hide('8월 29일이랑 12월 25일, 8월')
    expect([t.value('d1'), t.value('d2'), t.value('m1')]).toEqual(['2025-08-29', '2025-12-25', '2025-08'])
    expect(t.show('{m1}에 많이 걸었어')).toBe('2025년 8월에 많이 걸었어') // 여러 해에 걸친 일기
  })

  it('거리 · 시간 · 며칠 · 요일은 그대로 둔다', () => {
    for (const s of ['3.5km', '1.5시간', '3일 동안', '2박 3일', '12,345걸음', '토요일에 많이 걸어?', '저녁 7시']) expect(tags().hide(s)).toBe(s)
  })
})
