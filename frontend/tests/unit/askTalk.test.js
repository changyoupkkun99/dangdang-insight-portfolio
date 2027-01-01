// 묻기의 규칙 답: AI를 못 쓸 때 보이는 답이고, AI에 보내는 초안(draft)이기도 하다. 기록 · 이름 · 통계는 모두 지어낸 것이다.
import { describe, expect, it } from 'vitest'
import { answers, converse, nextQuestions, similarQuestions, starters } from '../../src/lib/askTalk.js'
import { buildAwards } from '../../src/lib/awards.js'
import { yearReview } from '../../src/lib/diary.js'
import { DUNNO, UNCLEAR } from '../../src/lib/petAsk.js'
import { appRecords, diaryOf, googleDay } from './appDiary.fixtures.js'

const TODAY = '2026-06-10'
const PETS = ['haru', 'mochi', 'haru', 'tori']
// 4월 28일부터 오늘까지 44일을 하루도 안 빠지고 걸었다. 6월 1일이 10,800걸음으로 가장 많다
const app = appRecords('2026-04-28', Array.from({ length: 44 }, (_, i) => [i, 5000 + ((i * 37) % 60) * 100, PETS[i % 4], { 8: 2000, 19: 3000 + ((i * 37) % 60) * 100 }]))
const overview = {
  has_data: true,
  resting: false,
  me: { avg_steps: 8200, total_steps: 139400, active_days: 17, weekday_avg: 8000, weekend_avg: 8800, weekend_vs_weekday_pct: 10, change_pct: 12, prev_avg_steps: 7300, percentile: 84, vs_peer_pct: 5, peak_hour: 19, peak_day_part: '저녁', streak_days: 17 },
  peers: { peers: 41, avg_steps: 7800 },
  daily: [],
  hourly: Array.from({ length: 24 }, (_, hour) => ({ hour, avg_steps: { 8: 2000, 19: 6000 }[hour] ?? 0 })),
  weekly: [],
  soulmate: { nickname: '걷는나무', score: 0.91, reasons: [], match: null },
  similar: { count: 5, avg_steps: 7900, peak_day_part: '저녁' },
  latest_summary: { summary: { headline: '저녁형 꾸준 산책러' } },
}
function contextOf(records = app, google = [], more = {}) {
  const { days, pets } = diaryOf(records, google)
  return {
    days,
    pets,
    review: yearReview(days, { by: google.length ? null : 'steps', today: TODAY }),
    awards: buildAwards(days, { today: TODAY }),
    hero: { id: 'haru', name: '하루' },
    nick: '콩콩',
    appNick: '콩콩',
    overview,
    overviewState: 'ok',
    today: TODAY,
    ...more,
  }
}
const APP = contextOf()
const FILE = contextOf(app, [googleDay('2026-06-03', 4200), googleDay('2026-06-04', 5200), googleDay('2026-04-20', 3100)])
const ask = (q, ctx = APP, memory = null) => converse(q, ctx, memory)
/** 이어서 묻기: 마지막 답 */
const talk = (list, ctx = APP) => list.reduce((last, q) => converse(q, ctx, last?.memory ?? null), null)
/** 띄어 쓴 질문과 붙여 쓴 질문의 답이 같다 */
function same(q, want, ctx = APP) {
  const a = ask(q, ctx)
  expect(a.answer, q).toMatch(want)
  expect(ask(q.replace(/\s/g, ''), ctx).answer, `${q} (붙여 쓰기)`).toBe(a.answer)
  return a
}

