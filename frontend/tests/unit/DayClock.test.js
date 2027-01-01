// 하루 흐름: 이름 규칙 · 번호 · 막대 비율 · 띠의 km 합 · 높이, 그리고 1곳 · 20곳 넘는 날 · 이동만 있는 날 · 자정 넘김(시각과 도시는 모두 지어낸 값)
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import DayClock from '../../src/components/diary/DayClock.vue'
import DayPages from '../../src/components/diary/DayPages.vue'
import { HEAD_H } from '../../src/components/diary/dayFlow.js'
import { MODE_COLOR, buildDiary } from '../../src/lib/diary.js'
import { MOCHI_PORTRAIT } from '../../src/lib/mochi.js'
import { parseTimeline } from '../../src/lib/timeline.js'

const DATE = '2030-01-05'
const MIN = 60000
const day0 = Date.parse(`${DATE}T00:00:00+09:00`)
const at = (hm) => day0 + (Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3))) * MIN
const visit = (from, minutes, more = {}) => ({ kind: 'visit', start: at(from), end: at(from) + minutes * MIN, icon: 'pin', label: null, city: null, ...more })
const move = (from, minutes, meters = 1200, mode = 'walking') => ({ kind: 'move', start: at(from), end: at(from) + minutes * MIN, mode, meters })
const PET = { id: 'haru', name: '하루', portrait: MOCHI_PORTRAIT }
const show = (events, more = {}) => mount(DayClock, { props: { date: DATE, events, pet: PET, ...more } })
const px = (el, key) => parseFloat(el.element.style[key])
const heightOf = (w) => HEAD_H + px(w.get('.clock__map'), 'height')
const names = (w) => w.findAll('.clock__stop').map((s) => (s.find('.clock__name').exists() ? s.find('.clock__name').text() : null))
const heard = (w) => w.findAll('.clock__list > li').map((li) => (li.find('.sr-only').exists() ? li.find('.sr-only').text() : li.text().replace(/\s+/g, ' ')))
const parts = (w) => w.findAll('.clock__part').map((p) => [p.find('b').text(), p.find('.clock__sum').exists() ? p.find('.clock__sum').text() : ''])

// 10곳을 들른 여행 날
const TEN = [
  visit('11:10', 140), move('13:30', 30, 2100),
  visit('14:05', 12), move('14:18', 20, 1500),
  visit('14:40', 25, { label: '중앙시장', icon: 'shop' }), move('15:08', 15, 1100),
  visit('15:30', 60), move('16:35', 30, 2200),
  visit('17:10', 9), move('17:22', 25, 1900),
  visit('17:50', 30),
  visit('18:26', 35), move('19:04', 28, 2000),
  visit('19:35', 11), move('19:46', 33, 2500),
  visit('20:20', 45, { label: '바닷가 산책로 입구' }), move('21:08', 18, 1300),
  visit('21:30', 20, { label: '집', icon: 'home' }),
]

