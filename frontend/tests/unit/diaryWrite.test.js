// AI가 쓰는 일기 글: 무엇을 보내는지, 어떻게 묶고 언제 그만두는지, 받은 글 풀기. 기록 · 이름은 모두 지어낸 것이다.
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildAwards } from '../../src/lib/awards.js'
import { yearReview } from '../../src/lib/diary.js'
import { forgetWriting, reviewTalk, stopWriting, writeItems, writeSoon, writtenOf } from '../../src/lib/diaryWrite.js'
import { specialDays } from '../../src/lib/specialDays.js'
import { appRecords, diaryOf, googleDay } from './appDiary.fixtures.js'

const TODAY = '2026-06-10'
const PETS = ['haru', 'mochi', 'haru', 'yopi']
const app = appRecords('2026-04-28', Array.from({ length: 44 }, (_, i) => [i, 5000 + ((i * 37) % 60) * 100, PETS[i % 4], { 8: 2000, 19: 3000 + ((i * 37) % 60) * 100 }]))
const OSAKA = { lat: 34.69, lon: 135.5 }
const cafe = googleDay('2026-05-04', 5200, OSAKA)
cafe.visits[0].name = '도톤보리 카페'
const GOOGLE = [googleDay('2026-06-03', 4200), cafe, googleDay('2026-05-05', 9100, OSAKA), googleDay('2026-05-06', 9500, OSAKA)]

function itemsOf({ google = [], place = false, nick = '산책대장', hero = { id: 'haru', name: '하루' } } = {}) {
  const { days, pets } = diaryOf(app, google)
  const fileMode = google.length > 0
  const awards = buildAwards(days, { today: TODAY })
  const special = specialDays(days, { awards, pets, nick })
  const ctx = { days, pets, awards, hero, nick, today: TODAY, review: yearReview(days, { by: fileMode ? null : 'steps', today: TODAY }) }
  return writeItems({ ctx, specials: days.filter((d) => special.has(d.date)).map((day) => ({ day, why: special.get(day.date) })), names: { nick: nick ? [nick] : [] }, place, fileMode })
}
const kinds = (items) => [...items.values()].map((x) => x.kind)
const noteOf = (item, id) => item.body.notes.find((n) => n.id === id)?.text

afterEach(forgetWriting)

describe('일기 글 재료', () => {
  it('한 해 정리 · 받은 상장 · 특별한 날마다 쪽지와 규칙 글을 보낸다', () => {
    const items = itemsOf()
    expect([...items.keys()].slice(0, 2)).toEqual(['review', 'award:t300'])
    expect(kinds(items).filter((k) => k === 'award')).toHaveLength(9)
    const review = items.get('review').body
    expect(review.speaker).toBe('하루')
    expect(noteOf(items.get('review'), 'total')).toContain('44일 걸었고 348,200걸음')
    expect(review.draft[0]).toMatch(/^\{nick\}아, \{d\d+\}부터 \{d\d+\}까지 44일을 같이 걸었어!$/)
    const best = items.get('day:2026-06-01')
    expect(noteOf(best, 'why-1')).toBe('왜 특별한 날: 제일 많이 걸은 날. 이날 받은 상장은 최고의 하루상(오늘까지 기록: 하루 10,800걸음).')
    expect(noteOf(best, 'day-1')).toMatch(/^\{d1\} 이날: 10,800걸음.*너랑 같이 걸음/)
    expect(best.body.draft.length).toBeGreaterThan(3)
    expect(items.get('award:best').body.draft).toHaveLength(1)
  })

  it('그날 같이 걸은 펫이 말하고, 쪽지 속 그 펫은 "너"다', () => {
    const met = itemsOf().get('day:2026-04-29')
    expect(met.body.speaker).toBe('모찌')
    expect(noteOf(met, 'why-1')).toContain('너를 처음 만난 날')
  })

  it('닉네임 · 정확한 날짜 · 가게 이름 · 좌표 · 집에서 거리는 어디에도 없다', () => {
    for (const items of [itemsOf(), itemsOf({ google: GOOGLE, place: true })]) {
      const sent = JSON.stringify([...items.values()].map((x) => x.body))
      expect(sent).not.toMatch(/산책대장|20\d\d|\d월|도톤보리|카페|34\.\d|135\.\d|36\.\d|lat|lon|집에서 \d/)
    }
  })

  it('장소를 보내는 데 동의하지 않았으면 파일의 한 해 정리 · 다녀온 날 · 나들이상은 넣지 않는다', () => {
    const items = itemsOf({ google: GOOGLE })
    expect(JSON.stringify([...items.values()].map((x) => x.body))).not.toMatch(/km|여행|오사카|지도/)
    for (const name of ['review', 'day:2026-05-04', 'award:trip']) expect(items.has(name), name).toBe(false)
    expect(items.has('day:2026-06-01')).toBe(true)
    const all = itemsOf({ google: GOOGLE, place: true })
    for (const name of ['review', 'day:2026-05-04', 'award:trip']) expect(all.has(name), name).toBe(true)
    expect(noteOf(all.get('day:2026-05-05'), 'route-1')).toMatch(/오사카 여행, 지도에 남은 걷기 9\.1km/)
  })

  it('내용이 같으면 같은 글, 말하는 펫이나 닉네임이 있고 없음이 다르면 다른 글이다', () => {
    const key = (o) => itemsOf(o).get('review').key
    expect(key()).toBe(key())
    expect(key({ nick: '콩콩' })).toBe(key())
    expect(key({ nick: null })).not.toBe(key())
    expect(key({ hero: { id: 'mochi', name: '모찌' } })).not.toBe(key())
  })
})

