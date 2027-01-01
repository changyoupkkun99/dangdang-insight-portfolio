import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

// 앱 걸음은 서버 검색으로 받는다. 테스트에서는 가짜로 바꾸고, 무엇을 보냈는지 본다.
const searchRecords = vi.fn(async () => ({ items: [{ date: '2026-08-02', steps: 9100 }], total: 1 }))
const getPets = vi.fn(async () => ({
  status: 'ok',
  companion_id: 'haru',
  pets: [
    { id: 'mochi', name: '모찌', owned: true, portrait: 'data:image/png;base64,MMMM' },
    { id: 'haru', name: '하루', owned: true, portrait: 'data:image/png;base64,AAAA' },
    { id: 'dino', name: null, owned: false, portrait: 'data:image/png;base64,BBBB' },
  ],
  days: { '2026-08-01': 'haru', '2026-08-02': 'haru', '2026-08-03': 'mochi' },
}))
const getOverview = vi.fn(async () => ({ has_data: false, me: null }))
// AI 도우미(선택 동의를 켰을 때만): 무엇을 보냈는지 보고, 정한 목록 안의 값만 돌려준다
const diaryPlaceNames = vi.fn(async (cells) => ({
  source: 'ai',
  note: null,
  names: cells.map((c) => ({ ...c, name: '울루루', country: '호주', kind: 'mountain' })),
}))
const diaryPetPose = vi.fn(async (scenes) => ({
  source: 'ai',
  note: null,
  placements: Object.fromEntries(scenes.map((s) => [s.key, { slot: 'path_left', direction: 'left', pose: 'sit', caption: '여기 좋다!' }])),
}))
const refIn = (body, id) => /\{(d\d+)\}/.exec(body.notes.find((n) => n.id === id).text)[1]
const diaryAsk = vi.fn(async (body) => {
  const ref = refIn(body, body.scope === 'place' ? 'kmtop-1' : 'most-1')
  return { source: 'ai', note: null, answer: `{${ref}}이 최고였어!`, expression: 'happy', sources: [ref], used: [], next: ['다음은?', '제일 적게 걸은 날은?'] }
})
const diaryWrite = vi.fn(async () => ({ source: 'rule', items: {}, note: null })) // 일기 글은 WalkDiaryApp · diaryWrite 시험에서 본다
// 서버에 AI 도우미가 준비된 것으로 친다(그래야 선택 동의가 보인다)
const config = vi.hoisted(() => ({ diary_ai: true }))
vi.mock('../../src/lib/auth.js', async (original) => {
  const real = await original()
  return { ...real, auth: new Proxy(real.auth, { get: (t, k) => (k === 'config' ? config : t[k]) }) }
})

vi.mock('../../src/api/index.js', () => ({
  searchRecords: (...a) => searchRecords(...a),
  getPets: (...a) => getPets(...a),
  getOverview: (...a) => getOverview(...a),
  diaryPlaceNames: (...a) => diaryPlaceNames(...a),
  diaryPetPose: (...a) => diaryPetPose(...a),
  diaryAsk: (...a) => diaryAsk(...a),
  diaryWrite: (...a) => diaryWrite(...a),
}))

const { MOCHI_PORTRAIT } = await import('../../src/lib/mochi.js')
const { forgetTalk } = await import('../../src/lib/askStore.js')
const { forgetWriting } = await import('../../src/lib/diaryWrite.js')
const { default: WalkDiaryView } = await import('../../src/views/WalkDiaryView.vue')
const { default: DiaryBook } = await import('../../src/components/diary/DiaryBook.vue')

const iso = (date, h, m = 0) => `${date}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00.000+09:00`
const geo = (lat, lon) => ({ latLng: `${lat}°, ${lon}°` })
function dayJson(date, km) {
  return [
    { startTime: iso(date, 0, 5), endTime: iso(date, 17), visit: { topCandidate: { placeId: 'home', placeLocation: geo(36.9, 128.3) } } },
    { startTime: iso(date, 17), endTime: iso(date, 18), activity: { start: geo(36.9, 128.3), end: geo(36.9, 128.3), distanceMeters: km * 1000, topCandidate: { type: 'WALKING' } } },
    {
      startTime: iso(date, 17),
      endTime: iso(date, 18),
      timelinePath: [0, 1, 2, 3].map((i) => ({ point: `${36.9 + i * 0.002}°, ${128.3 + (i % 2) * 0.002}°`, time: iso(date, 17, i * 15) })),
    },
  ]
}
const FILE_TEXT = JSON.stringify({ semanticSegments: [...dayJson('2026-08-01', 4.2), ...dayJson('2026-08-02', 6.5), ...dayJson('2026-08-03', 1.1)] })

async function openDiary(text = FILE_TEXT, options = {}) {
  const w = mount(WalkDiaryView, { attachTo: document.body, ...options })
  await w.find('.agree input').setValue(true)
  const input = w.find('input[type="file"]')
  Object.defineProperty(input.element, 'files', { value: [new File([text], 'Timeline.json', { type: 'application/json' })] })
  await input.trigger('change')
  await new Promise((r) => setTimeout(r, 1000)) // 풀밭 달리기 최소 시간
  await flushPromises()
  return w
}

afterEach(() => {
  forgetTalk()
  forgetWriting()
  window.localStorage.clear()
  searchRecords.mockClear()
  getPets.mockClear()
  document.body.innerHTML = ''
})

