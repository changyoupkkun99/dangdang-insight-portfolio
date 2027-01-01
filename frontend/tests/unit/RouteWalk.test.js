import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import RouteWalk from '../../src/components/diary/RouteWalk.vue'
import { MOCHI_PORTRAIT } from '../../src/lib/mochi.js'
import { mentionsKind, mentionsLandmark } from '../../src/lib/visitIcons.js'

// 시청 근처 공개 좌표로 만든 가짜 하루(실제 사용자 위치가 아니다)
const at = (m) => Date.parse(`2026-08-02T18:${String(m).padStart(2, '0')}:00+09:00`)
const track = [0, 1, 2, 3, 4].map((i) => ({ t: at(i * 5), lat: 37.5665 + i * 0.001, lon: 126.978 + (i % 2) * 0.001 }))
const day = (pet, extra = {}) => ({
  date: '2026-08-02',
  mood: 'calm',
  track,
  visits: [
    { start: at(0), end: at(4), lat: track[0].lat, lon: track[0].lon, name: null, place: 'home' },
    { start: at(10), end: at(12), lat: track[2].lat, lon: track[2].lon, name: '시청 앞 카페', place: null },
  ],
  pet,
  place: null,
  ...extra,
})

let frames = []
beforeEach(() => {
  frames = []
  vi.stubGlobal('requestAnimationFrame', (cb) => frames.push(cb))
  vi.stubGlobal('cancelAnimationFrame', () => {})
})
afterEach(() => vi.unstubAllGlobals())
const run = (now) => {
  const list = frames
  frames = []
  for (const cb of list) cb(now)
}