describe('받아 두기', () => {
  const good = async ({ items }) => ({ source: 'ai', items: Object.fromEntries(items.map((x) => [x.id, { talk: ['{nick아}, 안녕!', '{d1}이야'], diary: [], note: null }])) })
  const how = (post, more = {}) => ({ scope: 'app', nick: true, post, ...more })

  it('같은 종류끼리 묶어 한 번에 둘까지 보내고, 받은 글의 이름표를 되돌린다', async () => {
    const items = itemsOf()
    let open = 0
    let most = 0
    const post = vi.fn(async (body) => {
      most = Math.max(most, (open += 1))
      await Promise.resolve()
      open -= 1
      return good(body)
    })
    writeSoon([...items.values()], how(post))
    expect(writtenOf(items.get('review'))).toBeNull()
    for (let i = 0; i < 6; i += 1) await flushPromises()
    expect(most).toBe(2)
    const sent = post.mock.calls.map((c) => c[0])
    for (const b of sent) {
      expect(new Set(b.items.map((x) => x.kind)).size).toBe(1)
      expect(b.items.length).toBeLessThanOrEqual(8)
      expect(b).toMatchObject({ scope: 'app', nick: true })
      expect(b.consent).toBeUndefined()
    }
    expect(sent.flatMap((b) => b.items)).toHaveLength(items.size)
    expect(writtenOf(items.get('day:2026-06-01')).talk).toEqual(['산책대장아, 안녕!', '6월 1일이야'])
  })

  it('장소가 든 글에는 consent를 붙인다', async () => {
    const post = vi.fn(good)
    writeSoon([...itemsOf({ google: GOOGLE, place: true }).values()], how(post, { scope: 'place' }))
    await flushPromises()
    for (const [b] of post.mock.calls) expect(b).toMatchObject({ scope: 'place', consent: true })
  })

  it('실패했거나 빠진 글은 한 번만 더, 하나씩 부른다. 두 번째도 실패하면 규칙 글을 쓴다', async () => {
    const list = [...itemsOf().values()]
    const lost = list.filter((x) => x.kind === 'day').slice(0, 2)
    const missing = list.filter((x) => x.kind === 'award')[0]
    const at = (body) => body.items.map((x) => list.find((i) => i.body.notes === x.notes))
    const seen = new Map(list.map((x) => [x, 0]))
    const post = vi.fn(async (body) => {
      const mine = at(body)
      for (const x of mine) seen.set(x, seen.get(x) + 1)
      if (mine.includes(lost[0]) && seen.get(lost[0]) === 1) throw new Error('늦음') // 둘을 묶어 보낸 첫 요청이 실패한다
      const res = await good(body)
      if (mine.includes(lost[1])) delete res.items[`w${mine.indexOf(lost[1]) + 1}`] // 이 글은 늘 빠진 채로 온다
      if (seen.get(missing) === 1 && mine.includes(missing)) delete res.items[`w${mine.indexOf(missing) + 1}`]
      return res
    })
    writeSoon(list, how(post))
    for (let i = 0; i < 12; i += 1) await flushPromises()
    for (const x of list) expect(seen.get(x), x.kind).toBe([...lost, missing].includes(x) ? 2 : 1)
    const again = post.mock.calls.slice(-3).map(([b]) => b.items)
    expect(again.every((items) => items.length === 1)).toBe(true) // 다시 부르는 것은 맨 뒤에, 하나씩
    expect(writtenOf(lost[0])).not.toBeNull()
    expect(writtenOf(missing)).not.toBeNull()
    expect(writtenOf(lost[1])).toBeNull()
    writeSoon(list, how(post))
    await flushPromises()
    expect(seen.get(lost[1])).toBe(2) // 세 번은 부르지 않는다
  })

  it('네 번 이어서 실패하면 서버가 안 되는 것으로 보고 그만두고, 받은 글은 다시 부르지 않는다', async () => {
    const list = [...itemsOf().values()]
    const down = vi.fn(async () => Promise.reject(new Error('down')))
    writeSoon(list, how(down))
    for (let i = 0; i < 10; i += 1) await flushPromises()
    expect(down.mock.calls.length).toBeGreaterThanOrEqual(4)
    expect(down.mock.calls.length).toBeLessThanOrEqual(5) // 그 사이 보낸 것까지
    const post = vi.fn(good)
    writeSoon(list, how(post))
    await flushPromises()
    expect(post).not.toHaveBeenCalled()

    forgetWriting()
    writeSoon(list.slice(0, 1), how(post))
    await flushPromises()
    writeSoon(list.slice(0, 1), how(post))
    await flushPromises()
    expect(post).toHaveBeenCalledTimes(1)
  })

  it('일부만 왔으면 온 글만 쓰고, 로그아웃해서 지운 뒤 늦게 온 글은 버린다', async () => {
    const items = itemsOf()
    const awards = [...items.values()].filter((x) => x.kind === 'award')
    writeSoon(awards.slice(0, 2), how(async () => ({ source: 'ai', items: { w2: { talk: [], diary: [], note: '좋아!' } } })))
    await flushPromises()
    expect(writtenOf(awards[0])).toBeNull()
    expect(writtenOf(awards[1]).note).toBe('좋아!')

    let done
    writeSoon([items.get('review')], how((body) => new Promise((r) => (done = async () => r(await good(body))))))
    forgetWriting()
    await done()
    await flushPromises()
    expect(writtenOf(items.get('review'))).toBeNull()
  })

  it('멈추면 기다리던 것은 보내지 않는다', async () => {
    const post = vi.fn(good)
    writeSoon([...itemsOf().values()], how(post))
    stopWriting()
    for (let i = 0; i < 4; i += 1) await flushPromises()
    expect(post).toHaveBeenCalledTimes(2)
  })
})

describe('한 해 정리(규칙 글)', () => {
  it('상장이 없거나 여행이 없어도 빈 줄 없이 말한다', () => {
    const { days } = diaryOf(appRecords('2026-06-01', [[0, 3000, 'haru'], [1, 4000, 'haru']]))
    const lines = reviewTalk(yearReview(days, { by: 'steps', today: TODAY }), {})
    expect(lines.length).toBeGreaterThan(1)
    expect(lines.join(' ')).not.toMatch(/null|undefined|NaN|false/)
  })
})
