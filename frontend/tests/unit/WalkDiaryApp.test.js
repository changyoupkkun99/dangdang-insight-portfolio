// 산책 일기: 파일 없이 바로 보기 · 닉네임 · 특별한 날 · 쪽 기억. 값은 모두 지어낸 것이다.
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addDays, kstToday } from '../../src/lib/diary.js'
import { hoursOf } from './appDiary.fixtures.js'

// 기록 12일이 두 해에 걸치면 '올해' 글이 달라지므로 오늘을 고정한다(타이머는 진짜를 쓴다)
vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T12:00:00+09:00') })

const api = vi.hoisted(() => ({ searchRecords: vi.fn(), getPets: vi.fn(), getOverview: vi.fn(), askQuestion: vi.fn(), diaryPlaceNames: vi.fn(), diaryPetPose: vi.fn(), diaryAsk: vi.fn(), diaryWrite: vi.fn() }))
vi.mock('../../src/api/index.js', () => api)
const config = vi.hoisted(() => ({ diary_ai: true }))
vi.mock('../../src/lib/auth.js', async (original) => {
  const real = await original()
  return { ...real, auth: new Proxy(real.auth, { get: (t, k) => (k === 'config' ? config : t[k]) }) }
})
const { forgetTalk } = await import('../../src/lib/askStore.js')
const { forgetWriting } = await import('../../src/lib/diaryWrite.js')
const { default: WalkDiaryView } = await import('../../src/views/WalkDiaryView.vue')

const NICK = '콩콩'
const TODAY = kstToday()
const day = (n) => addDays(TODAY, -n) // n일 전
const PETS = [
  { id: 'mochi', name: '모찌', owned: true, portrait: 'data:image/png;base64,MMMM' },
  { id: 'haru', name: '하루', owned: true, portrait: 'data:image/png;base64,AAAA' },
]
/** 최근 12일: 날마다 6,000 + n×100걸음, 8일 전만 12,000걸음. 3일 전에 모찌를 처음 만났다 */
function petsResponse(extra = {}) {
  const steps = {}
  const hours = {}
  const days = {}
  for (let n = 11; n >= 0; n -= 1) {
    steps[day(n)] = n === 8 ? 12000 : 6000 + n * 100
    hours[day(n)] = hoursOf({ 8: 2000, 19: steps[day(n)] - 2000 })
    days[day(n)] = n === 3 ? 'mochi' : 'haru'
  }
  return { status: 'ok', companion_id: 'haru', pets: PETS, days, steps, hours, nickname: NICK, ...extra }
}
const none = () => ({ items: [], total: 0 })
const notFound = () => Object.assign(new Error('nf'), { status: 404, code: 'not_found' })

const iso = (date, h, m = 0) => `${date}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00.000+09:00`
const geo = (lat, lon) => ({ latLng: `${lat}°, ${lon}°` })
const fileOf = (...dates) =>
  JSON.stringify({
    semanticSegments: dates.flatMap((date) => [
      { startTime: iso(date, 0, 5), endTime: iso(date, 17), visit: { topCandidate: { placeId: 'home', placeLocation: geo(36.9, 128.3) } } },
      { startTime: iso(date, 17), endTime: iso(date, 18), activity: { start: geo(36.9, 128.3), end: geo(36.9, 128.3), distanceMeters: 4200, topCandidate: { type: 'WALKING' } } },
      { startTime: iso(date, 17), endTime: iso(date, 18), timelinePath: [0, 1, 2, 3].map((i) => ({ point: `${36.9 + i * 0.002}°, ${128.3 + (i % 2) * 0.002}°`, time: iso(date, 17, i * 15) })) },
    ]),
  })

let w
const tab = (name) => w.findAll('.ribbon').find((b) => b.text() === name).trigger('click')
const tier = (name) => w.findAll('.tier').find((b) => b.text() === name).trigger('click')
const next = () => w.find('[aria-label="다음 장"]').trigger('click')
const label = () => w.find('.foot__page').text()
const settle = async () => {
  await new Promise((r) => setTimeout(r, 950))
  await flushPromises()
}
async function openApp() {
  w = mount(WalkDiaryView, { attachTo: document.body })
  await flushPromises()
  await w.find('.way__go').trigger('click')
  await settle()
}
async function openFile(text, { ai = false } = {}) {
  w = mount(WalkDiaryView, { attachTo: document.body })
  if (ai) await w.find('.agree--opt input').setValue(true)
  await w.findAll('.agree input')[0].setValue(true)
  const input = w.find('input[type="file"]')
  Object.defineProperty(input.element, 'files', { value: [new File([text], 'Timeline.json', { type: 'application/json' })] })
  await input.trigger('change')
  await settle()
}
async function ask(q) {
  await w.find('.ask__in').setValue(q)
  await w.find('form.ask').trigger('submit')
  await flushPromises()
  return w.findAll('.msg--pet').at(-1)
}