describe('WalkDiaryView', () => {
  it('동의하지 않으면 파일을 읽지 않는다', async () => {
    const w = mount(WalkDiaryView)
    const input = w.find('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [new File([FILE_TEXT], 't.json')] })
    await input.trigger('change')
    expect(w.find('[role="alert"]').text()).toContain('동의')
    expect(searchRecords).not.toHaveBeenCalled()
  })

  it('책갈피는 돌아보기 · 하루하루 · 묻기 세 개이고, 마지막 장은 묻기다', async () => {
    const w = await openDiary()
    expect(w.findAll('.ribbon').map((b) => b.text())).toEqual(['돌아보기', '하루하루', '묻기'])
    await w.findAll('.ribbon')[2].trigger('click')
    const book = w.findComponent(DiaryBook)
    expect(book.props('canNext')).toBe(false)
    expect(book.props('pageLabel')).toBe('내 펫에게 묻기')
  })

  it('AI 선택 동의는 기본으로 꺼져 있다', () => {
    const w = mount(WalkDiaryView)
    const opt = w.find('.agree--opt')
    expect(opt.text()).toContain('도시 수준의 대략적 위치가 AI로 전송돼요')
    expect(opt.find('input').element.checked).toBe(false)
  })

  it('AI 도우미가 없는 서버에서는 위치 전송 동의를 묻지 않는다', () => {
    config.diary_ai = false
    const w = mount(WalkDiaryView)
    expect(w.find('.agree--opt').exists()).toBe(false)
    expect(w.text()).not.toContain('AI로 전송돼요')
    config.diary_ai = true
  })

  it('파일을 펼치면 돌아보기 요약부터 보이고, 서버에는 날짜 범위만 보낸다', async () => {
    const w = await openDiary()
    expect(w.text()).toContain('2026년, 하루와 걸은 길') // 기본 주인공: 앱에서 지금 같이 걷는 펫
    expect(w.text()).toContain('11.8')
    expect(searchRecords).toHaveBeenCalledTimes(1)
    const sent = JSON.stringify(searchRecords.mock.calls[0][0])
    expect(sent).not.toMatch(/36\.36|127\.35|lat|lon/)
    // 앱 기록이 있는 날을 모두 넣으므로 파일 기간보다 넓게 묻는다(한 번에)
    const asked = searchRecords.mock.calls[0][0]
    expect(Object.keys(asked).sort()).toEqual(['date_from', 'date_to', 'page', 'size', 'sort'])
    expect(asked.date_from <= '2026-08-01' && asked.date_to >= '2026-08-03').toBe(true)
    expect(w.text()).toContain('앱 걸음 1일 맞춤')
    expect(getPets).toHaveBeenCalledTimes(1)
    expect(getPets.mock.calls[0]).toEqual([])
  })

  it('가진 펫을 누르면 일기 주인공이 바뀐다: 제목 · 한 해 정리 · 편지 · 기록 없는 날의 펫', async () => {
    const w = await openDiary()
    const cards = () => w.findAll('.pet')
    expect(cards()[2].element.tagName).toBe('DIV') // 안 가진 펫은 누를 수 없다
    expect(cards()[1].attributes('aria-pressed')).toBe('true')
    await cards()[0].trigger('click')
    expect(w.find('.leaf__title').text()).toBe('2026년, 모찌와 걸은 길')
    expect(cards()[0].attributes('aria-pressed')).toBe('true')
    expect(cards()[0].classes()).toContain('pet--on')
    expect(cards()[1].classes()).not.toContain('pet--on')
    expect(w.text()).toContain('모찌의 한 해 정리')
    await cards()[2].trigger('click') // 안 가진 펫: 그대로
    expect(w.find('.leaf__title').text()).toBe('2026년, 모찌와 걸은 길')
    await cards()[1].trigger('click')
    expect(w.find('.leaf__title').text()).toBe('2026년, 하루와 걸은 길')
    expect(w.text()).toContain('하루의 한 해 정리')
    expect(w.text()).toContain('— 하루가')
    expect(getPets).toHaveBeenCalledTimes(1) // 펫을 바꿔도 서버에 다시 묻지 않는다
  })

  it('내 펫들: 가진 펫은 이름과 함께 걸은 날, 안 가진 펫은 ???, 지금 펫에 표시', async () => {
    const w = await openDiary()
    const cards = w.findAll('.pet')
    expect(cards.map((c) => c.find('.pet__name').text())).toEqual(['모찌', '하루', '???'])
    expect(cards[1].text()).toContain('2일 같이')
    expect(cards[1].classes()).toContain('pet--on')
    expect(cards[2].classes()).toContain('pet--none')
    expect(w.find('.moodline').exists()).toBe(true)
  })

  it('하루 장에서는 그날 같이 걸은 펫이 말한다', async () => {
    const w = await openDiary()
    await w.findAll('.ribbon').find((b) => b.text() === '하루하루').trigger('click')
    await w.findAll('.idx__b')[1].trigger('click') // 8월 2일: 하루
    expect(w.find('.dlg__name').text()).toBe('하루')
    expect(w.find('.dlg__img').attributes('src')).toContain('AAAA')
    expect(w.text()).toContain('하루랑 걸었어요')
    // 걸은 길도 그날의 펫 한 마리가 걷는다
    expect(w.text()).toContain('하루랑 다시 걷기')
    expect(w.findAll('.walk__pet').map((i) => i.attributes('href'))).toEqual(['data:image/png;base64,AAAA'])
  })

  it('펫 정보를 못 받아도 일기는 모찌가 안내한다', async () => {
    // 첫 장에서 한 번, 파일을 열 때 한 번 더 물어본다
    getPets.mockRejectedValueOnce(new Error('404')).mockRejectedValueOnce(new Error('404'))
    const w = await openDiary()
    expect(getPets).toHaveBeenCalledTimes(2)
    expect(w.text()).toContain('앱 펫 정보를 불러오지 못했어요')
    await w.findAll('.ribbon').find((b) => b.text() === '하루하루').trigger('click')
    await w.findAll('.idx__b')[0].trigger('click')
    expect(w.find('.dlg__name').text()).toBe('모찌')
  })

  it('책갈피 · 다음 장 · 근거 날짜로 하루 장을 넘긴다', async () => {
    const w = await openDiary()
    const ribbon = (label) => w.findAll('.ribbon').find((b) => b.text() === label)

    await ribbon('하루하루').trigger('click')
    expect(w.find('.leaf__title').text()).toBe('기억할 날 3장') // 목차부터
    await w.find('[aria-label="다음 장"]').trigger('click')
    await w.find('[aria-label="다음 장"]').trigger('click')
    expect(w.find('.leaf__kicker').text()).toBe('특별한 날 2 / 3 · 2026년 8월 2일 일요일')
    expect(w.text()).toContain('9,100')

    await ribbon('묻기').trigger('click')
    await w.findAll('.sug').find((b) => b.text() === '제일 많이 걸은 날은?').trigger('click')
    expect(w.find('.msg--pet').text()).toContain('8월 2일')
    await w.find('.msg--pet .dchip').trigger('click')
    expect(w.find('.leaf__kicker').text()).toContain('8월 2일 일요일')
  })

  it('기록에 없는 질문엔 근거 없이 모른다고 답한다', async () => {
    const w = await openDiary()
    await w.findAll('.ribbon').find((b) => b.text() === '묻기').trigger('click')
    diaryAsk.mockRejectedValueOnce(new Error('down')) // AI가 안 될 때의 규칙 답
    await w.find('.ask__in').setValue('몸무게 얼마야?')
    await w.find('form.ask').trigger('submit')
    await flushPromises()
    expect(w.find('.msg--pet').text()).toContain('모르겠')
    expect(w.find('.msg--pet').text()).toContain('근거 날짜 없음')
  })
})

describe('달력 → 하루 → 돌아가기', () => {
  const label = (w) => w.find('.foot__page').text()
  const toCalendar = async (w) => {
    await w.findAll('.tier').find((b) => b.text() === '달력').trigger('click')
    expect(label(w)).toContain('돌아보기 · 달력 8월')
  }

  it('달력은 한 쪽에 한 달, 칸에는 날짜 · km · 표정', async () => {
    const w = await openDiary()
    await toCalendar(w)
    const cells = w.findAll('.mcal__d')
    expect(cells).toHaveLength(3)
    expect(cells[0].text()).toContain('1')
    expect(cells[0].text()).toContain('4.2km')
    // 칸 얼굴은 일기 주인공(기본: 앱 짝꿍 하루)의 앱 그림, 표정은 색 띠와 읽기 글로
    expect(cells[0].find('img.hface').attributes('src')).toContain('AAAA')
    expect(cells[0].attributes('aria-label')).toContain('하루')
    // 한 달뿐이면 오른쪽 쪽은 달 고르기
    expect(w.text()).toContain('달 고르기')
  })

  it('주인공을 바꾸면 쪽 설명 · 표정 줄 · 달력 · 하루 도장 · 묻기가 같이 바뀐다', async () => {
    const w = await openDiary()
    const ribbon = (t) => w.findAll('.ribbon').find((b) => b.text() === t)
    // 기본: 앱 짝꿍 하루
    expect(w.find('.sky__desc').text()).toContain('하루와 함께')
    expect(w.find('.moodline').attributes('aria-label')).toBe('올해 하루 표정')
    expect(w.findAll('.moodline__chip').length).toBeGreaterThan(0) // 기분은 색과 표정 이름으로
    await ribbon('묻기').trigger('click')
    expect(w.find('.leaf__title').text()).toBe('하루야, 궁금한 게 있어')
    expect(w.text()).toContain('하루는 내 통계와 이 일기장 안에서만')
    expect(w.find('.dlg__name').text()).toBe('하루')
    expect(w.find('.ask__in').attributes('aria-label')).toBe('하루에게 물어볼 말')
    diaryAsk.mockRejectedValueOnce(new Error('down')) // AI가 안 될 때의 규칙 답
    await w.find('.ask__in').setValue('안녕')
    await w.find('form.ask').trigger('submit')
    await flushPromises()
    expect(w.text()).toContain('나는 하루야')
    // 주인공을 모찌로
    await ribbon('돌아보기').trigger('click')
    await w.findAll('.pet')[0].trigger('click')
    expect(w.find('.sky__desc').text()).toContain('모찌와 함께')
    expect(w.find('.moodline').attributes('aria-label')).toBe('올해 모찌 표정')
    expect(w.findAll('.moodline__chip').length).toBeGreaterThan(0) // 모찌도 다른 펫과 똑같이
    expect(w.find('.dlg__img').attributes('src')).toContain('MMMM')
    await toCalendar(w)
    expect(w.findAll('.mcal__d')[0].find('img.hface').attributes('src')).toContain('MMMM')
    expect(w.findAll('.mcal__d')[0].classes().some((c) => c.startsWith('mood--'))).toBe(true)
    await ribbon('묻기').trigger('click')
    expect(w.find('.leaf__title').text()).toBe('모찌야, 궁금한 게 있어')
    expect(w.find('.dlg__img').attributes('src')).toContain('MMMM')
    expect(w.find('.dlg__name').text()).toBe('모찌')
    // 하루 쪽 도장: 그날 실제로 같이 걸은 펫(8/1은 하루, 8/3은 모찌)
    await ribbon('돌아보기').trigger('click')
    await toCalendar(w)
    await w.findAll('.mcal__d')[0].trigger('click')
    expect(w.find('.leaf__kicker').text()).toContain('8월 1일')
    expect(w.find('.stamp').attributes('title')).toMatch(/^오늘의 하루: /)
    expect(w.find('.stamp img.hface').exists()).toBe(true)
  })

  it('달력에서 간 날에만 리본이 생기고, 누르면 그 달 쪽으로 돌아간다(라우터 없이)', async () => {
    const w = await openDiary()
    expect(w.find('.backmark').exists()).toBe(false)
    await w.findAll('.ribbon').find((b) => b.text() === '하루하루').trigger('click')
    expect(w.find('.backmark').exists()).toBe(false) // 책갈피로 온 날에는 없다
    await w.findAll('.ribbon').find((b) => b.text() === '돌아보기').trigger('click')
    await toCalendar(w)
    await w.findAll('.mcal__d')[1].trigger('click')
    expect(w.find('.leaf__kicker').text()).toContain('8월 2일')
    expect(w.find('.backmark').text()).toBe('← 달력')
    await w.find('.backmark').trigger('click')
    expect(label(w)).toContain('돌아보기 · 달력')
    expect(w.find('.backmark').exists()).toBe(false)
  })

  it('옆 탭으로 가면 리본을 지운다', async () => {
    const w = await openDiary()
    await toCalendar(w)
    await w.findAll('.mcal__d')[0].trigger('click')
    expect(w.find('.backmark').exists()).toBe(true)
    await w.findAll('.ribbon').find((b) => b.text() === '묻기').trigger('click')
    await w.findAll('.ribbon').find((b) => b.text() === '하루하루').trigger('click')
    expect(w.find('.backmark').exists()).toBe(false)
  })

  it('브라우저 뒤로 가기도 같은 동작', async () => {
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/diary', component: { render: () => null } }] })
    router.push('/diary')
    await router.isReady()
    const w = await openDiary(FILE_TEXT, { global: { plugins: [router] } })
    await toCalendar(w)
    await w.findAll('.mcal__d')[2].trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.from).toBe('calendar')
    expect(w.find('.leaf__kicker').text()).toContain('8월 3일')
    router.back()
    await flushPromises()
    expect(router.currentRoute.value.query.from).toBeUndefined()
    expect(label(w)).toContain('돌아보기 · 달력')
    expect(w.find('.backmark').exists()).toBe(false)
  })
})