describe('하루 흐름: 모양과 글', () => {
  it('맨 윗줄에 도시와 들른 곳 수 · 시각을 쓰고, 도시를 모르면 "이날 걸은 길"', () => {
    const w = show(TEN, { city: '강릉' })
    expect(w.find('.clock__head b').text()).toBe('강릉에서 보낸 하루')
    expect(w.find('.clock__head span').text()).toBe('10곳 · 11:10~21:50')
    expect(show(TEN).find('.clock__head b').text()).toBe('이날 걸은 길')
  })

  it('시간대마다 띠를 하나씩, 기록이 없는 시간대는 그리지 않는다. 시각 눈금은 없다', () => {
    const w = show(TEN)
    expect(parts(w).map((p) => p[0])).toEqual(['낮', '저녁', '밤'])
    expect(w.findAll('.clock__band')).toHaveLength(3)
    expect(w.text()).not.toMatch(/\d시(?!간)/)
  })

  it('띠의 km는 걸은 거리만 도착한 곳의 시간대에 더하고, 모두 더하면 하루 걷기와 같다', () => {
    expect(parts(show(TEN))).toEqual([['낮', '4곳 · 4.7km'], ['저녁', '5곳 · 8.6km'], ['밤', '1곳 · 1.3km']])
    // 첫 곳에 오기 전 · 마지막 곳 뒤 · 차 · 거리를 모르는 이동
    const w = show([move('09:00', 20, 900), visit('10:00', 30), move('10:40', 60, 30000, 'vehicle'), visit('12:00', 30), move('12:30', 10, null), visit('18:00', 30), move('21:30', 40, 2600)])
    expect(parts(w)).toEqual([['아침', '1곳 · 0.9km'], ['낮', '1곳'], ['저녁', '1곳 · 2.6km']])
  })

  it('이름은 아는 곳에만 쓰고, 모르는 곳은 제일 오래 머문 곳 하나에만 그렇게 적는다', () => {
    const w = show(TEN, { city: '강릉' })
    expect(names(w)).toEqual(['제일 오래 머문 곳', null, '중앙시장', null, null, null, null, null, '바닷가 산책로 입구', '집'])
    expect(w.text()).not.toMatch(/잠깐|한참|(?<!오래 )머문 곳|출발|도착/)
    // 제일 오래 머문 곳의 이름을 알면 그 이름만. 다른 곳을 "제일 오래"라고 하지 않는다
    expect(names(show([visit('09:00', 300, { label: '집', icon: 'home' }), visit('15:00', 40), visit('16:00', 20)]))).toEqual(['집', null, null])
    // 똑같이 머물렀으면 먼저 간 곳 하나만
    expect(names(show([visit('09:00', 40), visit('15:00', 40)]))).toEqual(['제일 오래 머문 곳', null])
  })

  it('하루에 도시가 바뀌면 바뀐 첫 곳에만 새 도시 이름을 쓴다', () => {
    const G = { city: '강릉' }
    const S = { city: '속초' }
    const list = [visit('08:00', 20, { ...S, icon: 'home', label: '집' }), visit('09:00', 90, G), visit('11:00', 20, G), visit('13:00', 30, S), visit('14:00', 20, S), visit('15:00', 20, { ...G, label: '중앙시장', icon: 'shop' }), visit('16:00', 10)]
    expect(names(show(list, { city: '강릉' }))).toEqual(['집', '강릉 · 제일 오래 머문 곳', null, '속초', null, '강릉 · 중앙시장', null])
    expect(names(show(list.slice(1), { city: '강릉' }))[0]).toBe('제일 오래 머문 곳') // 맨 윗줄과 같은 도시는 다시 쓰지 않는다
    expect(names(show(list))).toEqual(['집', '제일 오래 머문 곳', null, null, null, '중앙시장', null]) // 여행이 아니면 도시 이름이 없다
  })

  it('막대는 제일 오래 머문 곳을 100%로 한 비율이고 가장 짧아도 5%, 제일 오래 머문 곳만 진하다', () => {
    const w = show(TEN)
    const bars = w.findAll('.clock__bar').map((b) => px(b, 'width'))
    expect(bars[0]).toBe(100)
    expect(bars[3]).toBeCloseTo((60 / 140) * 100, 3)
    expect(bars[1]).toBeCloseTo((12 / 140) * 100, 3)
    expect(w.findAll('.clock__stop--best')).toHaveLength(1)
    expect(show([visit('00:00', 1200), visit('21:00', 5)]).findAll('.clock__bar').map((b) => px(b, 'width'))).toEqual([100, 5])
    expect(w.findAll('.clock__d').map((d) => d.text())).toEqual(['2시간 20분', '12분', '25분', '1시간', '9분', '30분', '35분', '11분', '45분', '20분'])
  })

  it('종류를 아는 곳은 번호 대신 아이콘, 나머지는 들른 차례 번호', () => {
    const w = show(TEN)
    const stones = w.findAll('.clock__stone')
    expect(stones.map((s) => s.text())).toEqual(['1', '2', '', '4', '5', '6', '7', '8', '9', ''])
    expect(stones[2].find('.vicon').exists()).toBe(true)
    expect(show([visit('09:00', 20, { n: 3 }), visit('10:00', 20, { n: 5 })]).findAll('.clock__stone').map((s) => s.text())).toEqual(['3', '5'])
  })

  it('제일 길게 걸은 길 한 줄만 쓰고 그 구간만 노란색, 걷기가 아닌 구간은 이동 수단 색이다', () => {
    const w = show([visit('09:00', 20), move('09:20', 30, 9000, 'vehicle'), visit('10:00', 20), move('10:20', 40, 2500), visit('11:00', 20), move('11:20', 30, 2400), visit('12:00', 20), visit('13:00', 20)])
    expect(w.findAll('.clock__far').map((f) => f.text())).toEqual(['제일 길게 걸은 길 2.5km'])
    const roads = w.findAll('.clock__road path').map((p) => p.attributes('stroke'))
    expect(roads).toEqual([MODE_COLOR.vehicle, '#e0a52a', '#c3a78f', '#c3a78f'])
    // 눈에 보이는 거리는 띠의 합과 이 한 줄뿐(차로 간 거리는 읽어 주는 글과 title에만)
    expect(w.findAll('.clock__sum').map((e) => e.text())).toEqual(['2곳', '3곳 · 4.9km'])
  })

  it('시간 차례대로 읽어 주고, 점선 · 막대 · 돌은 읽지 않는다. 구간의 거리와 시간은 읽어 주는 글과 title에 있다', () => {
    const w = show([visit('14:05', 12), move('14:20', 30, 2100), visit('14:55', 60, { label: '중앙시장', icon: 'shop' }), move('16:00', 5, 300), move('16:06', 40, 12000, 'transit'), visit('17:10', 20)])
    expect(heard(w)).toEqual(['낮2곳 · 2.1km', '1번, 14:05, 12분', '제일 길게 걸은 길, 걷기 2.1km, 30분', '2번, 14:55, 중앙시장, 1시간', '걷기 0.3km, 5분 · 버스·기차 12.0km, 40분', '저녁1곳 · 0.3km', '3번, 17:10, 20분'])
    expect(w.findAll('.clock__hit').map((h) => h.attributes('title'))).toEqual(['걷기 2.1km, 30분', '걷기 0.3km, 5분 · 버스·기차 12.0km, 40분'])
    for (const sel of ['.clock__road', '.clock__band', '.clock__row', '.clock__stone', '.clock__pet', '.clock__far']) expect(w.find(sel).attributes('aria-hidden'), sel).toBe('true')
  })

  it('그날의 펫은 마지막 돌 옆 빈 쪽에 36px로 서고, 왼쪽 길 칸(84px)을 벗어나지 않는다', () => {
    for (const n of [1, 2, 9, 10]) {
      const w = show(Array.from({ length: n }, (_, i) => visit(`${String(6 + i).padStart(2, '0')}:00`, 20)))
      const pet = w.get('.clock__pet')
      const stone = px(w.findAll('.clock__stone').at(-1), 'left')
      const left = px(pet, 'left')
      expect(pet.attributes('width')).toBe('36')
      expect(left).toBeGreaterThanOrEqual(0)
      expect(left + 36).toBeLessThanOrEqual(84)
      expect(left + 36 <= stone || left >= stone + 24).toBe(true)
      const before = w.findAll('.clock__stop').at(-2) // 앞 돌은 펫과 같은 쪽 위에 있다. 겹치지 않는다
      if (before) expect(px(pet, 'top')).toBeGreaterThan(px(before, 'top') + 24)
    }
  })
})

