import { describe, expect, it } from 'vitest'
import { buildDiary, yearReview } from '../../src/lib/diary.js'
import { CITIES } from '../../src/lib/places.js'
import { DUNNO, UNCLEAR, askPet, suggestionsFor } from '../../src/lib/petAsk.js'

const at = (date, h) => Date.parse(`${date}T${String(h).padStart(2, '0')}:00:00+09:00`)
const P = { lat: 36.9, lon: 128.3 }
function tday(date, walk, { flying = false } = {}) {
  const moves = [{ start: at(date, 18), end: at(date, 19), mode: 'walking', meters: walk }]
  // 비행기: 집 가까운 공항 → 오사카 쪽(공개된 공항 · 도시 값)
  if (flying) moves.push({ start: at(date, 9), end: at(date, 11), mode: 'flying', meters: 300000, from: { lat: 37.46, lon: 126.44 }, to: { lat: 34.4347, lon: 135.244 } })
  return {
    date,
    visits: [{ start: at(date, 1), end: at(date, 9), ...P }, { start: at(date, 10), end: at(date, 12), lat: P.lat + 0.01, lon: P.lon }],
    moves,
    track: [0, 1, 2].map((i) => ({ t: at(date, 18) + i * 60000, lat: P.lat + i * 0.001, lon: P.lon })),
    walkMeters: walk,
    hasRoute: true,
  }
}
const days = buildDiary(
  [tday('2026-08-01', 6000), tday('2026-08-02', 1000), tday('2026-08-14', 3000, { flying: true }), tday('2026-10-24', 2500), tday('2026-10-26', 400)],
  new Map([['2026-10-24', { steps: 9100 }]]),
  {
    pets: {
      byId: new Map([['haru', { id: 'haru', name: '하루', portrait: null }], ['mochi', { id: 'mochi', name: '모찌', portrait: null }]]),
      days: new Map([['2026-08-01', 'haru'], ['2026-08-02', 'haru'], ['2026-10-24', 'mochi']]),
    },
  },
)
const ctx = { days, review: yearReview(days) }
const dates = new Set(days.map((d) => d.date))

describe('askPet', () => {
  it('특정 날짜는 그날 일기로 답하고 근거로 그날을 준다', () => {
    const a = askPet('10월 24일엔 뭐 했어?', ctx)
    expect(a.answer).toContain('2.5km')
    expect(a.answer).toContain('9,100걸음')
    expect(a.evidence.map((e) => e.date)).toEqual(['2026-10-24'])
    expect(a.expression).toBe(days[3].mood)
  })

  it('일기에 없는 날짜·주제는 지어내지 않고 모른다고 한다', () => {
    for (const q of ['3월 3일엔?', '몸무게 얼마야?', '오늘 날씨 어때?']) {
      const a = askPet(q, ctx)
      expect(a.answer).toContain(DUNNO)
      expect(a.evidence).toEqual([])
      expect(a.expression).toBe('sad')
    }
  })

  it('못 알아들은 말은 "일기에 없다"고 하지 않는다', () => {
    const a = askPet('고양이 좋아해?', ctx)
    expect(a).toMatchObject({ answer: UNCLEAR, unclear: true, evidence: [] })
    expect(a.answer).not.toContain('모르겠어')
  })

  it('제일 많이 걸은 날, 앱 걸음 최고', () => {
    expect(askPet('제일 많이 걸은 날은?', ctx).evidence[0].date).toBe('2026-08-01')
    const s = askPet('걸음 수가 가장 많았던 날?', ctx)
    expect(s.evidence[0].date).toBe('2026-10-24')
  })

  it('여행 · 달 · 주말 · 합계', () => {
    const trip = askPet('여행 간 날 알려 줘', ctx)
    expect(trip.evidence.map((e) => e.date)).toEqual(['2026-08-14'])
    expect(trip.expression).toBe('surprised')
    const aug = askPet('8월엔 얼마나 걸었어?', ctx)
    expect(aug.answer).toContain('3일')
    expect(aug.answer).toContain('10km')
    expect(askPet('주말이랑 평일 중 언제 더 걸어?', ctx).answer).toMatch(/주말|평일/)
    expect(askPet('올해 다 합치면?', ctx).answer).toContain('12.9km')
  })

  it('근거 날짜는 언제나 일기 안의 날짜다', () => {
    for (const q of suggestionsFor(ctx)) for (const e of askPet(q, ctx).evidence) expect(dates.has(e.date)).toBe(true)
  })

  it('예시 질문은 일기에 있는 달·날짜로 만든다', () => {
    const s = suggestionsFor(ctx)
    expect(s).toContain('8월엔 얼마나 걸었어?')
    expect(s).toContain('10월 26일엔 뭐 했어?')
    expect(s).toContain('누구랑 제일 많이 걸었어?')
    expect(suggestionsFor({ days: [], review: null })).toEqual(['제일 많이 걸은 날은?', '주말이랑 평일 중 언제 더 걸어?', '다 합치면 얼마나 걸었어?', '제일 적게 걸은 날은?'])
  })

  it('추천 질문은 모두 규칙 답이 있다(모른다고 하지 않는다)', () => {
    for (const q of suggestionsFor(ctx)) expect(askPet(q, ctx).answer, q).not.toContain(DUNNO)
  })

  it('같이 걸은 펫: 가장 많이 같이 걸은 펫과 그 펫이랑 걸은 날', () => {
    const a = askPet('누구랑 제일 많이 걸었어?', ctx)
    expect(a.answer).toContain('하루랑 제일 많이 걸었어! 2일')
    expect(a.answer).toContain('모찌 1일')
    expect(a.evidence.map((e) => e.date)).toEqual(['2026-08-01', '2026-08-02'])
    const none = buildDiary([tday('2026-08-01', 100)])
    expect(askPet('누구랑 걸었어?', { days: none, review: yearReview(none) }).answer).toContain(DUNNO)
  })

  it('빈 질문 · 빈 일기', () => {
    expect(askPet('  ', ctx).evidence).toEqual([])
    expect(askPet('8월?', { days: [], review: null }).answer).toContain(DUNNO)
  })
})