describe('A. 평소 말투', () => {
  it.each([
    ['나는 무슨 유형이야?', /저녁형 꾸준 산책러야!/],
    ['나는 무슨유형이야?', /저녁형 꾸준 산책러야!/],
    ['내 유형 알려줘', /저녁형 꾸준 산책러야!/],
    ['내 산책 스타일은?', /저녁형 꾸준 산책러야!/],
    ['나에 대해 알려줘', /저녁형 꾸준 산책러야!/],
    ['내 기록 요약해줘', /저녁형 꾸준 산책러야!/],
    ['나 잘 걷고 있어?', /또래 41명 중에 상위 16%.*400걸음 더/],
    ['나 많이 걷는 편이야?', /또래 41명 중에 상위 16%/],
    ['요새 어때?', /그 전 4주보다 12% 늘었어/],
    ['나 게을러졌어?', /^아니야!.*12% 늘었어/],
    ['나 저녁에 많이 걸어?', /하루 걸음의 75%를 저녁에/],
    ['밤에도 걸어?', /밤에는 거의 안 걸어/],
    ['오늘 몇 걸음이야?', /^오늘은 8,100걸음/],
    ['어제 얼마나 걸었어?', /^어제는 10,400걸음/],
    ['그저께는?', /^그저께는 6,700걸음/],
    ['이번 달 얼마나 걸었어?', /^이번 달에는 10일 동안 82,500걸음/],
    ['지난달엔?', /^지난달에는 31일 동안 245,600걸음/],
    ['최근에 뭐 했어?', /마지막으로 걸은 날은 6월 10일/],
    ['마지막으로 걸은 날은?', /마지막으로 걸은 날은 6월 10일/],
    ['언제부터 걸었어?', /4월 28일\(화\)부터야/],
    ['내 펫 누구누구 있어?', /6마리랑 지내! 하루, 모찌/],
    ['펫 몇 마리야?', /6마리/],
    ['제일 친한 펫은?', /나랑 제일 많이 걸었어! 22일/],
    ['우리 언제 처음 만났어?', /나랑은 4월 28일\(화\)에 처음/],
    ['너랑 얼마나 걸었어?', /나랑은 22일 같이 걸었어/],
    ['넌 어떤 펫이야?', /^나는 하루야!/],
    ['디노랑 며칠 걸었어?', /^그 이름은 우리 일기에 없어/],
    ['ㅎㅇ', /반가워/],
    ['뭐해?', /기다리고 있었지/],
    ['심심해', /한 바퀴 돌고 올까/],
    ['나 좋아해?', /당연하지/],
    ['잘 자', /잘 자!/],
    ['ㅋㅋㅋ', /웃으니까/],
    ['도와줘', /물어보면 돼/],
    ['뭐 물어볼 수 있어?', /물어보면 돼/],
  ])('%s', (q, want) => {
    const a = same(q, want)
    expect(a.unclear).toBeFalsy()
    expect(a.answer).not.toContain('모르겠어')
  })

  it('가벼운 말에는 숫자를 지어내지 않는다', () => {
    for (const q of ['ㅎㅇ', '뭐해?', '심심해', '나 좋아해?', '잘 자', 'ㅋㅋㅋ']) expect(ask(q).answer, q).not.toMatch(/\d/)
  })

  it('그날 · 그달 기록이 없으면 없다고 하고 전체 합계로 넘어가지 않는다', () => {
    const old = contextOf(appRecords('2026-04-01', [[0, 5000, 'haru'], [1, 7000, 'haru']]))
    for (const [q, word] of [['오늘 몇 걸음이야?', '오늘(6월 10일)'], ['어제 얼마나 걸었어?', '어제(6월 9일)'], ['그저께는?', '그저께(6월 8일)'], ['이번 달 얼마나 걸었어?', '이번 달(6월)'], ['지난달엔?', '지난달(5월)']]) {
      const a = same(q, /기록은/, old)
      expect(a.answer).toContain(`${word} 기록은`)
      expect(a.answer).toContain('없어')
      expect(a.answer).not.toMatch(/걸음|합|모두/)
    }
  })

  it('거리: 파일이 있으면 km와 구글 지도 날 수, 없으면 걸음 합계(걸음을 km로 바꾸지 않는다)', () => {
    same('몇 km 걸었어?', /모두 12\.5km야\. 구글 지도 기록이 있는 3일/, FILE)
    const a = same('몇 km 걸었어?', /거리는 구글 지도 파일을 같이 열면 알려 줄 수 있어.*348,200걸음/)
    expect(a.answer).not.toMatch(/\dkm/)
  })

  it('기록에 없는 것은 모른다고, 못 알아들은 것은 못 알아들었다고 한다', () => {
    for (const q of ['몸무게 얼마야?', '그날 날씨 어땠어?', '칼로리 얼마나 태웠어?']) expect(ask(q).answer, q).toBe(DUNNO)
    for (const q of ['고양이 좋아해?', '지하철 얼마나 탔어?']) expect(ask(q), q).toMatchObject({ answer: UNCLEAR, unclear: true })
  })
})

