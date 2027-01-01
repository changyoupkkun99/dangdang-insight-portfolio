import { describe, expect, it } from 'vitest'
import { buildAwards } from '../../src/lib/awards.js'
import { yearReview } from '../../src/lib/diary.js'
import { askRequest, dropNickname } from '../../src/lib/diaryAi.js'
import { DUNNO, UNCLEAR, askPet } from '../../src/lib/petAsk.js'
import { ABOUT_ME, askDiary } from '../../src/lib/statAsk.js'
import { appRecords, diaryOf, googleDay } from './appDiary.fixtures.js'

// 지어낸 앱 기록과 지어낸 통계 응답
const TODAY = '2026-06-10' // 수요일
const PETS = ['haru', 'mochi', 'haru', 'tori']
const app = appRecords('2026-05-25', Array.from({ length: 17 }, (_, i) => [i, 5000 + i * 400, PETS[i % 4], { 8: 2000, 19: 3000 + i * 400 }]))
const { days, pets } = diaryOf(app)
const awards = buildAwards(days, { today: TODAY })
const me = {
  avg_steps: 8200, total_steps: 139400, active_days: 17, weekday_avg: 8000, weekend_avg: 8800, weekend_vs_weekday_pct: 10,
  change_pct: 12, prev_avg_steps: 7300, percentile: 84, vs_peer_pct: 5, peak_hour: 19, peak_day_part: '저녁', streak_days: 17,
}
const overview = {
  has_data: true, resting: false, me,
  peers: { peers: 41, avg_steps: 7800 },
  daily: days.map((d) => ({ date: d.date, weekday: d.weekday, steps: d.steps })),
  hourly: Array.from({ length: 24 }, (_, hour) => ({ hour, avg_steps: { 8: 2000, 19: 6000 }[hour] ?? 0 })),
  weekly: [{ week_start: '2026-06-01', avg_steps: 9000, active_days: 7 }, { week_start: '2026-05-25', avg_steps: 6200, active_days: 7 }],
  soulmate: { nickname: '걷는나무', score: 0.91, reasons: ['둘 다 저녁에 가장 많이 걸어요'], match: { parts: { labels: ['아침', '저녁'], me: [25, 75] } } },
  latest_summary: { summary: { headline: '저녁형 꾸준 산책러' } },
}
const ctx = { days, review: yearReview(days, { by: 'steps', today: TODAY }), hero: { id: 'haru', name: '하루' }, nick: '콩콩', awards, pets, overview, overviewState: 'ok', today: TODAY }
const ask = (q, more = {}) => askDiary(q, { ...ctx, ...more })
const withMe = (patch, top = {}) => ({ overview: { ...overview, ...top, me: { ...me, ...patch } } })

describe('닉네임으로 묻기', () => {
  it('"내가 누구게?"는 닉네임과 함께 걸은 날 · 걸음으로 답한다', () => {
    const a = ask('내가 누구게?')
    const mine = ctx.review.pets.find((p) => p.id === 'haru')
    expect(a.answer).toContain('콩콩아, 안녕!')
    expect(a.answer).toContain(`${mine.days}일`)
    expect(a.answer).toContain(`${mine.steps.toLocaleString('ko-KR')}걸음`)
    expect(a.local).toBe(true)
  })

  it('"너는 누구야?"는 펫 자기소개다', () => {
    for (const q of ['너는 누구야?', '넌 누구니', '네 이름이 뭐야?']) {
      const a = ask(q)
      expect(a.answer).toMatch(/^나는 하루야!/)
      expect(a.local).toBe(true)
    }
  })

  it('닉네임이 없으면 이름 없이 답한다', () => {
    for (const q of ['내가 누구게?', '너는 누구야?', '안녕', '고마워', '나는 어떤 산책러야?', '힘들어']) {
      expect(ask(q, { nick: null }).answer).not.toMatch(/null|undefined|콩콩|^, /)
    }
  })
})