describe('장소로 묻기', () => {
  // 오사카 중심 근처(공개된 도시 중심 값)로 간 날 하나가 있는 일기
  const OSAKA = { lat: 34.69, lon: 135.5 }
  const trip = tday('2026-08-28', 4000, { flying: true })
  trip.visits.push({ start: at('2026-08-28', 13), end: at('2026-08-28', 16), ...OSAKA, name: null, place: null })
  trip.track = trip.track.map((p, i) => ({ ...p, lat: OSAKA.lat + i * 0.001, lon: OSAKA.lon }))
  const list = buildDiary([tday('2026-08-01', 6000), tday('2026-08-02', 1000), trip, tday('2026-10-24', 2500)])
  const c = { days: list, review: yearReview(list) }

  it('일기에 있는 도시는 그날을 찾아 답한다(오사카가 있는데 "없어"라고 하지 않는다)', () => {
    for (const q of ['오사카', '오사카 갔던 날 알려 줘', '오사카에서 얼마나 걸었어?']) {
      const a = askPet(q, c)
      expect(a.answer, q).toContain('오사카')
      expect(a.answer, q).not.toContain(DUNNO)
      expect(a.evidence.map((e) => e.date), q).toEqual(['2026-08-28'])
    }
  })

  it('표에 있지만 간 적 없는 곳은 그곳 이름을 말하며 없다고 한다', () => {
    const a = askPet('가평은?', c)
    expect(a.answer).toContain('가평에 간 날은 일기에 없어')
    expect(a.evidence).toEqual([])
  })

  it('흔한 낱말과 같은 이름은 간 날이 없으면 장소로 보지 않는다', () => {
    expect(askPet('다른 나라 간 날 있어?', c).answer).not.toContain('나라에 간 날은')
  })

  it('어디 갔었는지 · 날짜 답에 장소 이름', () => {
    const where = askPet('어디 어디 갔었어?', c)
    expect(where.answer).toContain('오사카')
    expect(where.evidence.map((e) => e.date)).toEqual(['2026-08-28'])
    expect(askPet('8월 28일엔 뭐 했어?', c).answer).toContain('비행기를 타고 오사카에 갔었어!')
    expect(suggestionsFor(c)).toContain('오사카에 간 날은?')
  })
})