describe('하루 흐름: 길이', () => {
  it('10곳인 날은 약 500px(전에는 528px)', () => {
    const h = heightOf(show(TEN))
    expect(h).toBe(498)
    expect(Math.abs(h - 528) / 528).toBeLessThan(0.1)
  })

  it('한 곳 36px, 시간대 이름 28px, 긴 길 16px, 띠 사이 4px. 머문 시간이나 비는 시간이 길어도 같다', () => {
    const base = heightOf(show([visit('11:00', 20), visit('12:00', 20)]))
    expect(base).toBe(HEAD_H + 28 + 36 * 2 + 2)
    expect(heightOf(show([visit('11:00', 20), visit('12:00', 20), visit('13:00', 200)]))).toBe(base + 36)
    expect(heightOf(show([visit('11:00', 20), visit('18:00', 20)]))).toBe(base + 28 + 4)
    expect(heightOf(show([visit('11:00', 20), move('11:20', 30), visit('12:00', 20)]))).toBe(base + 16)
    expect(heightOf(show([visit('11:00', 20), move('11:20', 30, 9000, 'vehicle'), visit('12:00', 20)]))).toBe(base)
  })

  it('돌 · 글 · 띠가 서로 겹치지 않고 시간 차례로 내려간다', () => {
    const w = show(TEN)
    const y = w.findAll('.clock__stop').map((s) => px(s, 'top'))
    for (let i = 1; i < y.length; i += 1) expect(y[i] - y[i - 1]).toBeGreaterThanOrEqual(36)
    const bands = w.findAll('.clock__band').map((b) => [px(b, 'top'), px(b, 'top') + px(b, 'height')])
    for (let i = 1; i < bands.length; i += 1) expect(bands[i][0]).toBe(bands[i - 1][1] + 4)
    expect(bands.at(-1)[1]).toBe(px(w.get('.clock__map'), 'height'))
    const far = w.findAll('.clock__leg').find((l) => l.find('.clock__far').exists())
    const line = px(far, 'top') + px(far.get('.clock__far'), 'top')
    expect(line).toBeGreaterThanOrEqual(y[7] + 24) // 8번 돌 아래, 9번 글 위
    expect(line + 14).toBeLessThanOrEqual(y[8])
  })
})