describe('통계 질문은 내 통계 응답의 값으로 답한다', () => {
  it('"나는 어떤 산책러야?": 한 줄 별명 + 또래 · 주말 · 요즘', () => {
    const a = ask('나는 어떤 산책러야?')
    expect(a.answer).toContain('콩콩은 저녁형 꾸준 산책러야!')
    expect(a.answer).toContain('또래 평균보다 5% 더 걸어')
    expect(a.answer).toContain('평일보다 10% 더 걸어')
    expect(a.answer).toContain('12% 늘었더라')
    expect(a).toMatchObject({ stat: true, local: true })
    expect(a.note.tiles.map((t) => t.label)).toContain('하루 평균')
  })

  it('등수와 평균이 엇갈리면 까닭을 이어 말하고, 엇갈리지 않으면 까닭을 붙이지 않는다', () => {
    const peer = (percentile, avg_steps, vs_peer_pct) => ask('또래보다 많이 걸어?', withMe({ percentile, avg_steps, vs_peer_pct })).answer
    expect(peer(56, 7491, -4)).toBe('또래 41명 중에 상위 44%야! 등수는 가운데보다 위인데, 많이 걷는 몇 사람이 평균을 끌어올려서 또래 평균보다는 하루에 309걸음 덜 걸어. 나랑 조금만 더 걸을까?')
    expect(peer(40, 7900, 1)).toMatch(/상위 60%야! 등수는 가운데보다 아래인데, 적게 걷는 몇 사람이 평균을 끌어내려서 또래 평균보다는 하루에 100걸음 더 걸어/)
    expect(peer(50, 7700, -1)).toContain('등수는 가운데쯤인데, 많이 걷는 몇 사람이')
    for (const [p, avg, pct] of [[84, 8200, 5], [20, 6000, -23], [50, 7900, 1], [56, 7800, 0], [null, 7491, -4]]) expect(peer(p, avg, pct), `${p} ${avg}`).not.toContain('몇 사람')
    // "나는 어떤 산책러야?"도 등수와 평균을 같이 보여 주므로 같게
    expect(ask('나는 어떤 산책러야?', withMe({ percentile: 56, vs_peer_pct: -4 })).answer).toContain('등수는 가운데보다 위인데, 많이 걷는 몇 사람이 평균을 끌어올려서 또래 평균보다는 4% 덜 걸어.')
    expect(ask('나는 어떤 산책러야?', withMe({ percentile: 56, vs_peer_pct: 0 })).answer).toContain('또래 평균과 비슷하게 걸어.')
  })

  it.each([
    ['또래보다 많이 걸어?', /상위 16%.*또래 평균보다 하루에 400걸음 더 걸어/],
    ['나 상위 몇 %야?', /상위 16%/],
    ['요즘 걸음이 늘었어?', /12% 늘었어/],
    ['주말에 더 많이 걸어?', /평일보다 10% 더/],
    ['무슨 요일에 제일 많이 걸어?', /요일에 제일 많이 걸어/],
    ['몇 시에 제일 많이 걸어?', /저녁 7시에 제일 많이 걸어\. 하루 걸음의 75%/],
    ['하루에 얼마나 걸어?', /하루 평균 8,200걸음/],
    ['지난주엔 얼마나 걸었어?', /지난주에는 7일 걸었고, 하루 평균 9,000걸음/],
    ['만 보 넘긴 날은 며칠이야?', /만 보를 넘긴 날은 4일/],
    ['며칠째 이어서 걷고 있어?', /17일째 이어서/],
    ['나랑 비슷한 사람 있어?', /걷는나무 님이랑 91%/],
  ])('%s', (q, want) => {
    const a = ask(q)
    expect(a.answer).toMatch(want)
    expect(a).toMatchObject({ stat: true, local: true })
    expect(a.note.tiles?.length || a.note.bars?.length).toBeTruthy()
  })

  it('추천 질문("나에 대해")은 모두 답이 있다', () => {
    for (const q of ABOUT_ME) expect(ask(q).answer).not.toContain(DUNNO)
  })

  it('값이 null이면 0이라고 하지 않고 "아직 비교할 만큼 기록이 없어"라고 한다', () => {
    const none = withMe({ change_pct: null, prev_avg_steps: null, percentile: null, vs_peer_pct: null, weekend_avg: null, weekend_vs_weekday_pct: null, peak_hour: null, streak_days: null, avg_steps: null }, { peers: { peers: 0, avg_steps: null }, soulmate: null, daily: [] })
    for (const q of ['또래보다 많이 걸어?', '요즘 걸음이 늘었어?', '주말에 더 많이 걸어?', '몇 시에 제일 많이 걸어?', '나랑 비슷한 사람 있어?', '하루에 얼마나 걸어?', '무슨 요일에 많이 걸어?', '며칠째 이어서 걷고 있어?']) {
      const a = ask(q, none)
      expect(a.answer, q).toContain('아직 비교할 만큼 기록이 없어')
      expect(a.answer, q).not.toMatch(/\d+%|(^|\D)0걸음/)
      expect(a.note, q).toBeNull()
    }
    const type = ask('나는 어떤 산책러야?', none).answer
    expect(type).toContain('또래와는 아직 비교할 만큼 기록이 없어')
    expect(type).not.toMatch(/null|NaN|0%/)
  })

  it('같으면(0%) 비슷하다고 한다', () => {
    expect(ask('요즘 걸음이 늘었어?', withMe({ change_pct: 0 })).answer).toContain('비슷해')
    expect(ask('주말에 더 많이 걸어?', withMe({ weekend_vs_weekday_pct: 0 })).answer).toContain('평일과 비슷하게')
  })

  it('쉬는 중(resting)이면 "요즘" 대신 "마지막 기록까지 4주"라고 한다', () => {
    const rest = withMe({}, { resting: true })
    for (const q of ['나는 어떤 산책러야?', '요즘 걸음이 늘었어?', '하루에 얼마나 걸어?']) {
      const a = ask(q, rest)
      expect(a.answer).toContain('마지막 기록까지 4주')
      expect(a.answer).not.toContain('요즘')
    }
  })

  it('통계를 못 불러와도 일기 답은 그대로 되고, 통계 질문은 사실대로 말한다', () => {
    const down = { overview: null, overviewState: 'error' }
    expect(ask('제일 많이 걸은 날은?', down)).toEqual(ask('제일 많이 걸은 날은?'))
    expect(ask('6월 3일엔 뭐 했어?', down).evidence.map((e) => e.date)).toEqual(['2026-06-03'])
    expect(ask('또래보다 많이 걸어?', down).answer).toContain('불러오지 못했어')
    expect(ask('또래보다 많이 걸어?', { overview: null, overviewState: 'off' }).answer).toContain('로그인하면')
  })
})