describe('askPet 범위 · 장소 규칙', () => {
  it('달이 들어간 질문은 그 달 안에서만 찾고, 근거 쪽지도 그 달 날짜만 보여 준다', () => {
    const a = askPet('8월에 제일 많이 걸은 날은?', ctx)
    expect(a.answer).toContain('8월에는 1일(토)에') // "8월에는 8월 1일"이라고 되풀이하지 않는다
    expect(a.evidence.length).toBeGreaterThan(0)
    expect(a.evidence.every((e) => e.date.slice(5, 7) === '08')).toBe(true)
    const b = askPet('10월에 제일 적게 걸은 날은?', ctx)
    expect(b.evidence.every((e) => e.date.slice(5, 7) === '10')).toBe(true)
  })

  it('여러 해에 걸친 일기에서 연도 없이 달을 물으면 어느 해인지 되묻고, 연도를 주면 그 해만 본다', () => {
    const two = buildDiary([tday('2025-08-03', 9000), tday('2025-08-04', 500), tday('2026-08-01', 6000), tday('2026-08-02', 1000)], new Map())
    const c2 = { days: two, review: yearReview(two) }
    const ask = askPet('8월에 제일 많이 걸은 날은?', c2)
    expect(ask.askYear).toBe(true)
    expect(ask.answer).toContain('2025년')
    expect(ask.answer).toContain('2026년')
    expect(ask.evidence).toEqual([])
    const y = askPet('2026년 8월에 제일 많이 걸은 날은?', c2)
    expect(y.answer).toContain('1일(토)에')
    expect(y.evidence.every((e) => e.date.startsWith('2026-08'))).toBe(true)
    expect(askPet('8월 3일엔 뭐 했어?', c2).evidence.map((e) => e.date)).toEqual(['2025-08-03'])
    expect(askPet('2024년엔 얼마나 걸었어?', c2).answer).toContain(DUNNO)
    expect(suggestionsFor(c2).some((s) => /^20\d\d년 \d+월엔/.test(s))).toBe(true)
  })

  it('"3.5km", "이천 보"는 날짜나 도시로 읽지 않는다', () => {
    const a = askPet('3.5km 넘게 걸은 날 중 제일 많이 걸은 날은?', ctx)
    expect(a.answer).not.toContain('3월 5일')
    expect(a.evidence.some((e) => e.date === '2026-08-01')).toBe(true)
    const b = askPet('이천 보 넘게 걸은 날은 며칠이야?', ctx)
    expect(b.answer).not.toContain('이천에')
  })

  it('방문이 0곳이면 "0곳에 들렀어"라고 하지 않고, 짧게 걸은 날에 "신났어"를 쓰지 않는다', () => {
    const bare = buildDiary([{ ...tday('2026-08-01', 800), visits: [] }], new Map())
    const c3 = { days: bare, review: yearReview(bare) }
    expect(askPet('8월 1일엔 뭐 했어?', c3).answer).not.toContain('0곳')
    const best = askPet('제일 많이 걸은 날은?', c3)
    expect(best.answer).not.toContain('신났')
    expect(best.expression).toBe('calm')
  })

  it('장소 질문은 머문 곳만 센다(기차로 지나가기만 한 도시 제외)', () => {
    // 지어낸 경로: 집 → 부산(머묾). 지나가는 길에 대전 · 대구 근처 경로 점만 있다
    const pass = {
      date: '2026-09-01',
      visits: [{ start: at('2026-09-01', 12), end: at('2026-09-01', 18), lat: 35.16, lon: 129.16 }],
      moves: [{ start: at('2026-09-01', 8), end: at('2026-09-01', 11), mode: 'transit', meters: 280000 }],
      track: [
        { t: at('2026-09-01', 8), lat: 37.55, lon: 126.97 },
        { t: at('2026-09-01', 9), lat: 35.87, lon: 128.6 }, // 대구 근처를 지나감
        { t: at('2026-09-01', 11), lat: 35.16, lon: 129.16 },
      ],
      walkMeters: 3000,
      hasRoute: true,
    }
    const pd = buildDiary([tday('2026-08-01', 6000), pass], new Map())
    const c4 = { days: pd, review: yearReview(pd) }
    expect(askPet('부산에 간 날은?', c4).evidence.map((e) => e.date)).toEqual(['2026-09-01'])
    expect(askPet('대구에 간 날은?', c4).answer).toContain('일기에 없어')
  })
})