describe('B. 이름', () => {
  it('앱 닉네임과 같으면 "알지", 다르거나 못 받았으면 "반가워! 이제 그렇게 부를게"', () => {
    for (const q of ['나는 콩콩이야', '콩콩이라고 불러줘']) expect(ask(q)).toMatchObject({ name: null, answer: expect.stringContaining('알지, 콩콩아!') })
    for (const ctx of [APP, { ...APP, nick: null, appNick: null }]) {
      for (const q of ['나는 보리야', '보리라고 불러줘', '내 이름은 보리']) {
        const a = ask(q, ctx)
        expect(a.name, q).toBe('보리')
        expect(a.answer).toContain('반가워! 이제 그렇게 부를게')
      }
    }
  })

  it('"내 닉네임 뭐야?" · "나 기억해?"는 "내가 누구게?"와 같은 답이다', () => {
    const want = ask('내가 누구게?').answer
    expect(want).toContain('콩콩아, 안녕!')
    for (const q of ['내 닉네임 뭐야?', '나 기억해?']) same(q, new RegExp(want.slice(0, 12)))
  })

  it('이름이 아닌 말은 이름으로 받지 않고, 이름은 12자까지다', () => {
    for (const q of ['나는 저녁형이야?', '나는 저녁형이야', '나는 행복해', '나는 학생이야', '나는 산책 중이야', '나는 무슨 유형이야?']) expect(ask(q).name, q).toBeUndefined()
    // 앞에 붙은 "다시 · 이제부터"는 이름이 아니다. "다시마"는 이름이다
    for (const [q, name] of [['다시 보리로 불러줘', '보리'], ['이제 다시 보리라고 불러 줘', '보리'], ['나를 다시 보리로 불러줘', '보리'], ['이제부터 보리라고 불러줘', '보리'], ['다시마로 불러줘', '다시마'], ['다시 콩콩으로 불러줘', null]]) expect(ask(q).name, q).toBe(name)
    expect(ask('다시보리로 불러줘', { ...APP, mine: ['보리'] }).name).toBe('보리')
    expect(ask(`${'가'.repeat(12)}라고 불러줘`).name).toBe('가'.repeat(12))
    const long = ask(`${'가'.repeat(13)}라고 불러줘`)
    expect(long.name).toBeUndefined()
    expect(long.answer).toContain('12자까지만')
    expect(long.secret).toBe(true) // 외우지 않은 이름이라 AI로도 보내지 않는다
  })
})

describe('C. 앞 대화 기억', () => {
  it('순위: 다음은? · 그다음은? · 또 있어? · 더 없으면 없다고', () => {
    expect(talk(['제일 많이 걸은 날은?', '다음은?']).answer).toMatch(/^두 번째는 5월 19일\(화\)이야\. 10,700걸음/)
    expect(talk(['제일 많이 걸은 날은?', '다음은?', '그다음은?']).answer).toMatch(/^세 번째는 5월 6일/)
    expect(talk(['제일 많이 걸은 날은?', '다음은?', '그다음은?', '또 있어?']).answer).toMatch(/^네 번째는/)
    const two = contextOf(appRecords('2026-06-01', [[0, 5000, 'haru'], [1, 7000, 'haru']]))
    expect(talk(['제일 많이 걸은 날은?', '다음은?', '다음은?'], two).answer).toBe('그게 다야. 더는 없어!')
  })

  it('그날: 앞에서 말한 날로 답한다', () => {
    expect(talk(['제일 많이 걸은 날은?', '그날 누구랑 걸었어?']).answer).toMatch(/^6월 1일\(월\)에는 나랑 걸었어/)
    expect(talk(['제일 많이 걸은 날은?', '그날 몇 시에 걸었어?']).answer).toMatch(/^6월 1일\(월\)에는 저녁 7시에/)
    // 가벼운 말이 끼어도 잊지 않는다
    expect(talk(['제일 많이 걸은 날은?', 'ㅋㅋㅋ', '다음은?']).answer).toMatch(/^두 번째/)
  })

  it('펫 · 달만 바꿔 묻기', () => {
    expect(talk(['모찌랑 며칠 걸었어?', '토리는?']).answer).toMatch(/^토리랑은 11일/)
    expect(talk(['모찌랑 며칠 걸었어?', '디노는?']).answer).toMatch(/^그 이름은/)
    expect(talk(['5월엔 얼마나 걸었어?', '4월은?']).answer).toMatch(/^4월엔 3일 동안 20,100걸음/)
  })

  it('상장 이름들, 비슷한 사람의 다음은 묶음 평균(이름을 지어내지 않는다)', () => {
    const list = talk(['상장 몇 장 받았어?', '뭐뭐 받았어?'])
    for (const a of APP.awards.got) expect(list.answer).toContain(a.name)
    const group = talk(['나랑 비슷한 사람 있어?', '다음은?'])
    expect(group.answer).toMatch(/산책러 5명을 묶어 보면 하루 평균 7,900걸음/)
    expect(group.answer).not.toContain('걷는나무')
    const none = talk(['나랑 비슷한 사람 있어?', '다음은?'], { ...APP, overview: { ...overview, similar: null } })
    expect(none.answer).toContain('나도 몰라')
  })

  it('앞 대화가 없으면 무엇의 다음인지 되묻고, "다음 상장은 뭐야?"는 상장 답이다', () => {
    expect(ask('다음은?')).toMatchObject({ back: true, answer: expect.stringContaining('무엇의 다음') })
    expect(ask('그날 누구랑 걸었어?').back).toBe(true)
    expect(ask('다음 상장은 뭐야?').answer).toMatch(/^다음은 오십만 걸음상! 151,800걸음/)
  })
})