describe('일기 답이 먼저', () => {
  it('날짜 · 달 · 펫 · 상장이 든 질문과 "제일 많이 걸은 날"은 일기에서 찾는다', () => {
    for (const q of ['6월 3일엔 뭐 했어?', '5월엔 얼마나 걸었어?', '토리랑 며칠 걸었어?', '만보상은 언제 받았어?', '제일 많이 걸은 날은?', '누구랑 제일 많이 걸었어?']) {
      const a = ask(q)
      expect(a.stat, q).toBeFalsy()
      expect(a.evidence.length, q).toBeGreaterThan(0)
      expect(ask(q, { overview: null, overviewState: 'loading' }).needsOverview, q).toBeFalsy() // 통계를 기다리지 않는다
    }
    expect(ask('제일 많이 걸은 날은?').evidence[0].date).toBe('2026-06-10')
  })

  it('펫 이름 "하루"와 "하루에 얼마나"의 하루를 구분한다', () => {
    for (const q of ['하루에 얼마나 걸어?', '하루 평균은?', '하루에 몇 걸음 걸어?']) expect(ask(q).stat, q).toBe(true)
    const mine = ctx.review.pets.find((p) => p.id === 'haru').days
    for (const q of ['하루랑 며칠 걸었어?', '하루이랑 며칠 걸었어?', '하루하고 며칠 걸었어?', '하루와 얼마나 걸었어?']) {
      expect(ask(q).stat, q).toBeFalsy()
      expect(ask(q).answer, q).toContain(`${mine}일`)
    }
  })

  it('파일이 없으면 km나 여행 대신 걸음으로 답한다', () => {
    for (const q of ['제일 많이 걸은 날은?', '제일 적게 걸은 날은?', '다 합치면 얼마나 걸었어?', '5월엔 얼마나 걸었어?', '6월 3일엔 뭐 했어?', '여행 간 날 알려 줘', '부산에 간 날은?']) {
      expect(ask(q).answer, q).not.toMatch(/\d\s*km|타임라인/)
    }
    expect(ask('제일 많이 걸은 날은?').answer).toContain('11,400걸음')
  })

  it('기록에 없는 것은 모른다고 한다', () => {
    for (const q of ['몸무게 얼마야?', '그날 날씨 어땠어?', '칼로리 얼마나 태웠어?']) {
      expect(ask(q).answer, q).toContain(DUNNO)
      expect(ask(q).stat, q).toBeFalsy()
    }
    expect(ask('고양이 좋아해?').answer).toBe(UNCLEAR)
  })
})

describe('근거 날짜가 없어도 되는 답', () => {
  it('닉네임 답 · 통계 답에는 local이 붙는다', () => {
    for (const q of [...ABOUT_ME, '너는 누구야?', '안녕', '고마워']) expect(ask(q).local, q).toBe(true)
    const file = diaryOf(app, [googleDay('2026-06-03', 4200)])
    expect(askDiary('제일 많이 걸은 날은?', { ...ctx, days: file.days, review: yearReview(file.days) }).local).toBeFalsy()
  })
})