describe('하루 흐름: 드문 날', () => {
  it('한 곳뿐인 날', () => {
    const w = show([visit('09:00', 120)])
    expect(w.find('.clock__head span').text()).toBe('1곳 · 09:00~11:00')
    expect(w.findAll('.clock__road path')).toHaveLength(0)
    expect(heightOf(w)).toBe(HEAD_H + 28 + 36 + 2)
  })

  it('한 곳의 앞뒤로만 걸은 날: 제일 길게 걸은 길이 끝에 있어도 그 자리에 적는다', () => {
    const w = show([move('08:00', 20, 900), visit('09:00', 30), move('09:30', 60, 3100)])
    expect(heard(w)).toEqual(['아침1곳 · 4.0km', '걷기 0.9km, 20분', '1번, 09:00, 제일 오래 머문 곳, 30분', '제일 길게 걸은 길, 걷기 3.1km, 1시간'])
    expect(w.find('.clock__head span').text()).toBe('1곳 · 08:00~10:30')
    const first = show([move('08:00', 20, 3100), visit('09:00', 30), move('09:30', 60, 900)])
    expect(first.find('.clock__far').text()).toBe('제일 길게 걸은 길 3.1km')
    expect(px(first.get('.clock__stop'), 'top')).toBe(28 + 16 + 4)
  })

  it('20곳이 넘는 날도 번호와 높이가 맞다', () => {
    const w = show(Array.from({ length: 24 }, (_, i) => visit(`${String(i).padStart(2, '0')}:10`, 20)))
    expect(w.findAll('.clock__stone').map((s) => s.text())).toEqual(Array.from({ length: 24 }, (_, i) => String(i + 1)))
    expect(parts(w).map((p) => p[0])).toEqual(['새벽', '아침', '낮', '저녁', '밤'])
    expect(heightOf(w)).toBe(HEAD_H + 28 * 5 + 4 * 4 + 36 * 24 + 2)
  })

  it('이동만 있는 날은 띠와 걸은 거리만', () => {
    const w = show([move('10:30', 20, 1500), move('13:00', 30, 2000), move('19:00', 30, 20000, 'vehicle')])
    expect(parts(w)).toEqual([['아침', '1.5km'], ['낮', '2.0km'], ['저녁', '']])
    expect(w.find('.clock__head').text()).toBe('이날 걸은 길10:30~19:30')
    for (const sel of ['.clock__stop', '.clock__road path', '.clock__pet', '.clock__far']) expect(w.find(sel).exists(), sel).toBe(false)
    expect(heightOf(w)).toBe(HEAD_H + 28 * 3 + 4 * 2 + 2)
  })

  it('자정을 넘긴 곳은 그날 시간만 센다', () => {
    const w = show([visit('09:00', 60), visit('23:53', 844)])
    expect(w.findAll('.clock__d').map((d) => d.text())).toEqual(['1시간', '7분'])
    expect(w.find('.clock__head span').text()).toBe('2곳 · 09:00~24:00')
    expect(names(w)).toEqual(['제일 오래 머문 곳', null])
    expect(parts(w).at(-1)).toEqual(['밤', '1곳'])
    expect(show([move('23:30', 90, 1800)]).find('.clock__part b').text()).toBe('밤')
  })

  it('기록이 없으면 안내 글만 보여 준다', () => {
    for (const list of [[], [{ kind: 'move', mode: 'still', start: at('09:00'), end: at('10:00'), meters: null }]]) {
      const w = show(list)
      expect(w.find('.clock__map').exists()).toBe(false)
      expect(w.text()).toBe('이날은 머문 곳과 이동 기록이 없어요.')
    }
  })
})