describe('간 도시 판정', () => {
  // 표에 있는 도시 중심(공개 값)에 머문 지어낸 날들
  const by = (name) => { const { lat, lon } = CITIES.find((c) => c.name === name); return { lat, lon } }
  const go = (date, ...names) => ({
    date,
    visits: names.map((n, i) => ({ start: at(date, 9 + i * 2), end: at(date, 10 + i * 2), ...by(n), name: null, place: null })),
    moves: [{ start: at(date, 18), end: at(date, 19), mode: 'walking', meters: 4000 }],
    track: [], walkMeters: 4000, hasRoute: false,
  })
  const home = ['2026-07-01', '2026-07-02', '2026-07-03', '2026-07-04', '2026-07-05', '2026-07-06'].map((d) => tday(d, 1000))
  const make = (...list) => {
    const ds = buildDiary([...home, ...list])
    return { days: ds, review: yearReview(ds) }
  }
  const trip = make(go('2026-08-20', '서울'), go('2026-08-26', '잠실'), go('2026-08-28', '간사이공항', '오사카'), go('2026-10-25', '안양'), go('2026-11-26', '남산', '여의도'))
  const when = (q) => askPet(q, trip).evidence.map((e) => e.date)

  it('30km 안이어도 다른 도시면 간 날이 아니다: 가장 가까운 날 하나만 실제 곳 이름으로', () => {
    const a = askPet('수원 간 날은?', trip)
    expect(a.answer).toBe('수원에 간 날은 일기에 없어. 제일 가까이 간 건 10월 25일 안양이야!')
    expect(a.evidence).toEqual([{ date: '2026-10-25', label: '10월 25일', note: '안양 · 4km' }])
    expect(askPet('성남 간 날은?', trip).answer).toContain('제일 가까이 간 건 8월 26일 잠실이야!')
  })

  it('가장 가까운 곳에 이름이 없으면 날짜까지만 말한다', () => {
    // 고베에서 20km 넘게 떨어진 바다 위(지어낸 값): 어느 도시에도 속하지 않는다
    const near = { ...go('2026-08-28'), visits: [{ start: at('2026-08-28', 9), end: at('2026-08-28', 12), lat: 34.47, lon: 135.1, name: null, place: null }] }
    const a = askPet('고베 간 날은?', make(near))
    expect(a.answer).toBe('고베에 간 날은 일기에 없어. 제일 가까이 간 건 8월 28일이야!')
    expect(a.evidence).toEqual([{ date: '2026-08-28', label: '8월 28일', note: '4km' }])
  })

  it('어디 어디 갔었어: 도시 안의 곳은 그 도시 하나로, 달을 물으면 "8월에 멀리 간 곳은"', () => {
    expect(askPet('어디 어디 갔었어?', trip).answer).toBe('멀리 간 곳은 서울, 오사카, 안양이야!')
    expect(askPet('8월에 어디 어디 갔었어?', trip).answer).toBe('8월에 멀리 간 곳은 서울, 오사카야!')
    // 다른 답도 "8월에는 …은"처럼 겹치지 않는다
    for (const q of ['8월에 여행 간 날은?', '8월에 제일 멀리 간 곳은?', '8월에 며칠 걸었어?', '8월에 기분 좋았던 날은?', '9월에 어디 갔어?', '7월에 여행 갔어?', '7월에 제일 멀리 간 곳은?']) expect(askPet(q, trip).answer, q).not.toMatch(/월에는 \S*(?: \S+){0,4}(?:은|는) /)
  })

  it('도시에 속한 곳은 그 도시로 센다', () => {
    expect(when('서울 간 날은?')).toEqual(['2026-08-20', '2026-08-26', '2026-11-26'])
    expect(askPet('서울 간 날은?', trip).evidence.map((e) => e.note)).toEqual(['서울 · 4km', '서울 잠실 · 4km', '서울 남산 · 4km'])
    expect(when('잠실 간 날은?')).toEqual(['2026-08-26'])
    expect(when('오사카 간 날은?')).toEqual(['2026-08-28'])
    expect(askPet('부산 간 날은?', trip)).toMatchObject({ evidence: [] })
    expect(askPet('고베 간 날은?', trip).answer).toContain('고베에 간 날은 일기에 없어')
    expect(suggestionsFor(trip)).toContain('서울에 간 날은?')
    expect(suggestionsFor(trip)).not.toContain('잠실에 간 날은?')
  })

  it('여러 날의 거리는 "그 3일 동안 모두"라고 말한다', () => {
    expect(askPet('서울 간 날은?', trip).answer).toContain('서울에는 3일 있었어. 처음은 8월 20일이었고, 그 3일 동안 모두 12km 걸었어!')
    expect(askPet('8월에 서울 간 날은?', trip).answer).toContain('8월에 서울에는 2일 있었어')
  })

  it('흔한 낱말과 같은 이름은 간 날이 있을 때만 장소로 본다', () => {
    expect(askPet('나라 간 날은?', trip).answer).toContain(DUNNO)
    expect(askPet('나라 간 날은?', make(go('2026-08-30', '나라'))).evidence.map((e) => e.date)).toEqual(['2026-08-30'])
  })

  it('추천 질문의 도시는 물어보면 간 날이 나온다', () => {
    for (const q of suggestionsFor(trip).filter((x) => x.endsWith('간 날은?'))) expect(askPet(q, trip).answer, q).not.toContain('일기에 없어')
  })

  it('멀리 간 곳이 5곳을 넘으면 "말고도 N곳 더 있어!"', () => {
    const lots = make(...['서울', '부산', '여수', '강릉', '경주', '속초', '제주'].map((n, i) => go(`2026-08-1${i}`, n)))
    expect(askPet('어디 어디 갔었어?', lots).answer).toBe('멀리 간 곳은 서울, 부산, 여수, 강릉, 경주 말고도 2곳 더 있어!')
  })

  it('집에서 제일 먼 곳: 이름과 날짜만 말하고 집에서의 거리 숫자는 넣지 않는다', () => {
    for (const q of ['집에서 제일 먼 곳은?', '제일 멀리 간 곳은 어디야?', '가장 멀리 간 날은?']) {
      const a = askPet(q, trip)
      expect(a.answer, q).toBe('제일 멀리 간 곳은 오사카야! 8월 28일(금)에 갔었어.')
      expect(a.evidence.map((e) => e.date)).toEqual(['2026-08-28'])
      expect(JSON.stringify(a)).not.toMatch(/\d{3,}km/)
    }
    expect(askPet('제일 멀리 걸은 날은?', trip).answer).not.toContain('제일 멀리 간 곳')
    expect(askPet('집에서 제일 먼 곳은?', make()).answer).toContain(DUNNO)
  })
})

