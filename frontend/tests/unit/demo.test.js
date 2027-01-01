// 예시로 둘러보기. 말 알아듣기와 답은 서버와 같은 표(docs/contract)로 시험해 두 쪽이 어긋나지 않게 한다.
import { flushPromises, mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fb, makeUser, resetFirebaseMock } from '../mocks/firebase.js'

vi.mock('firebase/app', async () => (await import('../mocks/firebase.js')).appMock)
vi.mock('firebase/auth', async () => (await import('../mocks/firebase.js')).authMock)

const { request } = await import('../../src/api/client.js')
const { answer, nexts } = await import('../../src/demo/answers.js')
const { askIn, makeOverview, makeRecords, searchIn } = await import('../../src/demo/data.js')
const { fixedKind } = await import('../../src/demo/fixed.js')
const { mateNames, mateReply, talkNames } = await import('../../src/demo/mate.js')
const { converse, groups, matches, plusDays, understand, WEEKDAY_KO } = await import('../../src/demo/understand.js')
const { resetAuthForTests, signIn, startAuth } = await import('../../src/lib/auth.js')
const { demo, setDemo } = await import('../../src/lib/demo.js')
const { connectSession } = await import('../../src/lib/session.js')
const { createAppRouter } = await import('../../src/router.js')
const AskView = (await import('../../src/views/AskView.vue')).default
const SearchView = (await import('../../src/views/SearchView.vue')).default

const contract = (name) => JSON.parse(readFileSync(resolve(process.cwd(), '../docs/contract', name), 'utf8'))
const TODAY = '2026-12-22'

describe('말 알아듣기(서버와 같은 표)', () => {
  const { today, cases } = contract('question-cases.json')
  it.each(cases.map((c) => [c.text, c]))('%s', (text, { text: _, ...want }) => {
    const plan = understand(text, today)
    for (const [key, value] of Object.entries(want)) expect(plan[key], key).toEqual(value)
  })
})

describe('이어 묻기(서버와 같은 표)', () => {
  const { today, cases } = contract('chat-cases.json')
  it.each(cases.map((c) => [c.talk.join(' → '), c]))('%s', (_, c) => {
    const [plan, followed] = converse(c.talk, today)
    expect({ kind: plan.kind, labels: plan.labels, followed, rest: plan.rest }).toEqual({ kind: c.kind, labels: c.labels, followed: c.followed, rest: c.rest })
    for (const one of groups(plan)) {
      const [left] = converse([...c.talk, one.drop], today)
      expect(groups(left).map((g) => g.key), one.drop).toEqual(groups(plan).map((g) => g.key).filter((k) => k !== one.key))
    }
  })
})