describe('RouteWalk', () => {
  it('분위기 그림 표시 · 머문 곳 아이콘(집은 이름 없이) · 모찌가 걷는다', () => {
    const w = mount(RouteWalk, { props: { day: day({ id: 'mochi', name: '모찌', portrait: MOCHI_PORTRAIT, assumed: true }) } })
    expect(w.text()).toContain('분위기 그림이에요')
    expect(w.findAll('.walk__stop')).toHaveLength(2)
    expect(w.findAll('.walk__name').map((t) => t.text())).toEqual(['시청 앞 카페'])
    expect(w.findAll('.walk__pet')).toHaveLength(1)
    expect(w.find('.walk__pet').attributes('href')).toBe(MOCHI_PORTRAIT)
    expect(w.find('.walk__time').text()).toContain('노을') // 8월 18시: 해 지기 전 노을빛
  })

  it('도로에 맞추니 한 점뿐인 날은 멈추지 않고 안내를 보인다', () => {
    const still = track.map((p) => ({ ...p, lat: track[0].lat, lon: track[0].lon }))
    const city = { lat: 37.57, lon: 126.98, name: '서울', kind: 'city', km: 1 }
    const w = mount(RouteWalk, { props: { day: day({ id: 'mochi', name: '모찌', portrait: MOCHI_PORTRAIT }, { track: still, place: city }) } })
    expect(w.find('.walk__none').exists()).toBe(true)
    expect(w.find('.walk__petspot').exists()).toBe(false)
  })

  it('길이 카드 가장자리 도로에 붙어도 펫 그림은 카드 안에 있다', async () => {
    // 북쪽 끝이 카드 위 가장자리 도로로 붙는 길(지어낸 값)
    const tall = [0, 1, 2, 3, 4, 5].map((i) => ({ t: at(i * 4), lat: 37.5665 + i * 0.003, lon: 126.978 + (i % 2) * 0.0005 }))
    for (const pet of [{ id: 'mochi', name: '모찌', portrait: MOCHI_PORTRAIT }, { id: 'haru', name: '하루', portrait: 'data:image/png;base64,AAAA' }]) {
      const w = mount(RouteWalk, { props: { day: { ...day(pet), track: tall, visits: [] } } })
      const half = 24 // 앱 그림 48px의 절반
      const top = 48 * 0.86
      const seen = []
      w.vm.play()
      for (let now = 1000; now < 20000; now += 100) {
        run(now)
        await w.vm.$nextTick()
        const m = /translate\(([-\d.]+), ([-\d.]+)\)/.exec(w.find('.walk__petspot').attributes('transform'))
        seen.push([Number(m[1]), Number(m[2])])
      }
      for (const [x, y] of seen) {
        expect(x).toBeGreaterThanOrEqual(half)
        expect(x).toBeLessThanOrEqual(600 - half)
        expect(y - top).toBeGreaterThanOrEqual(0)
        expect(y).toBeLessThanOrEqual(384)
      }
      w.unmount()
    }
  })

  it('가는 쪽을 보고 걷는다: 앱 그림은 왼쪽을 보니 오른쪽으로 갈 때만 뒤집고, 위아래로만 갈 때는 보던 쪽을 본다', async () => {
    // 지어낸 길: 동쪽 → 북쪽(위로만) → 서쪽. 바다 그림에는 도로 격자가 없어 길 모양이 그대로다
    const line = [[0, 0], [0, 0.01], [0.004, 0.01], [0.004, 0]].map(([lat, lon], i) => ({ t: at(i * 5), lat: 37.8 + lat, lon: 128.9 + lon }))
    const place = { name: '강릉', kind: 'sea', km: 1 }
    const facing = async (track) => {
      const w = mount(RouteWalk, { props: { day: { ...day({ id: 'haru', name: '하루', portrait: 'data:image/png;base64,AAAA' }), track, visits: [], place } } })
      const xs = w.find('.walk__todo').attributes('points').split(' ').map((p) => Number(p.split(',')[0]))
      const out = []
      for (let i = 0; i < xs.length - 1; i += 1) {
        await w.find('.walk__range').setValue(Math.round(((i + 0.5) / (xs.length - 1)) * 1000))
        const flipped = w.find('.walk__facing').attributes('transform') === 'scale(-1 1)'
        out.push([Math.sign(Math.round(xs[i + 1] - xs[i])), flipped ? 'right' : 'left'])
      }
      w.unmount()
      return out
    }
    expect(await facing(line)).toEqual([[1, 'right'], [0, 'right'], [-1, 'left']])
    expect(await facing([...line].reverse().map((p, i) => ({ ...p, t: at(i * 5) })))).toEqual([[1, 'right'], [0, 'right'], [-1, 'left']])
    expect(await facing(line.slice(1).map((p, i) => ({ ...p, t: at(i * 5) })))).toEqual([[0, 'left'], [-1, 'left']]) // 첫 토막이 위아래면 다음에 갈 쪽
  })

  it('그날의 펫 한 마리(앱 그림)가 걷는다', () => {
    const w = mount(RouteWalk, { props: { day: day({ id: 'haru', name: '하루', portrait: 'data:image/png;base64,AAAA' }) } })
    expect(w.findAll('.walk__pet')).toHaveLength(1)
    expect(w.find('.walk__pet').attributes('href')).toContain('AAAA')
  })

  // 20분 넘게 머문 곳이 있는 날(지어낸 값): 두 번째 곳에 30분 머묾
  const longStay = (pet) => ({
    ...day(pet),
    visits: [
      { start: at(0), end: at(4), lat: track[0].lat, lon: track[0].lon, name: null, place: 'home' },
      { start: at(10), end: at(40), lat: track[2].lat, lon: track[2].lon, name: '시청 앞 카페', place: null },
    ],
  })
  async function walkUntilTalk(w) {
    w.vm.play()
    let now = 1000
    run(now)
    while (!w.find('.walk__talk').exists() && now < 12000) {
      now += 50
      run(now)
      await w.vm.$nextTick()
    }
    return now
  }

  it('20분 넘게 머문 곳에서 잠깐 멈추고 한마디(AI 한마디가 있으면 그 말), 짧게 머문 곳은 그냥 지나간다', async () => {
    const w = mount(RouteWalk, { props: { day: longStay({ id: 'mochi', name: '모찌', portrait: MOCHI_PORTRAIT }), caption: '여기 냄새 좋아!' } })
    const now = await walkUntilTalk(w)
    expect(w.find('.walk__talk').text()).toBe('여기 냄새 좋아!')
    const paused = w.find('.walk__range').element.value
    run(now + 500)
    await w.vm.$nextTick()
    expect(w.find('.walk__range').element.value).toBe(paused) // 멈춰 있다
    run(now + 1700)
    run(now + 1750)
    await w.vm.$nextTick()
    expect(w.find('.walk__talk').exists()).toBe(false)

    // AI 한마디가 없으면 장소 종류별 규칙 한 줄
    const rule = mount(RouteWalk, { props: { day: longStay({ id: 'mochi', name: '모찌', portrait: MOCHI_PORTRAIT }) } })
    await walkUntilTalk(rule)
    expect(rule.find('.walk__talk').text()).toContain('커피 냄새')

    // 짧게만 머문 날은 멈추지 않는다
    const plain = mount(RouteWalk, { props: { day: day({ id: 'mochi', name: '모찌', portrait: MOCHI_PORTRAIT }), caption: '여기 냄새 좋아!' } })
    plain.vm.play()
    for (let t = 1000; t < 13000; t += 50) {
      run(t)
      await plain.vm.$nextTick()
      expect(plain.find('.walk__talk').exists()).toBe(false)
    }
  })

  it('멈춤을 끄면 오래 머문 곳도 그냥 지나간다', async () => {
    const w = mount(RouteWalk, { props: { day: longStay({ id: 'mochi', name: '모찌', portrait: MOCHI_PORTRAIT }) } })
    await w.find('.walk__pause input').setValue(false)
    w.vm.play()
    for (let t = 1000; t < 13000; t += 50) {
      run(t)
      await w.vm.$nextTick()
      expect(w.find('.walk__talk').exists()).toBe(false)
    }
    expect(Number(w.find('.walk__range').element.value)).toBe(1000)
  })

  it('종류를 모르는 곳은 순서 번호 핀, 첫 곳은 출발 · 마지막은 도착', () => {
    const t = (m) => at(m)
    const w = mount(RouteWalk, {
      props: {
        day: {
          ...day({ id: 'mochi', name: '모찌', portrait: MOCHI_PORTRAIT }),
          visits: [
            { start: t(0), end: t(2), lat: track[0].lat, lon: track[0].lon, name: null, place: null },
            { start: t(5), end: t(7), lat: track[2].lat, lon: track[2].lon, name: null, place: null, type: 'cafe' },
            { start: t(9), end: t(11), lat: track[4].lat, lon: track[4].lon, name: null, place: null },
          ],
        },
      },
    })
    expect(w.findAll('.walk__num').map((n) => n.text())).toEqual(['1', '3'])
    expect(w.findAll('.walk__badge').map((n) => n.text())).toEqual(['출발', '도착'])
    expect(w.findAll('.walk__stop')).toHaveLength(3)
  })

  it('도시 그림이면 걸은 길이 도로를 따라 가로 · 세로로만 꺾이고, 머문 곳 핀도 길 위에 있다', () => {
    const city = { ...day({ id: 'mochi', name: '모찌', portrait: MOCHI_PORTRAIT }), place: { name: '서울', kind: 'city', km: 1 } }
    const w = mount(RouteWalk, { props: { day: city } })
    const pts = w.find('.walk__todo').attributes('points').split(' ').map((s) => s.split(',').map(Number))
    expect(pts.length).toBeGreaterThan(track.length - 1)
    for (let i = 1; i < pts.length; i += 1) {
      const [ax, ay] = pts[i - 1]
      const [bx, by] = pts[i]
      expect(ax === bx || ay === by, `${ax},${ay} → ${bx},${by}`).toBe(true)
    }
    const onLine = (x, y) => pts.some(([px, py]) => Math.abs(px - x) <= 1 && Math.abs(py - y) <= 1)
    for (const g of w.findAll('.walk__stop')) {
      const [, x, y] = g.attributes('transform').match(/translate\((-?[\d.]+), (-?[\d.]+)\)/).map(Number)
      expect(onLine(x + 13, y + 13)).toBe(true)
    }
  })

  it('출발점 · 도착점에 오래 머물렀어도 한마디 하고, 도착 한마디가 끝난 뒤에 멈춘다', async () => {
    // 지어낸 하루: 길 첫 점의 카페에 30분, 마지막 점의 이름 없는 곳에 40분
    const ends = {
      ...day({ id: 'mochi', name: '모찌', portrait: MOCHI_PORTRAIT }),
      visits: [
        { start: at(0) - 30 * 60000, end: at(0), lat: track[0].lat, lon: track[0].lon, name: '시청 앞 카페', place: null },
        { start: at(20), end: at(20) + 40 * 60000, lat: track[4].lat, lon: track[4].lon, name: null, place: null },
      ],
    }
    const w = mount(RouteWalk, { props: { day: ends } })
    w.vm.play()
    run(1000)
    await w.vm.$nextTick()
    expect(w.find('.walk__talk').text()).toContain('커피 냄새') // 출발하자마자
    const said = []
    let now = 1000
    let ended = false
    while (now < 20000) {
      now += 50
      run(now)
      await w.vm.$nextTick()
      const t = w.find('.walk__talk')
      if (t.exists() && !said.includes(t.text())) said.push(t.text())
      if (!frames.length) {
        ended = true
        break
      }
    }
    expect(said).toContain('여기서 40분이나 있었네!') // 도착점에서: 실제 머문 시간
    expect(ended).toBe(true)
    expect(w.find('.walk__talk').exists()).toBe(false)
    expect(Number(w.find('.walk__range').element.value)).toBe(1000)
  })

  it('집에서 출발하면 나가는 말, 집에 도착하면 집 말', async () => {
    const home = (first) => ({
      ...day({ id: 'mochi', name: '모찌', portrait: MOCHI_PORTRAIT }),
      visits: [
        first
          ? { start: at(0) - 60 * 60000, end: at(0), lat: track[0].lat, lon: track[0].lon, name: null, place: 'home' }
          : { start: at(20), end: at(20) + 60 * 60000, lat: track[4].lat, lon: track[4].lon, name: null, place: 'home' },
      ],
    })
    const said = async (w) => {
      w.vm.play()
      const out = []
      for (let now = 1000; now < 20000 && frames.length; now += 50) {
        run(now)
        await w.vm.$nextTick()
        const t = w.find('.walk__talk')
        if (t.exists() && !out.includes(t.text())) out.push(t.text())
      }
      return out
    }
    expect(await said(mount(RouteWalk, { props: { day: home(true) } }))).toEqual(['산책 가자! 오늘은 어디로 갈까?'])
    expect(await said(mount(RouteWalk, { props: { day: home(false) } }))).toEqual(['집이다! 물 마시고 올게.'])
  })

  it('종류를 모르는 곳에서는 AI 한마디가 종류(공원 등)를 말하면 쓰지 않고 종류 없는 한마디', async () => {
    const stay = (caption) =>
      mount(RouteWalk, {
        props: {
          day: { ...day({ id: 'mochi', name: '모찌', portrait: MOCHI_PORTRAIT }), visits: [{ start: at(10), end: at(40), lat: track[2].lat, lon: track[2].lon, name: null, place: null }] },
          caption,
        },
      })
    const heard = async (w) => {
      w.vm.play()
      for (let now = 1000; now < 20000 && frames.length; now += 50) {
        run(now)
        await w.vm.$nextTick()
        const t = w.find('.walk__talk')
        if (t.exists()) return t.text()
      }
      return null
    }
    const said = await heard(stay('공원, 무슨 냄새지?'))
    expect(said).toBe('여기서 30분이나 있었네!')
    expect(said).not.toMatch(/공원|카페|식당|바다/)
    expect(await heard(stay('여기 냄새 좋아!'))).toBe('여기 냄새 좋아!') // 종류를 말하지 않는 AI 한마디는 그대로
  })
})