beforeEach(() => {
  api.searchRecords.mockImplementation(async () => none())
  api.getPets.mockImplementation(async () => petsResponse())
  api.getOverview.mockImplementation(async () => ({ has_data: true, resting: false, me: { avg_steps: 6900, percentile: null, vs_peer_pct: null, change_pct: null, weekend_vs_weekday_pct: null, peak_hour: 19, peak_day_part: '저녁', streak_days: 12 }, peers: { peers: 0, avg_steps: null }, daily: [], hourly: [], weekly: [], soulmate: null, latest_summary: null }))
  api.diaryAsk.mockImplementation(async () => ({ source: 'ai', note: null, answer: '{nick아}, 좋아!', expression: 'happy', sources: [], used: [], next: [] }))
  api.diaryWrite.mockImplementation(async () => ({ source: 'rule', items: {}, note: null }))
  api.diaryPlaceNames.mockImplementation(async () => ({ source: 'rule', names: [], note: null }))
  api.diaryPetPose.mockImplementation(async () => ({ source: 'rule', placements: {}, note: null }))
})
afterEach(() => {
  forgetTalk()
  forgetWriting()
  window.localStorage.clear()
  w?.unmount()
  vi.clearAllMocks()
  document.body.innerHTML = ''
})

describe('첫 장', () => {
  it('닉네임은 받은 뒤에만 부르고, 없으면 이름표를 붙이지 않는다', async () => {
    let done
    api.getPets.mockImplementationOnce(() => new Promise((r) => (done = r)))
    w = mount(WalkDiaryView)
    expect(w.text()).not.toMatch(/일기의 주인|기다렸어/)
    done(petsResponse())
    await flushPromises()
    expect(w.text()).toContain(`이 일기의 주인${NICK}`)
    expect(w.text()).toContain('콩콩아, 기다렸어!')
    w.unmount()
    api.getPets.mockImplementationOnce(async () => petsResponse({ nickname: null }))
    w = mount(WalkDiaryView)
    await flushPromises()
    expect(w.text()).not.toMatch(/일기의 주인|기다렸어|null/)
  })

  it('앱 기록이 없으면 없다고 하고, 못 불러왔으면 "다시 불러오기"로 다시 연다', async () => {
    api.getPets.mockImplementation(async () => petsResponse({ steps: {}, hours: {}, days: {} }))
    api.searchRecords.mockRejectedValueOnce(notFound())
    await openApp()
    expect(w.text()).toContain('아직 앱 기록이 없어요')
    expect(w.findAll('.ribbon')).toHaveLength(0)
    w.unmount()

    api.getPets.mockRejectedValueOnce(new Error('down')).mockRejectedValueOnce(new Error('down'))
    api.searchRecords.mockRejectedValueOnce(new Error('down'))
    await openApp()
    expect(w.find('.way__note').text()).toBe('앱 기록을 불러오지 못했어요')
    expect(w.find('.way__go').text()).toBe('다시 불러오기')
    api.getPets.mockImplementation(async () => petsResponse())
    await w.find('.way__go').trigger('click')
    await settle()
    expect(label()).toBe('돌아보기 · 요약')
  })
})