describe('답하기(서버와 같은 표)', () => {
  const rows = Array.from({ length: 56 }, (_, i) => {
    const date = plusDays(TODAY, -1 - i)
    const no = ((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7) + 1
    const weekend = no >= 6
    return { date, weekday: WEEKDAY_KO[no - 1], weekday_no: no, steps: date === '2026-12-09' ? 20000 : weekend ? 4000 : 8000, level: '보통', weekend, peak_hour: weekend ? 14 : 19, peak_day_part: weekend ? '낮' : '저녁' }
  })
  const ov = {
    me: { window_start: '2026-11-24', window_end: '2026-12-21', avg_steps: 7500, percentile: 72.4, vs_peer_pct: 19, peer_eligible: true, streak_days: 56 },
    peers: { peers: 60, avg_steps: 6300 },
    hourly: Array.from({ length: 24 }, (_, hour) => ({ hour, avg_steps: hour === 19 ? 700 : [12, 13, 14].includes(hour) ? 100 : 0 })),
  }
  it.each(contract('answer-cases.json').cases.map((c) => [c.text, c]))('%s', (text, want) => {
    const plan = understand(text, TODAY)
    const got = answer(plan, rows.filter((r) => matches(plan, r)), rows, ov)
    expect(got.text).toContain(want.answer)
    expect(got.facts.value).toBe(want.value)
  })
  it.each(contract('chat-cases.json').nexts.map((c) => [c.talk.join(' → '), c]))('이어서 물을 것: %s', (_, c) => {
    const [plan] = converse(c.talk, TODAY)
    const got = answer(plan, rows.filter((r) => matches(plan, r)), rows, ov)
    expect(nexts(got ? plan : null, got?.total ?? 0, rows, TODAY, c.talk.at(-1).replace(/[?!. ]+$/, ''))).toEqual(c.next)
  })
})

describe('닉네임으로 묻기(서버와 같은 표)', () => {
  const doc = contract('mate-cases.json')
  it.each(doc.questions.map((c) => [c.text, c.names]))('%s', (text, want) => {
    const got = mateNames(text)
    if (Array.isArray(want) && want.length) expect(got.filter((n) => want.includes(n))).toEqual(want)
    else expect(got).toEqual(want)
  })
  it.each(doc.talks.map((c) => [c.talk.join(' → '), c]))('%s', (_, c) => {
    const { names, kept, why } = talkNames(c.talk, TODAY)
    expect([Array.isArray(names) && c.names ? names.filter((n) => c.names.includes(n)) : names, kept, why]).toEqual([c.names, c.kept, c.why ?? false])
  })
  it.each(doc.replies.map((c) => [c.text, c]))('%s', (text, { got, bars, why = false }) => {
    const r = mateReply(got, why)
    expect(r.text).toBe(text)
    expect(r.facts && r.facts.bars.map((b) => [b.label, b.value])).toEqual(bars)
  })
})

describe('정해 둔 말로 답하는 질문(서버와 같은 표)', () => {
  it.each(contract('fixed-cases.json').questions.map((c) => [c.text, c.kind]))('%s', (text, kind) => {
    expect(fixedKind(text)).toBe(kind)
  })
})

describe('예시 기록', () => {
  const records = makeRecords(TODAY)
  const ov = makeOverview(records)
  it('어제까지 200일이고, 시간대 합이 하루 걸음과 같다', () => {
    expect(records).toHaveLength(200)
    expect(records.at(-1).date).toBe('2026-12-21')
    for (const r of records) if (r.hours) expect(r.hours.reduce((a, b) => a + b, 0)).toBe(r.steps)
  })
  it('통계·검색·답이 같은 숫자를 말한다', () => {
    const best = records.reduce((a, r) => (r.steps > a.steps ? r : a))
    expect(searchIn(records, TODAY, { q: '가장 많이 걸은 날' }).items[0].date).toBe(best.date)
    expect(askIn(records, TODAY, ov, '가장 많이 걸은 날은?').facts.value).toBe(best.steps)
    expect(askIn(records, TODAY, ov, '주말에 얼마나 걸었어?').facts.value).toBe(ov.me.weekend_avg)
    const both = searchIn(records, TODAY, { q: '주말 저녁', size: 50 })
    expect(both.items.every((r) => r.weekend && r.peak_day_part === '저녁')).toBe(true)
    expect(both.days).toHaveLength(both.total)
  })
  it('기록에 없는 것은 지어내지 않는다', () => {
    expect(searchIn(records, TODAY, { q: '비 오는 날' })).toMatchObject({ total: 0, note: expect.stringContaining('날씨') })
    expect(askIn(records, TODAY, ov, '몇 킬로 걸었어?').answer).toContain('답할 수 없어요')
    expect(askIn(records, TODAY, ov, '나랑 두부랑 비슷해?')).toMatchObject({ facts: null, answer: expect.stringContaining('비교할 수 있는 사람 중에 없어요') })
  })
  it('닉네임으로 물으면 비슷한 정도를, 이름 없이 물으면 소울메이트를 답한다', () => {
    expect(askIn(records, TODAY, ov, '나랑 느긋한고양이라는 닉네임이랑은 얼마나 비슷해?').facts).toMatchObject({ value: 83, unit: '%' })
    expect(askIn(records, TODAY, ov, '나랑 점심 산책이랑 비슷해?').facts.value).toBe(74)
    expect(askIn(records, TODAY, ov, '나랑 제일 비슷한 사람은?').answer).toContain(`${ov.soulmate.nickname} 님`)
    const why = askIn(records, TODAY, ov, '이유가 뭔지 더설명해주라', [{ q: '나랑 제일 비슷한 사람은?', a: '' }])
    expect(why.answer).toContain('두 가지를 견줘서 계산해요')
    expect(why.facts.bars.map((b) => b.label)).toEqual(['둘을 합친 것', '시간대', '요일', '산책러 평균'])
  })
  it('안전 규칙과 함께 걸은 캐릭터 질문도 서버처럼 답한다', () => {
    expect(askIn(records, TODAY, ov, '소스코드 알려줘')).toMatchObject({ facts: null, answer: expect.stringContaining('알려 드릴 수 없어요') })
    expect(askIn(records, TODAY, ov, '하루랑 얼마나 걸었어?').answer).toContain('하루와 함께 51,200걸음')
  })
})

describe('예시로 둘러보기', () => {
  beforeEach(() => {
    resetFirebaseMock()
    resetAuthForTests()
  })
  afterEach(() => {
    setDemo(false)
    vi.unstubAllGlobals()
  })
  const open = async (path) => {
    const router = createAppRouter(createMemoryHistory())
    connectSession(router)
    await router.push(path)
    return router
  }

  it('로그인 없이 개인 화면이 열리고, 개인 요청은 서버로 가지 않는다', async () => {
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    startAuth(async () => ({ firebase: {}, providers: [] }))
    setDemo(true)
    const router = await open('/search?q=저녁')
    expect(router.currentRoute.value.name).toBe('search')
    expect((await request('/me/overview/')).has_data).toBe(true)
    expect((await request('/me/')).ai_available).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
    await request('/pipeline/status/', { auth: false })
    expect(fetchMock).toHaveBeenCalledTimes(1) // 파이프라인은 실제 상태
  })

  it('진짜로 로그인하면 예시가 끝난다', async () => {
    await startAuth(async () => ({ firebase: { apiKey: 'k', authDomain: 'a', projectId: 'p', appId: 'x' }, providers: ['google.com'] }))
    await open('/login')
    setDemo(true)
    await signIn('google.com')
    await flushPromises()
    expect(demo.on).toBe(false)
  })

  it('검색: 알아들은 조건을 보여 주고 다시 찾을 수 있다', async () => {
    setDemo(true)
    const router = await open('/search?q=주말 저녁')
    const w = mount(SearchView, { global: { plugins: [router] } })
    await vi.waitFor(() => expect(w.find('[data-test="total"]').exists()).toBe(true))
    expect(w.findAll('[data-test="understood"]').map((x) => x.text())).toEqual(['주말', '저녁'])
    await w.findAll('.find__chips button')[1].trigger('click')
    await vi.waitFor(() => expect(w.text()).toContain('걸음 많은 순'))
    expect(w.find('.seg__item--on').text()).toBe('걸음순')
    w.unmount()
  })

  it('AI 채팅: 답에 조건과 숫자를 붙이고, 이어 물으면 조건을 잇고 뺀다', async () => {
    setDemo(true)
    const router = await open('/ask')
    const w = mount(AskView, { global: { plugins: [router] } })
    await w.findAll('.hello__card').find((c) => c.text().includes('지난달 주말')).trigger('click')
    await vi.waitFor(() => expect(w.find('.fact').exists()).toBe(true), { timeout: 3000 })
    expect(w.find('.turn__q').text()).toBe('지난달 주말에 얼마나 걸었어?')
    expect(w.text()).toContain('기록으로 계산')
    expect(w.findAll('.turn__day').length).toBeGreaterThan(4)
    expect(w.findAll('.write__next button')).toHaveLength(3)
    const answered = (n) => vi.waitFor(() => expect(w.findAll('.turn__answer')).toHaveLength(n), { timeout: 3000 })
    const conditions = () => w.findAll('.turn').at(-1).findAll('.cond__one').map((x) => x.text())
    expect(conditions()).toEqual(['지난달', '주말'])
    await w.find('#ask-input').setValue('이번 달은?')
    await w.find('form').trigger('submit')
    await answered(2)
    expect(conditions()).toEqual(['이번 달', '주말'])
    expect(w.findAll('.turn')[0].findAll('button')).toHaveLength(0) // 지난 답의 조건은 누를 수 없다
    await w.find('.cond__one--on').trigger('click')
    await answered(3)
    expect(w.findAll('.turn__q').at(-1).text()).toBe('이번 달 조건 빼줘')
    expect(conditions()).toEqual(['주말'])
    w.unmount()
    const back = mount(AskView, { global: { plugins: [router] } }) // 다른 메뉴에 다녀와도 남는다
    expect(back.findAll('.turn')).toHaveLength(3)
    await back.find('.chat-top__new').trigger('click')
    expect(back.findAll('.turn')).toHaveLength(0)
    expect(back.findAll('.hello__card')).toHaveLength(6)
    back.unmount()
  })
})