describe('걷기 한마디', () => {
  const MOCHI = { id: 'mochi', name: '모찌', portrait: MOCHI_PORTRAIT }
  // 지어낸 긴 길: 점마다 25분 넘게 머문 이름 없는 곳
  const T0 = Date.parse('2026-08-29T08:00:00+09:00')
  const MIN = 60000
  const longTrack = Array.from({ length: 12 }, (_, i) => ({ t: T0 + i * 40 * MIN, lat: 37.5665 + i * 0.002, lon: 126.978 + (i % 2) * 0.003 }))
  const stops = (n, extra = () => ({})) => longTrack.slice(0, n).map((p, i) => ({ start: p.t, end: p.t + (25 + i) * MIN, lat: p.lat, lon: p.lon, name: null, place: null, ...extra(i) }))
  const make = (visits, caption = null, date = '2026-08-29') => ({ day: { date, mood: 'calm', track: longTrack, visits, pet: MOCHI, place: null }, caption })
  /** 한 번 걷는 동안 나온 말(나온 순서대로, 되풀이도 그대로) */
  async function heard(props) {
    const w = mount(RouteWalk, { props })
    const out = []
    let on = false
    w.vm.play()
    for (let now = 1000; now < 60000 && frames.length; now += 50) {
      run(now)
      await w.vm.$nextTick()
      const t = w.find('.walk__talk')
      if (t.exists() && !on) out.push(t.text())
      on = t.exists()
    }
    w.unmount()
    return out
  }

  it('모르는 곳이 이어져도 같은 말이 다시 나오지 않고, 하나는 실제 머문 시간이다', async () => {
    const out = await heard(make(stops(12)))
    expect(out.length).toBeGreaterThanOrEqual(9)
    expect(new Set(out).size).toBe(out.length)
    expect(out).toContain('여기서 36분이나 있었네!') // 가장 오래 머문 곳(25 + 11분)
    for (const t of out) expect(mentionsKind(t), t).toBe(false)
  })

  it('같은 종류가 두 번 나와도 말이 겹치지 않는다', async () => {
    const out = await heard(make(stops(3, () => ({ type: 'cafe' }))))
    expect(out[0]).toContain('커피 냄새')
    expect(new Set(out).size).toBe(3)
  })

  it('AI 한마디는 집 · 회사를 뺀 곳 중 가장 오래 머문 곳에서만 쓴다', async () => {
    // 집에 5시간, 다른 곳에 26분
    const home = (i) => (i === 0 ? { place: 'home', start: T0 - 300 * MIN, end: T0 } : {})
    const out = await heard(make(stops(2, home), '바람이 시원하네'))
    expect(out).toEqual(['산책 가자! 오늘은 어디로 갈까?', '바람이 시원하네'])
    expect(await heard(make(stops(1, home), '바람이 시원하네'))).not.toContain('바람이 시원하네')
    // 자정을 넘겨 머문 시간은 그날 것만: 밤 11시 50분부터 다음 날까지 있던 곳보다 낮에 30분 있던 곳이 길다
    const late = Date.parse('2026-08-29T23:50:00+09:00')
    const night = await heard(make([...stops(1), { start: late, end: late + 600 * MIN, lat: longTrack[8].lat, lon: longTrack[8].lon, name: null, place: null }], '바람이 시원하네'))
    expect(night).toEqual(['바람이 시원하네'])
  })

  it('AI 한마디가 성 · 타워 · 다리 같은 것을 말하면 걷기 카드에서는 규칙 문장을 쓴다', async () => {
    const out = await heard(make(stops(1), '저기 성 좀 봐!'))
    expect(out).toEqual(['여기서 25분이나 있었네!'])
    for (const t of ['저기 성 좀 봐!', '큰 성이다!', '오사카성이 보여', '성벽이 높아', '타워가 반짝여', '저 탑 높다', '오층탑이다!', '궁이 멋져', '경복궁 앞이야', '절에 왔나 봐', '한옥이 예뻐', '다리를 건너자!', '다리 위 바람 좋다', '저 다리 멋지다', '광안대교 불빛!']) expect(mentionsLandmark(t), t).toBe(true)
    for (const t of ['오늘 산책 완성!', '저 냄새 궁금해', '다리 아파', '다리가 떨려', '짧은 다리로 열심히!', '이 계절 냄새 좋다', '절대 안 가!', '정성껏 걸었어', '탑승 완료!', '바람이 시원하네', '성큼성큼 걷자', '궁둥이 씰룩씰룩']) expect(mentionsLandmark(t), t).toBe(false)
  })
})