describe('앱 걸음을 못 불러왔을 때', () => {
  it('"앱을 쓰기 전"이 아니라 "불러오지 못했어"라고 말한다', async () => {
    searchRecords.mockRejectedValueOnce(new Error('503'))
    const w = await openDiary()
    expect(w.text()).toContain('앱 걸음을 불러오지 못했어요')
    expect(w.find('.bigs__v--none').text()).toBe('불러오지 못했어요')
    await w.findAll('.ribbon').find((b) => b.text() === '하루하루').trigger('click')
    await w.findAll('.idx__b')[0].trigger('click')
    expect(w.text()).toContain('불러오지 못함')
    expect(w.text()).not.toContain('쓰기 전')
  })

  const reload = (w) => w.findAll('.head__right .btn').find((b) => b.text() === '다시 불러오기')

  it('"다시 불러오기"를 누르면 파일을 다시 올리지 않아도 걸음이 붙는다', async () => {
    searchRecords.mockRejectedValueOnce(Object.assign(new Error('늦음'), { status: 0, code: 'timeout' }))
    const w = await openDiary()
    expect(searchRecords.mock.calls[0][1]).toEqual({ timeout: 10000, retries: 2 }) // 한 번에 10초, 두 번까지 다시
    await reload(w).trigger('click')
    await flushPromises()
    expect(w.text()).toContain('앱 걸음 1일 맞춤')
    expect(reload(w)).toBeUndefined()
    expect(w.text()).toContain('11.8') // 일기는 그대로
  })

  it('일부만 왔으면 받은 날은 두고 못 받은 날만 다시 묻는다. 또 실패해도 받은 날은 남는다', async () => {
    // 지어낸 걸음: 첫 쪽에 8/3 하나와 빈 날들(30줄), 둘째 쪽에서 끊김
    const page1 = Array.from({ length: 30 }, (_, i) => ({ date: '2026-08-03', steps: 3000 + (i ? 0 : 1) }))
    const down = Object.assign(new Error('늦음'), { status: 0, code: 'timeout' })
    searchRecords.mockResolvedValueOnce({ items: page1, total: 60 }).mockRejectedValueOnce(down)
    const w = await openDiary()
    expect(w.text()).toContain('앱 걸음 1일 맞춤 (오래된 날은 다 못 불러왔어요)')
    searchRecords.mockRejectedValueOnce(down)
    await reload(w).trigger('click')
    await flushPromises()
    expect(w.text()).toContain('앱 걸음 1일 맞춤 (오래된 날은 다 못 불러왔어요)')
    await reload(w).trigger('click')
    await flushPromises()
    expect(searchRecords.mock.calls.at(-1)[0]).toMatchObject({ date_from: searchRecords.mock.calls[0][0].date_from, date_to: '2026-08-02' })
    expect(w.text()).toContain('앱 걸음 2일 맞춤')
    expect(w.text()).not.toContain('다 못 불러왔어요')
    expect(reload(w)).toBeUndefined()
  })
})

