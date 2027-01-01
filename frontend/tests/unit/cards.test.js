import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setTokenProvider } from '../../src/api/client.js'
import BatchTimeline from '../../src/components/BatchTimeline.vue'
import CalendarStrip from '../../src/components/CalendarStrip.vue'
import FactCard from '../../src/components/FactCard.vue'
import HeroScene from '../../src/components/HeroScene.vue'
import RecordRow from '../../src/components/RecordRow.vue'

const reply = (body) => new Response(JSON.stringify(body), { status: 200 })

describe('HeroScene', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    setTokenProvider(async () => null)
  })
  const latest = { source: 'rule', summary: { headline: '저녁형', lines: ['또래보다 12% 더 걸었어요.'], basis: [] } }
  const props = { me: { avg_steps: 8380, streak_days: 0 }, latest, aiAvailable: true, remaining: 3, buddyState: 'ready', buddies: { status: 'empty', buddies: [] } }

  it('AI로 다시 쓰면 문장·배지·남은 횟수를 바꾼다', async () => {
    const w = mount(HeroScene, { props })
    expect(w.find('[data-test="hero-streak"]').exists()).toBe(false) // 이어진 날이 없으면 숫자를 두지 않는다
    expect(w.find('[data-test="summary-badge"]').exists()).toBe(false)
    setTokenProvider(async () => 'tok')
    const fetchMock = vi.fn(async () => reply({ source: 'ai', summary: { headline: '새 요약', lines: ['주말엔 덜 걸어요.'], basis: [] }, note: null, remaining: 2 }))
    vi.stubGlobal('fetch', fetchMock)
    await w.find('button').trigger('click')
    expect(w.text()).toContain('쓰는 중이에요')
    await flushPromises()
    expect(w.text()).toContain('새 요약')
    expect(w.find('[data-test="summary-badge"]').text()).toBe('Claude Sonnet')
    expect(w.find('[data-test="summary-left"]').text()).toBe('오늘 2번 남았어요')
    expect(w.emitted('remaining')[0]).toEqual([2])
    await w.find('button').trigger('click')
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ force: true }) // 이미 AI 글이면 새로 써 달라고 한다
  })

  it('실패하면 원래 문장을 두고 이유만 말한다', async () => {
    const w = mount(HeroScene, { props })
    setTokenProvider(async () => 'tok')
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { code: 'unavailable', message: '잠시 뒤에 다시 해 주세요.' } }), { status: 503 })))
    await w.find('button').trigger('click')
    await flushPromises()
    expect(w.text()).toContain('저녁형')
    expect(w.text()).toContain('잠시 뒤에 다시 해 주세요.')
  })

  it('걷기 그림이 있으면 앱 프레임 수와 속도로 걷고, 최애만 크게', () => {
    const walk = { src: 'data:image/png;base64,AAAA', frames: 8, ms: 1040 }
    const buddies = { status: 'ok', buddies: ['모찌', '하루'].map((name, i) => ({ id: name, name, level: 3, steps: 900 - i, walk })) }
    const w = mount(HeroScene, { props: { ...props, buddies } })
    const [top, next] = w.findAll('.walking').map((x) => x.attributes('style'))
    expect(top).toContain('1040ms')
    expect(top).toContain('--strip: -1536px')
    expect(next).toContain('--strip: -1024px')
  })
})

describe('CalendarStrip', () => {
  it('찾은 날만 걸음 수만큼 진하게 칠하고, 누르면 그 날짜를 알린다', async () => {
    const days = [{ date: '2026-12-21', steps: 12000 }, { date: '2026-12-20', steps: 3000 }, { date: '2020-01-01', steps: 9000 }]
    const w = mount(CalendarStrip, { props: { days, today: '2026-12-22', weeks: 4 } })
    const cells = w.findAll('[data-i]')
    expect(cells).toHaveLength(28)
    const on = cells.filter((c) => c.attributes('data-shade') !== '0')
    expect(on.map((c) => c.attributes('data-shade'))).toEqual(['1', '4'])
    expect(w.find('[role="img"]').attributes('aria-label')).toContain('2일')
    await on[1].trigger('click')
    expect(w.emitted('pick')[0]).toEqual(['2026-12-21'])
    await cells[27].trigger('click') // 아직 오지 않은 날
    expect(w.emitted('pick')).toHaveLength(1)
  })
})

describe('RecordRow', () => {
  it('찾은 조건과 맞는 칸만 짚는다', () => {
    const record = { date: '2026-12-20', weekday: '일', steps: 6865, level: '가벼운 날', weekend: true, peak_day_part: '저녁', peak_hour: 19 }
    const w = mount(RecordRow, { props: { record, max: 10000, hits: ['주말', '저녁'] } })
    expect(w.findAll('.hit').map((x) => x.text())).toEqual(['일', '저녁'])
    expect(w.text()).toContain('오후 7시')
    expect(w.find('.row__bar span').attributes('style')).toContain('68.7%')
  })
})

describe('FactCard', () => {
  it('두 값은 견주고, 여럿은 늘어놓고, 글자로도 읽힌다', () => {
    const two = mount(FactCard, { props: { facts: { label: '주말은 평일보다', value: '-24', unit: '%', bars: [{ label: '평일', value: 10523, strong: true }, { label: '주말', value: 8014, strong: false }], bar_unit: '걸음' } } })
    expect(two.find('.pair').exists()).toBe(true)
    expect(two.attributes('aria-label')).toBe('주말은 평일보다 -24%. 평일 10,523걸음, 주말 8,014걸음')
    const one = mount(FactCard, { props: { facts: { label: '연속으로 걸은 날', value: 70, unit: '일', bars: [], bar_unit: '일' } } })
    expect(one.find('.pair').exists()).toBe(false)
    expect(one.find('.cols').exists()).toBe(false)
  })
})

describe('BatchTimeline', () => {
  const at = (s) => new Date(Date.parse('2026-12-22T03:30:02+09:00') + s * 1000).toISOString()
  it('다섯 작업을 도는 순서로 늘어놓고 걸린 시간을 적는다', () => {
    const tasks = [
      { task: 'aggregate', status: 'success', rows_out: 110, started_at: at(101), finished_at: at(144) },
      { task: 'load_hdfs', status: 'success', rows_out: 44464, started_at: at(0), finished_at: at(99) },
      { task: 'trend', status: 'failed', rows_out: 0, started_at: at(146), finished_at: at(150) },
    ]
    const w = mount(BatchTimeline, { props: { tasks } })
    expect(w.text()).toContain('12월 22일 03:30에 시작해 2분 30초 걸렸어요')
    const rows = w.findAll('.batch__row').map((r) => r.text())
    expect(rows[0]).toContain('HDFS에 저장')
    expect(rows[0]).toContain('1분 39초')
    expect(rows[2]).toContain('실패')
  })
  it('시작 시각이 없으면(옛 서버) 막대 없이 건수만', () => {
    const w = mount(BatchTimeline, { props: { tasks: [{ task: 'trend', status: 'success', rows_out: 432, finished_at: at(150) }] } })
    expect(w.find('.batch__track span').exists()).toBe(false)
    expect(w.text()).toContain('432건')
  })
})