describe('파일 없이 바로 보기', () => {
  it('동의 없이 앱 기록 전부로 열고, 어느 쪽에도 km · 타임라인 이야기가 없다', async () => {
    await openApp()
    expect(w.find('.badge').text()).toBe('댕댕워커즈 기록 · 12일')
    expect(w.find('.leaf__title').text()).toBe('콩콩과 하루의 산책')
    for (const t of ['모두 걸은 걸음', '함께 걸은 날', '이어서 걷는 중', '제일 많이 걸은 날', '내 펫들', '주마다 하루 평균 걸음', '올해 받은 상장']) expect(w.text()).toContain(t)
    expect(w.text()).not.toContain('올해의 장면')
    const seen = []
    for (let i = 0; i < 40; i += 1) {
      seen.push(label())
      expect(w.find('.spread').text(), label()).not.toMatch(/\dkm|타임라인|움직임이 없|undefined|NaN|null/)
      if (w.find('[aria-label="다음 장"]').attributes('disabled') !== undefined) break
      await next()
    }
    expect(seen.slice(0, 3)).toEqual(['돌아보기 · 요약', '돌아보기 · 상장', '돌아보기 · 일상'])
    expect(seen).toContain('하루하루 · 목차')
    expect(seen.at(-1)).toBe('내 펫에게 묻기')
    // AI · 위치와 상관없는 요청만 나간다
    expect(api.diaryAsk).not.toHaveBeenCalled()
    expect(api.diaryPlaceNames).not.toHaveBeenCalled()
    // 첫 장으로 돌아가기
    const back = w.findAll('.head__right .btn').at(-1)
    expect(back.text()).toBe('첫 장으로 돌아가기')
    await back.trigger('click')
    expect(w.text()).toContain('어떻게 볼까요?')
    expect(w.text()).toContain('콩콩아, 기다렸어!')
  })

  it('하루하루는 특별한 날만 넘기고, 달력에서 꺼낸 날은 다른 데로 가면 사라진다', async () => {
    await openApp()
    await tab('하루하루')
    const total = w.findAll('.idx__b').length
    expect(w.find('.leaf__title').text()).toBe(`기억할 날 ${total}장`)
    expect(total).toBeLessThan(12)
    await next()
    expect(w.find('.leaf__kicker').text()).toMatch(new RegExp(`^특별한 날 1 / ${total} · `))
    expect(w.text()).toContain('왜 특별할까?')
    // 특별하지 않은 날(어제)은 달력으로만 연다
    await tab('돌아보기')
    await tier('달력')
    const md = (iso) => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8))}일`
    for (let i = 0; i < 3 && !w.find(`[aria-label^="${md(day(1))} "]`).exists(); i += 1) await next()
    await w.find(`[aria-label^="${md(day(1))} "]`).trigger('click')
    expect(label()).toBe(`${md(day(1))} · 달력에서 꺼낸 날`)
    expect(w.text()).not.toContain('왜 특별할까?')
    expect(w.find('.backmark').text()).toBe('← 달력')
    await w.find('[aria-label="앞 장"]').trigger('click') // 바로 앞의 특별한 날로
    expect(label()).toMatch(/ \d+ \/ \d+$/)
    const here = label()
    await next()
    expect(label()).not.toContain('꺼낸 날')
    expect(label()).not.toBe(here)
  })

  it('상장첩에서 고른 상장의 그날로 가고, 그날에서 상장으로 돌아온다', async () => {
    await openApp()
    await tier('상장')
    const card = w.findAll('.album .pola').find((c) => c.text().includes('만보상'))
    await card.trigger('click')
    expect(w.find('.cert__t').text()).toBe('만보상')
    expect(w.find('.cert__who').text()).toBe('콩콩 님')
    await w.findAll('.cbtn').find((b) => b.text() === '그날 장 보기').trigger('click')
    expect(w.text()).toContain('12,000')
    await w.findAll('.why__go').find((b) => b.text().includes('만보상')).trigger('click')
    expect(label()).toBe('돌아보기 · 상장')
    expect(w.find('.cert__t').text()).toBe('만보상')
  })

  it('시간대 · 닉네임이 없는 예전 응답에서도 깨지지 않고, 시간대 화면을 숨긴다', async () => {
    api.getPets.mockImplementation(async () => petsResponse({ hours: undefined, nickname: undefined }))
    await openApp()
    expect(w.find('.leaf__title').text()).toMatch(/^\d{4}년, 하루와 걸은 날$/)
    await tier('상장')
    expect(w.find('.cert__who').exists()).toBe(false)
    await tier('일상')
    expect(w.text()).not.toContain('시간대별 걸음')
    expect(w.text()).toContain('요일마다 하루 평균')
    await tab('하루하루')
    await next()
    expect(w.text()).toContain('시간대 기록이 없어서')
  })
})

describe('파일 고르기: 앱 기록과 합치기', () => {
  it('앱 기록이 늦게 와서 장 수가 바뀌어도 보던 쪽이 그대로다', async () => {
    let late
    api.getPets.mockImplementation(() => new Promise((r) => (late = r)))
    await openFile(fileOf(day(5), day(4)))
    expect(w.vm.days).toHaveLength(2)
    await tier('달력')
    await w.findAll('.mcal__d')[1].trigger('click')
    const before = w.find('.lcal').text()
    late(petsResponse())
    await flushPromises()
    expect(w.vm.days).toHaveLength(12) // 앱에만 있는 날도 들어온다
    expect(w.vm.days.map((d) => d.source).filter((s) => s === 'both')).toHaveLength(2)
    expect(w.find('.lcal').text()).toBe(before)
    expect(w.text()).toContain('앱 + 구글 지도')
    // 길과 걸음이 둘 다 있는 날은 바꿔 볼 수 있다
    expect(w.findAll('.swap__b').map((b) => b.text())).toEqual(['걸은 길', '하루 언덕길'])
    await w.findAll('.swap__b')[1].trigger('click')
    expect(w.find('.hill').exists()).toBe(true)
  })

  it('요약에는 장면과 상장을 둘 다, 일상에는 달마다 걸은 거리 · 이동 · 여행 도장을 남긴다', async () => {
    await openFile(fileOf(day(5), day(4), day(20)))
    for (const t of ['올해의 장면', '올해 받은 상장', '함께 걸은 거리', '앱 12일과 구글 지도 3일이 만나 일기 13일']) expect(w.text()).toContain(t)
    await tier('일상')
    expect(w.text()).toContain('시간대별 걸음')
    expect(w.text()).toContain('같이 걸은 펫')
    await next()
    for (const t of ['달마다 걸은 거리', '어떻게 움직였나', '여행 도장', '거리 TOP 5']) expect(w.text()).toContain(t)
  })
})

describe('묻기', () => {
  it('파일 없이도 모든 질문을 AI가 답하고, 닉네임은 이름표로 보냈다가 조사에 맞춰 되돌린다', async () => {
    await openApp()
    await tab('묻기')
    await flushPromises()
    expect(api.getOverview).toHaveBeenCalledTimes(1)
    for (const q of ['내가 누구게?', '하루에 얼마나 걸어?', '심심해', '콩콩이가 제일 많이 걸은 날은?']) {
      const pet = await ask(q)
      expect(pet.text()).toContain('콩콩아, 좋아!')
      expect(pet.text()).toContain('AI가 내 기록을 보고 답했어요')
    }
    expect(api.diaryAsk).toHaveBeenCalledTimes(4)
    const sent = JSON.stringify(api.diaryAsk.mock.calls)
    expect(sent).not.toContain(NICK)
    expect(sent).not.toMatch(/20\d\d-|\d월/)
    const last = api.diaryAsk.mock.calls.at(-1)[0]
    expect(last).toMatchObject({ scope: 'app', nick: true, mate: false, question: '{nick}이가 제일 많이 걸은 날은?' })
    expect(last.history).toHaveLength(6)
    expect(last.history[1]).toEqual({ role: 'pet', text: '{nick}아, 좋아!' })
  })

  it('통계 쪽지를 쓴 답에는 막대 · 숫자 칸을 붙이고, 통계를 기다려서 보낸다', async () => {
    let done
    const real = api.getOverview.getMockImplementation()
    api.getOverview.mockImplementationOnce(() => new Promise((r) => (done = async () => r(await real()))))
    await openApp()
    await tab('묻기')
    api.diaryAsk.mockImplementation(async (body) => ({ source: 'ai', answer: '저녁에 많이 걸어!', expression: 'happy', sources: [], used: body.notes.some((n) => n.id === 'streak') ? ['streak'] : [], next: [] }))
    const asking = ask('며칠째 이어서 걷고 있어?')
    await flushPromises()
    expect(api.diaryAsk).not.toHaveBeenCalled()
    expect(w.findAll('.msg--pet').at(-1).text()).toBe('생각하는 중')
    await done()
    await asking
    await flushPromises()
    const pet = w.findAll('.msg--pet').at(-1)
    expect(pet.text()).toContain('내 통계에서 찾았어요')
    expect(pet.text()).toContain('12일')
    expect(pet.text()).not.toContain('근거 날짜 없음')
  })

  it('이름을 알려 주는 말은 AI로 보내지 않고, 알려 준 이름도 이름표로 가린다', async () => {
    await openApp()
    await tab('묻기')
    expect((await ask('보리라고 불러줘')).text()).toContain('보리')
    expect(api.diaryAsk).not.toHaveBeenCalled()
    expect((await ask('보리가 제일 많이 걸은 날은?')).text()).toContain('보리야, 좋아!')
    expect(JSON.stringify(api.diaryAsk.mock.calls)).not.toMatch(/보리|콩콩/)
  })

  it('AI가 안 되면 규칙이 답한다: 앞 이야기도 그대로 이어진다', async () => {
    api.diaryAsk.mockRejectedValue(new Error('down'))
    await openApp()
    await tab('묻기')
    await flushPromises()
    expect((await ask('내가 누구게?')).text()).toContain('콩콩아, 안녕!')
    const stat = await ask('하루에 얼마나 걸어?')
    expect(stat.text()).toContain('6,900걸음')
    expect(stat.text()).toContain('내 통계에서 찾았어요')
    expect((await ask('제일 많이 걸은 날은?')).text()).toContain('12,000걸음')
    expect((await ask('다음은?')).text()).toContain('두 번째')
    expect(w.findAll('.msg--pet').at(-1).text()).toContain('AI에 연결하지 못해')
  })

  it('통계를 못 불러와도 일기 답은 그대로 되고, 다음에 다시 물으면 또 불러온다', async () => {
    api.diaryAsk.mockRejectedValue(new Error('down')) // 규칙 답으로 본다
    api.getOverview.mockRejectedValue(new Error('down'))
    await openApp()
    await tab('묻기')
    expect((await ask('또래보다 많이 걸어?')).text()).toContain('불러오지 못했어')
    expect((await ask('제일 많이 걸은 날은?')).text()).toContain('12,000걸음')
    const calls = api.getOverview.mock.calls.length
    await ask('요즘 걸음이 늘었어?')
    expect(api.getOverview.mock.calls.length).toBeGreaterThan(calls)
  })
})

describe('AI가 쓴 일기 글', () => {
  /** 가짜 AI: 종류마다 정한 글. 첫 쪽지의 이름표도 섞는다 */
  const write = async ({ items }) => ({
    source: 'ai',
    note: null,
    items: Object.fromEntries(items.map((x) => [x.id, x.kind === 'review' ? { talk: ['{nick아}, 새 한 해 정리야!', '둘', '셋', '넷'], diary: [], note: null } : x.kind === 'day' ? { talk: ['새 까닭이야!', '새 말이야.'], diary: ['{nick이랑} 새로 쓴 일기다.', '{d1}을 기억한다.'], note: null } : { talk: [], diary: [], note: '새 상장 쪽지!' }])),
  })
  const calls = () => api.diaryWrite.mock.calls.map((c) => c[0])

  it('보고 있는 장의 글은 바꾸지 않고, 다음에 열면 AI가 쓴 글을 보인다. 이름과 날짜는 되돌린다', async () => {
    api.diaryWrite.mockImplementation(write)
    await openApp()
    await flushPromises()
    expect(calls()[0]).toMatchObject({ scope: 'app', nick: true, items: [{ id: 'w1', kind: 'review', speaker: '하루' }] })
    const sent = JSON.stringify(calls())
    expect(sent).not.toMatch(/콩콩|20\d\d-|\d월|km|여행/)
    expect(w.text()).not.toMatch(/새 한 해|새 상장/)
    await tab('하루하루')
    await next()
    expect(w.find('.note').text()).toContain('콩콩이랑 새로 쓴 일기다.')
    expect(w.find('.note').text()).toMatch(/\d+월 \d+일을 기억한다/)
    expect(w.text()).toContain('글은 걸음 기록 요약을 보고 AI가 썼어요')
    await tab('돌아보기')
    expect(w.findComponent({ name: 'DialogueBox' }).props('lines')[0]).toBe('콩콩아, 새 한 해 정리야!')
    await tier('상장')
    expect(w.find('.jot').text()).toContain('새 상장 쪽지!')
  })

  it('늦게 온 글은 보고 있는 장을 바꾸지 않고, 받은 글은 같은 탭에서 다시 부르지 않는다', async () => {
    const waiting = []
    api.diaryWrite.mockImplementation((body) => new Promise((r) => waiting.push(async () => r(await write(body)))))
    await openApp()
    await tab('하루하루')
    await next()
    const before = w.find('.note').text()
    while (waiting.length) {
      await waiting.shift()()
      await flushPromises()
    }
    expect(w.find('.note').text()).toBe(before)
    const n = calls().length
    await next()
    expect(w.find('.note').text()).toContain('새로 쓴 일기다')
    // 닫았다가 다시 열어도 받은 글을 쓰고 또 부르지 않는다
    w.unmount()
    await openApp()
    await tab('하루하루')
    await next()
    expect(w.find('.note').text()).toContain('새로 쓴 일기다')
    expect(calls()).toHaveLength(n)
  })

  it('AI가 안 되면 규칙 글을 보인다', async () => {
    api.diaryWrite.mockRejectedValue(new Error('down'))
    await openApp()
    await tab('하루하루')
    await next()
    await flushPromises()
    expect(w.text()).toContain('앱 기록으로 이 브라우저 안에서 그린 장이에요')
    expect(w.findAll('.note li').length).toBeGreaterThan(1)
    expect(calls().length).toBeLessThanOrEqual(5) // 네 번 이어서 실패하면 그만 부른다(그 사이 보낸 것까지)
  })
})

describe('묻기: 다른 산책러의 닉네임', () => {
  const FOUND = { source: 'rule', answer: '두부 님과는 걷는 패턴이 72% 비슷해요. 걷는 시간대는 81%, 요일은 77% 비슷해요.', facts: { label: '두부 님과 비슷한 정도', value: 72, unit: '%', bars: [{ label: '두부', value: 72, strong: true }, { label: '산책러 평균', value: 60, strong: false }], bar_unit: '%' } }
  const NONE = { source: 'rule', answer: '그 닉네임은 비교할 수 있는 사람 중에 없어요. 앱 전체 랭킹에 참여하고 최근 4주에 7일 이상 걸은 사람만 비교할 수 있어요.', facts: null }

  it('앱의 묻기에만 물어 닮은 정도를 답하고, 닉네임은 뒤의 대화에서도 AI로 보내지 않는다', async () => {
    await openApp()
    await tab('묻기')
    await flushPromises()
    let done
    api.askQuestion.mockImplementationOnce(() => new Promise((r) => (done = r)))
    expect((await ask('나랑 두부랑 얼마나 닮았어?')).text()).toBe('생각하는 중')
    done(FOUND)
    await flushPromises()
    const pet = w.findAll('.msg--pet').at(-1)
    expect(pet.text()).toContain('두부 님이랑은 72% 닮았어. 걷는 시간대는 81%, 요일은 77% 비슷해.')
    expect(pet.text()).toContain('내 통계에서 찾았어요, 나와 비슷한 정도')
    expect(pet.text()).not.toMatch(/AI가 내 기록을|근거/)
    expect(api.askQuestion).toHaveBeenLastCalledWith('나랑 두부랑 얼마나 닮았어?', { timeout: 10000 })

    // 이름만 바꾼 말. 없는 닉네임이면 다른 사람 이야기 없이 없다고만 한다
    api.askQuestion.mockResolvedValueOnce(NONE)
    const none = await ask('보리 라는 친구랑은?')
    expect(api.askQuestion).toHaveBeenLastCalledWith('보리 라는 친구랑은 비슷해?', { timeout: 10000 })
    expect(none.text()).toMatch(/^그 닉네임은 비교할 수 있는 산책러 중에 없어/)
    expect(none.text()).not.toContain('%')
    expect(api.diaryAsk).not.toHaveBeenCalled()

    await ask('심심해')
    expect(api.diaryAsk).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(api.diaryAsk.mock.calls[0][0])).not.toMatch(/두부|보리/)
    expect(api.askQuestion).toHaveBeenCalledTimes(2)
  })

  it('서버가 안 되면 다시 물어봐 달라고 하고, 다시 물으면 비교해 준다', async () => {
    await openApp()
    await tab('묻기')
    await flushPromises()
    api.askQuestion.mockRejectedValueOnce(new Error('down'))
    expect((await ask('나랑 두부랑 닮았어?')).text()).toContain('지금은 그 닉네임을 찾아보지 못했어')
    api.askQuestion.mockResolvedValueOnce(FOUND)
    expect((await ask('나랑 두부랑 닮았어?')).text()).toContain('72% 닮았어')
    expect(api.diaryAsk).not.toHaveBeenCalled()
  })
})