describe('하루 장에서', () => {
  const iso = (hm) => `${DATE}T${hm}:00.000+09:00`
  const geo = (lat, lon) => ({ latLng: `${lat}°, ${lon}°` })
  const stay = (a, b, lat, lon) => ({ startTime: iso(a), endTime: iso(b), visit: { topCandidate: { placeId: `${lat}`, placeLocation: geo(lat, lon) } } })
  const walk = (a, b, meters) => ({ startTime: iso(a), endTime: iso(b), activity: { start: geo(36.9, 128.3), end: geo(36.91, 128.3), ...(meters ? { distanceMeters: meters } : {}), topCandidate: { type: 'WALKING' } } })
  const path = (list) => ({ startTime: iso('09:00'), endTime: iso('12:00'), timelinePath: list.map(([hm, lat, lon]) => ({ point: `${lat}°, ${lon}°`, time: iso(hm) })) })

  it('돌의 번호가 「걸은 길」 카드의 핀과 같고, 띠의 km를 더하면 쪽에 적힌 걸은 거리와 맞는다', () => {
    // 2번째로 간 곳은 길 그림 밖이라 핀이 없다
    const { days } = parseTimeline({
      semanticSegments: [
        stay('09:00', '09:30', 36.9, 128.3), walk('09:30', '10:00', 1840), stay('10:00', '10:20', 37.3, 128.7), walk('10:20', '10:50', 2230),
        stay('11:00', '11:30', 36.905, 128.302), walk('11:30', '11:50'), stay('12:00', '12:40', 36.91, 128.3),
        path([['09:00', 36.9, 128.3], ['10:30', 36.905, 128.302], ['11:35', 36.907, 128.304], ['11:50', 36.91, 128.3]]),
      ],
    })
    const [day] = buildDiary(days, new Map(), { home: null })
    const w = mount(DayPages, { props: { day } })
    expect(w.findAll('.walk__num').map((n) => n.text())).toEqual(['1', '3', '4'])
    expect(w.findAll('.clock__stone').map((n) => n.text())).toEqual(['1', '2', '3', '4'])
    const sum = w.findAll('.clock__sum').reduce((n, s) => n + Number(/([\d.]+)km/.exec(s.text())?.[1] ?? 0), 0)
    expect(day.walkKm).toBeGreaterThan(4)
    expect(Math.abs(sum - day.walkKm)).toBeLessThanOrEqual(0.1)
    expect(w.find('.clock__pet').attributes('src')).toBe(day.pet.portrait)
  })
})