describe('앱 걸음은 내 펫 응답과 내 기록 검색 두 곳에서 온다', () => {
  // 지어낸 걸음. 내 펫 응답: 8/1 · 8/2, 검색(기본 가짜): 8/2 하나
  const petsWith = (steps) => ({ status: 'ok', companion_id: 'mochi', pets: [{ id: 'mochi', name: '모찌', owned: true, portrait: null }], days: {}, steps })
  const TWO = petsWith({ '2026-08-01': 4100, '2026-08-02': 4200 })
  const down = () => Object.assign(new Error('끊김'), { status: 0, code: 'timeout' })
  const later = () => {
    let done
    let fail
    const promise = new Promise((resolve, reject) => ([done, fail] = [resolve, reject]))
    return { promise, done, fail }
  }
  const status = (w) => w.find('.head__right .app').text()
  const reload = (w) => w.findAll('.head__right .btn').find((b) => b.text() === '다시 불러오기')
  /** 날마다 [일, 걸음, 상태] */
  const stepCells = (w) => w.vm.days.map((d) => [d.date.slice(-2), d.steps, d.stepState])

  it('두 요청을 같이 보내고, 내 펫 쪽이 먼저 오면 그 걸음부터 보여 준 뒤 겹치는 날은 검색 값으로 바꾼다', async () => {
    const slow = later()
    searchRecords.mockImplementationOnce(() => slow.promise)
    getPets.mockResolvedValueOnce(TWO)
    const w = await openDiary()
    expect([searchRecords.mock.calls.length, getPets.mock.calls.length]).toEqual([1, 1])
    expect(status(w)).toBe('앱 걸음 2일 맞춤 (더 불러오는 중…)')
    expect(stepCells(w)).toEqual([['01', 4100, 'ok'], ['02', 4200, 'ok'], ['03', null, 'loading']])
    expect(reload(w)).toBeUndefined()
    slow.done({ items: [{ date: '2026-08-02', steps: 9100 }], total: 1 })
    await flushPromises()
    expect(status(w)).toBe('앱 걸음 2일 맞춤')
    expect(stepCells(w)).toEqual([['01', 4100, 'ok'], ['02', 9100, 'ok'], ['03', null, 'unknown']])
  })

  it('검색이 먼저 와도 겹치는 날은 검색 값이 남는다', async () => {
    const slow = later()
    getPets.mockImplementationOnce(() => slow.promise)
    const w = await openDiary()
    expect(status(w)).toBe('앱 걸음 1일 맞춤 (더 불러오는 중…)')
    slow.done(TWO)
    await flushPromises()
    expect(stepCells(w)).toEqual([['01', 4100, 'ok'], ['02', 9100, 'ok'], ['03', null, 'unknown']])
  })

  it('검색이 실패해도 내 펫 쪽 걸음은 그대로 두고, 오류나 "다시 불러오기"를 보이지 않는다', async () => {
    const slow = later()
    searchRecords.mockImplementationOnce(() => slow.promise)
    getPets.mockResolvedValueOnce(TWO)
    const w = await openDiary()
    slow.fail(down())
    await flushPromises()
    expect(status(w)).toBe('앱 걸음 2일 맞춤')
    expect(stepCells(w)).toEqual([['01', 4100, 'ok'], ['02', 4200, 'ok'], ['03', null, 'unknown']])
    expect(reload(w)).toBeUndefined()
    expect(w.text()).toContain('8,300걸음') // 돌아보기 합계(4,100 + 4,200)
  })

  it('둘 다에 없는 날은 0걸음이 아니라 "알 수 없음"이라고 쓴다', async () => {
    searchRecords.mockResolvedValueOnce({ items: [], total: 0 })
    getPets.mockResolvedValueOnce(petsWith({ '2026-08-02': 4200 }))
    const w = await openDiary()
    await w.findAll('.tier').find((b) => b.text() === '달력').trigger('click')
    await w.findAll('.mcal__d')[0].trigger('click') // 8월 1일: 구글 지도에만 있는 날
    expect(w.find('.stat--none .stat__v').text()).toBe('알 수 없음')
    expect(w.text()).not.toMatch(/쓰기 전|(^|[^\d,])0걸음/)
  })

  it('검색이 404여도 내 펫 쪽에 걸음이 있으면 그 걸음을 보여 준다', async () => {
    searchRecords.mockRejectedValueOnce(Object.assign(new Error('nf'), { status: 404, code: 'not_found' }))
    getPets.mockResolvedValueOnce(TWO)
    const w = await openDiary()
    expect(status(w)).toBe('앱 걸음 2일 맞춤')
    expect(w.text()).not.toContain('앱 기록이 없어요')
  })

  it('검색이 일부만 왔어도 내 펫 쪽이 왔으면 오래된 날을 그 값으로 채운다', async () => {
    const page1 = Array.from({ length: 30 }, () => ({ date: '2026-08-03', steps: 3001 }))
    searchRecords.mockResolvedValueOnce({ items: page1, total: 60 }).mockRejectedValueOnce(down())
    getPets.mockResolvedValueOnce(TWO)
    const w = await openDiary()
    expect(status(w)).toBe('앱 걸음 3일 맞춤')
    expect(reload(w)).toBeUndefined()
  })

  it('둘 다 실패했을 때만 "불러오지 못했어요"와 "다시 불러오기"를 보이고, 누르면 둘 다 다시 묻는다', async () => {
    const slow = later()
    searchRecords.mockRejectedValueOnce(down())
    getPets.mockImplementationOnce(() => slow.promise)
    const w = await openDiary()
    expect(status(w)).toBe('앱 걸음 맞추는 중…') // 아직 내 펫 쪽이 남았다
    slow.done({ status: 'unavailable', companion_id: null, pets: [], days: {}, steps: {} })
    await flushPromises()
    expect(status(w)).toBe('앱 걸음을 불러오지 못했어요')
    searchRecords.mockRejectedValueOnce(down())
    getPets.mockResolvedValueOnce(TWO)
    await reload(w).trigger('click')
    await flushPromises()
    expect([searchRecords.mock.calls.length, getPets.mock.calls.length]).toEqual([2, 2])
    expect(status(w)).toBe('앱 걸음 2일 맞춤')
    expect(reload(w)).toBeUndefined()
  })
})