describe('날짜 답', () => {
  it('점 · 붙여 쓴 날짜도 그날로 읽는다', () => {
    for (const q of ['10.24에 뭐 했어?', '2026.10.24에 뭐 했어?', '2026.10.24 어땠어?', '20261024에 갔던 곳', '10.24일 어땠어?', '10월엔 24일에 뭐 했어?']) {
      expect(askPet(q, ctx).evidence.map((e) => e.date), q).toEqual(['2026-10-24'])
    }
  })

  it('돌아온 날은 돌아왔다고, 방향을 모르면 비행기를 탔다고만 말한다', () => {
    const KYOTO = { lat: 35.01, lon: 135.77 }
    const back = tday('2026-08-31', 4000)
    back.visits = [{ start: at('2026-08-31', 1), end: at('2026-08-31', 9), ...KYOTO, name: null, place: null }]
    back.track = [0, 1, 2].map((i) => ({ t: at('2026-08-31', 8) + i * 60000, lat: KYOTO.lat + i * 0.001, lon: KYOTO.lon }))
    const leg = { start: at('2026-08-31', 12), end: at('2026-08-31', 14), mode: 'flying', meters: 800000 }
    const ask = (from, to) => {
      const ds = buildDiary([tday('2026-08-01', 1000), tday('2026-08-02', 1000), tday('2026-08-03', 1000), { ...back, moves: [{ ...leg, from, to }] }])
      return askPet('8월 31일엔 뭐 했어?', { days: ds, review: yearReview(ds) }).answer
    }
    expect(ask({ lat: 34.4347, lon: 135.244 }, { lat: 37.46, lon: 126.44 })).toContain('교토에서 비행기를 타고 돌아왔어!')
    expect(ask(null, null)).not.toMatch(/갔었|돌아왔|다녀왔/)
  })

  it('들른 곳은 집을 빼고 세고, 앱 걸음이 훨씬 많으면 둘 다 말한다', () => {
    const d = tday('2026-12-05', 1000)
    d.visits = [{ start: at('2026-12-05', 1), end: at('2026-12-05', 13), ...P, name: null, place: 'home' }, { start: at('2026-12-05', 14), end: at('2026-12-05', 15), lat: P.lat + 0.03, lon: P.lon, name: null, place: null }]
    const ds = buildDiary([d], new Map([['2026-12-05', { steps: 5877 }]]))
    const a = askPet('12월 5일엔 뭐 했어?', { days: ds, review: yearReview(ds) }).answer
    expect(a).toBe('12월 5일(토)은 타임라인에 걷기가 1km만 남았지만, 앱에는 5,877걸음이 남았어. 한 곳에 들렀어.')
  })
})