describe('D. 보여 주는 질문', () => {
  it('처음 질문 · 답 아래 질문은 모두 답이 나오고, 파일이 없으면 여행 · 장소 질문이 없다', () => {
    for (const ctx of [APP, FILE]) {
      const { about, diary } = starters(ctx)
      expect(about.length).toBeGreaterThanOrEqual(3)
      expect(diary.length).toBeGreaterThanOrEqual(3)
      for (const q of [...about, ...diary]) {
        expect(answers(q, ctx), q).toBe(true)
        const { memory } = converse(q, ctx)
        const next = nextQuestions(memory, ctx, [q])
        expect(next, q).toHaveLength(2)
        for (const n of next) expect(answers(n, ctx, memory), `${q} → ${n}`).toBe(true)
      }
    }
    expect(starters(APP).diary.join()).not.toMatch(/여행|어디|간 날|km/)
  })

  it('제일 많이 걸은 날 다음에는 "그다음은?"과 "그날 누구랑 걸었어?"', () => {
    const { memory } = ask('제일 많이 걸은 날은?')
    expect(nextQuestions(memory, APP, ['제일 많이 걸은 날은?'])).toEqual(['그다음은?', '그날 누구랑 걸었어?'])
  })

  it('못 알아들었으면 비슷한 질문 3개', () => {
    const list = similarQuestions('걸음 많은 날이 좀 궁금', starters(APP))
    expect(list).toHaveLength(3)
    expect(list).toContain('제일 많이 걸은 날은?')
  })
})

describe('달을 두 개 이상 묻거나 걸음 수를 물을 때', () => {
  it('물어본 달을 모두 더해 답하고, 이어서 물으면 그 달들 안에서 찾는다', () => {
    expect(ask('4월이랑 5월 합치면 몇 걸음이야?').answer).toBe('4월, 5월을 합치면 34일 동안 265,700걸음이야! 4월 20,100걸음, 5월 245,600걸음.')
    expect(ask('이번 달이랑 지난달 합치면?').answer).toContain('5월, 6월을 합치면 41일 동안 328,100걸음이야!')
    expect(ask('5월이랑 6월 중에 제일 많이 걸은 날은?').answer).toContain('6월 1일(월)이 최고야')
    expect(talk(['4월이랑 5월 중에 제일 많이 걸은 날은?', '다음은?']).answer).toMatch(/두 번째는 5월/)
    expect(ask('2024년 7월이랑 8월 합치면?').answer).toContain('7월, 8월 일기는 없어')
    expect(ask('5월은?').answer).not.toContain('합치면')
  })

  it('파일을 열었어도 "몇 걸음"에는 걸음을 먼저, "얼마나"에는 거리를 먼저 말한다', () => {
    const at = (a, x) => a.indexOf(x)
    for (const list of [['총 몇 걸음이야?'], ['총 몇 걸음이야?', '6월은?'], ['6월엔 몇 걸음 걸었어?'], ['6월 3일에 몇 걸음 걸었어?'], ['4월이랑 6월 합치면 몇 걸음이야?']]) {
      const a = talk(list, FILE).answer
      expect(at(a, '걸음'), a).toBeGreaterThan(-1)
      expect(at(a, 'km'), a).toBeGreaterThan(at(a, '걸음'))
    }
    expect(at(ask('6월엔 얼마나 걸었어?', FILE).answer, 'km')).toBeLessThan(at(ask('6월엔 얼마나 걸었어?', FILE).answer, '걸음은'))
  })
})