describe('앱 걸음 · 펫 응답 순서', () => {
  it('서버가 404(걸음 기록 없음)를 주면 오류가 아니라 "앱 기록이 없어요"', async () => {
    searchRecords.mockRejectedValueOnce(Object.assign(new Error('nf'), { status: 404, code: 'not_found' }))
    const w = await openDiary()
    expect(w.text()).toContain('앱 기록이 없어요')
    expect(w.text()).not.toContain('앱 걸음을 불러오지 못했어요')
  })

  it('이전 파일의 늦은 걸음 · 펫 응답은 새 파일 위에 덮이지 않는다', async () => {
    let lateSteps
    let latePets
    searchRecords.mockImplementationOnce(() => new Promise((r) => (lateSteps = r)))
    getPets.mockImplementationOnce(() => new Promise((r) => (latePets = r)))
    const w = await openDiary()
    expect(w.text()).toContain('앱 걸음 맞추는 중')
    // 다른 파일 열기 → 새 파일(이번 응답은 바로 온다)
    await w.find('.head__right .btn').trigger('click')
    await w.find('.agree input').setValue(true)
    const input = w.find('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [new File([FILE_TEXT], 'Timeline.json', { type: 'application/json' })], configurable: true })
    await input.trigger('change')
    await new Promise((r) => setTimeout(r, 1000))
    await flushPromises()
    expect(w.text()).toContain('앱 걸음 1일 맞춤')
    // 이제야 도착한 이전 파일의 응답(지어낸 값)
    lateSteps({ items: [{ date: '2026-08-01', steps: 1 }, { date: '2026-08-02', steps: 2 }, { date: '2026-08-03', steps: 3 }], total: 3 })
    latePets({ status: 'error' })
    await flushPromises()
    expect(w.text()).toContain('앱 걸음 1일 맞춤')
    expect(w.text()).not.toContain('앱 펫 정보를 불러오지 못했어요')
  })
})

describe('AI 도우미(선택 동의)', () => {
  // 지어낸 시험 파일: 집 근처 이틀 + 도시 표에 없는 먼 곳(호주 한가운데) 하루
  function farDayJson(date, lat, lon, km) {
    return [
      { startTime: iso(date, 8), endTime: iso(date, 12), visit: { topCandidate: { placeId: 'far', placeLocation: geo(lat, lon) } } },
      { startTime: iso(date, 13), endTime: iso(date, 14), activity: { start: geo(lat, lon), end: geo(lat, lon), distanceMeters: km * 1000, topCandidate: { type: 'WALKING' } } },
      {
        startTime: iso(date, 13),
        endTime: iso(date, 14),
        timelinePath: [0, 1, 2, 3].map((i) => ({ point: `${lat + i * 0.002}°, ${lon + (i % 2) * 0.002}°`, time: iso(date, 13, i * 15) })),
      },
    ]
  }
  const AI_FILE = JSON.stringify({ semanticSegments: [...dayJson('2026-08-01', 4.2), ...dayJson('2026-08-02', 6.5), ...farDayJson('2026-08-10', -25.34, 131.03, 8.2)] })
  const DATE_LIKE = /20\d\d-\d\d-\d\d|\d+월\s*\d+일/

  async function openWithAi(text = AI_FILE) {
    const w = mount(WalkDiaryView, { attachTo: document.body })
    await w.find('.agree--opt input').setValue(true)
    await w.findAll('.agree input')[0].setValue(true)
    const input = w.find('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [new File([text], 'Timeline.json', { type: 'application/json' })] })
    await input.trigger('change')
    await new Promise((r) => setTimeout(r, 1000))
    await flushPromises()
    return w
  }
  const toAsk = (w) => w.findAll('.ribbon').find((b) => b.text() === '묻기').trigger('click')

  afterEach(() => {
    diaryPlaceNames.mockClear()
    diaryPetPose.mockClear()
    diaryAsk.mockClear()
    diaryWrite.mockClear()
  })

  it('켜면 먼 곳의 10km 칸만 보내고, 받은 이름과 펫 자리를 쓴다', async () => {
    const w = await openWithAi()
    expect(diaryPlaceNames).toHaveBeenCalledTimes(1)
    expect(diaryPlaceNames.mock.calls[0][0]).toEqual([{ lat: -25.3, lon: 131 }])
    expect(w.text()).toContain('울루루')
    expect(diaryPetPose).toHaveBeenCalledTimes(1)
    const scenes = diaryPetPose.mock.calls[0][0]
    expect(scenes[0].key).toBe('s0')
    expect(JSON.stringify(scenes)).not.toMatch(DATE_LIKE)
    expect(JSON.stringify(scenes)).not.toMatch(/36\.36|127\.35|-25\.34/)
    expect(w.text()).toContain('여기 좋다!')
    expect(w.text()).toContain('AI 도우미가 장소·장면을 골랐어요')
  })

  it('묻기: 기다리는 동안은 "생각하는 중"만 보이고, 날짜 없이 보낸 뒤 AI 답과 이어서 물을 질문을 보인다', async () => {
    const w = await openWithAi()
    await toAsk(w)
    await flushPromises()
    expect(w.text()).toContain('동의한 도시 이름과 걸은 거리도 함께 보내요')
    let done
    diaryAsk.mockImplementationOnce((body) => new Promise((r) => (done = () => r(diaryAsk.getMockImplementation()(body)))))
    await w.findAll('.sug').find((b) => b.text() === '제일 많이 걸은 날은?').trigger('click')
    await flushPromises()
    expect(w.findAll('.msg--pet').map((m) => m.text())).toEqual(['생각하는 중'])
    expect(w.find('.nexts').exists()).toBe(false)
    expect(w.find('form.ask button').element.disabled).toBe(true)
    const body = diaryAsk.mock.calls[0][0]
    expect(body).toMatchObject({ scope: 'place', consent: true, speaker: '하루' }) // 답하는 펫 = 화면의 일기 주인공(앱 짝꿍 하루)
    expect(JSON.stringify(body)).not.toMatch(DATE_LIKE)
    expect(JSON.stringify(body)).not.toMatch(/-25\.\d|131\.\d|36\.36|127\.35/)
    expect(body.notes.find((n) => n.id === 'places').text).toBe('여행 간 곳: 울루루 1일.')
    done()
    await flushPromises()
    const pet = w.find('.msg--pet')
    expect(pet.text()).toContain('8월 10일이 최고였어!')
    expect(pet.text()).toContain('AI가 내 기록을 보고 답했어요')
    expect(w.findAll('.next').map((b) => b.text())).toEqual(['다음은?', '제일 적게 걸은 날은?'])
  })

  it('AI가 실패해도 규칙 이름 · 기본 그림 · 규칙 답으로 보인다', async () => {
    diaryPlaceNames.mockRejectedValueOnce(new Error('down'))
    diaryAsk.mockRejectedValueOnce(new Error('down'))
    const w = await openWithAi()
    expect(w.text()).toContain('AI 도우미에 연결하지 못해')
    expect(w.text()).not.toContain('울루루')
    expect(w.findAll('.scene').length).toBeGreaterThan(0)
    await toAsk(w)
    await w.findAll('.sug').find((b) => b.text() === '제일 많이 걸은 날은?').trigger('click')
    await flushPromises()
    expect(w.find('.msg--pet').text()).toContain('8월 10일')
    expect(w.find('.msg--pet').text()).toContain('연결하지 못해')
    // 서버가 규칙으로 답하라고 했을 때(한도 · 숫자가 틀린 답)도 규칙 답과 까닭을 보인다
    diaryAsk.mockResolvedValueOnce({ source: 'rule', answer: null, note: 'AI 응답을 받지 못해 기본 규칙으로 보여 드려요.' })
    await w.find('.ask__in').setValue('8월 2일엔 얼마나 걸었어?')
    await w.find('form.ask').trigger('submit')
    await flushPromises()
    expect(w.findAll('.msg--pet').at(-1).text()).toContain('9,100걸음')
    expect(w.findAll('.msg--pet').at(-1).text()).toContain('기본 규칙으로 보여 드려요')
  })

  it('장소를 보내는 데 체크하지 않았으면(기본) 장소 질문은 규칙이 답하고, 다른 질문은 앱 기록만 AI로 보낸다', async () => {
    const w = await openDiary(AI_FILE)
    await toAsk(w)
    await flushPromises()
    expect(w.text()).toContain('다녀온 곳과 걸은 거리는 보내지 않고')
    const say = async (q) => {
      await w.find('.ask__in').setValue(q)
      await w.find('form.ask').trigger('submit')
      await flushPromises()
      return w.findAll('.msg--pet').at(-1).text()
    }
    for (const q of ['여행 간 날 알려 줘', '제일 멀리 간 곳은?', '몇 km 걸었어?', '부산 언제 갔어?']) expect(await say(q), q).not.toContain('AI가 내 기록을')
    expect(diaryAsk).not.toHaveBeenCalled()
    expect(await say('걸음 수가 제일 많은 날은?')).toContain('AI가 내 기록을 보고 답했어요')
    const body = diaryAsk.mock.calls[0][0]
    expect(body.scope).toBe('app')
    expect(body.consent).toBeUndefined()
    expect(JSON.stringify(body)).not.toMatch(/km|여행|부산|울루루|호주|오사카/) // 앞에서 나눈 장소 이야기도 붙이지 않는다
    expect(diaryPlaceNames).not.toHaveBeenCalled()
    expect(diaryPetPose).not.toHaveBeenCalled()
    // 파일의 기록이 든 글(한 해 정리 · 다녀온 날)은 보내지 않는다
    expect(JSON.stringify(diaryWrite.mock.calls)).not.toMatch(/km|여행|울루루|"kind":"review"/)
  })

  it('장소를 보내지 않아도 "총 몇 걸음이야?" · "8월은?" · "이번 달"은 앱 기록만으로 만든 초안을 AI로 보내고, 장소에 이어 묻는 말은 규칙이 답한다', async () => {
    const w = await openDiary(AI_FILE)
    await toAsk(w)
    await flushPromises()
    const say = async (q) => {
      await w.find('.ask__in').setValue(q)
      await w.find('form.ask').trigger('submit')
      await flushPromises()
      return w.findAll('.msg--pet').at(-1).text()
    }
    for (const q of ['총 몇 걸음이야?', '8월은?', '8월 2일엔 뭐 했어?']) {
      diaryAsk.mockClear()
      expect(await say(q), q).toContain('AI가 내 기록을 보고 답했어요')
      const [body] = diaryAsk.mock.calls[0]
      expect(body.scope).toBe('app')
      expect(body.draft, q).toMatch(/걸음/)
      expect(JSON.stringify(body), q).not.toMatch(/km|여행|비행기|들렀|타임라인|지도|울루루|호주|대전|consent/)
    }
    diaryAsk.mockClear()
    expect(await say('여행 간 날 알려 줘')).not.toContain('AI가 내 기록을')
    expect(await say('그날 누구랑 걸었어?')).not.toContain('AI가 내 기록을')
    expect(diaryAsk).not.toHaveBeenCalled()
    // 앞에서 나눈 장소 이야기는 다음 질문에 붙여 보내지 않는다
    expect(await say('총 몇 걸음이야?')).toContain('AI가 내 기록을 보고 답했어요')
    expect(JSON.stringify(diaryAsk.mock.calls[0][0].history)).not.toMatch(/km|여행|울루루|들렀/)
  })

  it('AI가 실패하면 "몇 걸음"에는 km보다 걸음을 먼저 말한다', async () => {
    diaryAsk.mockRejectedValueOnce(new Error('down'))
    const w = await openDiary(AI_FILE)
    await toAsk(w)
    await flushPromises()
    await w.find('.ask__in').setValue('8월엔 몇 걸음 걸었어?')
    await w.find('form.ask').trigger('submit')
    await flushPromises()
    expect(w.find('.msg--pet').text()).toMatch(/8월엔 \d+일 동안 [\d,]+걸음 걸었어! 지도에 남은 길은 18\.9km야/)
  })

  it('예전에 AI를 꺼 둔 브라우저에서도 AI가 답하고, 끄는 버튼은 없다', async () => {
    window.localStorage.setItem('diary-ai-off', '1')
    const w = await openDiary(AI_FILE)
    await toAsk(w)
    await flushPromises()
    expect(w.find('[role="switch"]').exists()).toBe(false)
    expect(w.text()).toContain('질문과 걸음 기록 요약을 AI로 보내요. 닉네임과 정확한 날짜는 보내지 않아요.')
    await w.findAll('.sug').find((b) => b.text() === '제일 많이 걸은 날은?').trigger('click')
    await flushPromises()
    expect(diaryAsk).toHaveBeenCalledTimes(1)
  })
})

describe('다른 계정 대비(빈 상태)', () => {
  // 하루짜리, 길 없음(머문 곳 하나), 여행 없음, 펫 0마리
  const ONE = JSON.stringify({
    semanticSegments: [{ startTime: iso('2026-08-01', 9), endTime: iso('2026-08-01', 18), visit: { topCandidate: { placeId: 'p', placeLocation: geo(36.9, 128.3) } } }],
  })

  it('하루짜리 · 길 없는 파일도 쪽마다 빈 상태 문구가 나온다', async () => {
    getPets.mockResolvedValueOnce({ status: 'ok', companion_id: null, pets: [], days: {} })
    searchRecords.mockResolvedValueOnce({ items: [{ date: '2026-08-01', steps: 900 }], total: 1 })
    const w = await openDiary(ONE)
    expect(w.text()).toContain('아직 앱에서 데려온 펫이 없어요')
    expect(w.text()).toContain('한 달 치 기록이라')
    expect(w.find('.farcard--letter img').attributes('src')).toBe(MOCHI_PORTRAIT) // 편지
    await w.findAll('.tier').find((b) => b.text() === '일상').trigger('click')
    await w.find('[aria-label="다음 장"]').trigger('click') // 둘째 펼침: 구글 지도 기록
    expect(w.text()).toContain('집에서 멀리 간 날은 없었어요')
    expect(w.find('.nostamp img').attributes('src')).toBe(MOCHI_PORTRAIT)
    await w.findAll('.tier').find((b) => b.text() === '달력').trigger('click')
    expect(w.findAll('.mcal__d').length).toBeGreaterThan(0)
    await w.findAll('.ribbon').find((b) => b.text() === '하루하루').trigger('click')
    expect(w.text()).toContain('달력에서 열어 볼 수 있어요')
    await w.findAll('.ribbon').find((b) => b.text() === '돌아보기').trigger('click')
    await w.findAll('.tier').find((b) => b.text() === '달력').trigger('click')
    await w.findAll('.mcal__d')[0].trigger('click')
    expect(w.text()).toContain('길을 그릴 만큼')
    expect(w.find('.walk__none img').attributes('src')).toBe(MOCHI_PORTRAIT)
    expect(w.find('.stamp img').attributes('src')).toBe(MOCHI_PORTRAIT)
    expect(w.text()).toContain('오늘의 일기')
    expect(w.find('.dlg__name').text()).toBe('모찌')
    await w.findAll('.ribbon').find((b) => b.text() === '묻기').trigger('click')
    expect(w.text()).toContain('물어보면 답의 근거가 된 날이 여기에 쪽지로 쌓여요')
  })
})

describe('집 안내', () => {
  it('해외에서만 찍힌 파일은 집으로 고른 곳이 한국이 아니라서 여행 판정이 정확하지 않다고 알린다', async () => {
    const abroad = await openDiary(FILE_TEXT.replaceAll('36.9', '34.69').replaceAll('128.3', '135.5')) // 오사카 중심(공개 값)
    expect(abroad.text()).toContain('집을 찾지 못해')
    abroad.unmount()
    const korea = await openDiary()
    expect(korea.text()).not.toContain('집을 찾지 못해')
  })
})

describe('DiaryBook', () => {
  it('←/→ 키로 넘기고, 입력칸에서는 넘기지 않는다', async () => {
    const w = mount(DiaryBook, { props: { canPrev: true, canNext: true }, attachTo: document.body })
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    expect(w.emitted('next')).toHaveLength(1)
    expect(w.emitted('prev')).toHaveLength(1)
    const input = document.createElement('input')
    document.body.appendChild(input)
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(w.emitted('next')).toHaveLength(1)
    w.unmount()
  })

  it('넘길 곳이 없으면 버튼을 막는다', () => {
    const w = mount(DiaryBook, { props: { canPrev: false, canNext: true } })
    expect(w.find('[aria-label="앞 장"]').attributes('disabled')).toBeDefined()
    expect(w.find('[aria-label="다음 장"]').attributes('disabled')).toBeUndefined()
  })
})
