// 일기 글(한 해 정리 대사 · 특별한 날의 말과 "오늘의 일기" · 상장 쪽지): 규칙으로 쓴 글을 먼저 보이고, AI가 쓴 글을 뒤에서 받아 둔다.
// 보내는 것은 묻기와 같다(lib/askNotes.js): 계산한 쪽지와 규칙 글만, 날짜 · 닉네임은 이름표로. 숫자는 서버가 쪽지와 견줘 확인한다.
// 받은 글은 브라우저 메모리에만 있고(새로고침 · 로그아웃하면 지워진다), 같은 내용은 이 탭에서 한 번만 부른다.
// 실패했거나 답에서 빠진 글은 한 번만 더, 하나씩 부른다. 두 번째도 실패하면 규칙 글을 쓴다.
import { shallowReactive, watch } from 'vue'
import { PLACE_WORDS, dayFacts, makeTags, placeFacts, yearNotes } from './askNotes.js'
import { auth } from './auth.js'
import { safeName, shopNames } from './diaryAi.js'
import { demo } from './demo.js'
import { diaryText, eul, rang, ya } from './diary.js'
import { hourName } from './hours.js'
import { awardSay, dayTalk } from './specialDays.js'

const num = (n) => Math.round(n).toLocaleString('ko-KR')
const md = (iso) => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`

/** 한 해 정리 대사(규칙). 닉네임은 첫마디에서 한 번만 부른다 */
export function reviewTalk(v, { nick = null, awards = null, fileMode = false } = {}) {
  const ymd = (iso) => (v.years.length > 1 ? `${iso.slice(0, 4)}년 ` : '') + md(iso) // 두 해에 걸치면 연도를 붙인다
  const hey = nick ? `${ya(nick)}, ` : ''
  const got = awards?.got.length ?? 0
  const awardLine = got ? `상장도 ${got}장이나 받았어. 다이어리에 다 붙여 두자!` : ''
  if (!fileMode) {
    return [
      `${hey}${ymd(v.from)}부터 ${ymd(v.to)}까지 ${v.appDays}일을 같이 걸었어!`,
      `발자국을 다 세어 보니 ${num(v.totalSteps)}걸음이야. 하루에 평균 ${num(v.avgSteps)}걸음!`,
      awardLine,
      v.hourly && `${hourName(v.hourly.peak)}에 제일 많이 걸었어. 우리 산책 시간이지?`,
      v.runs.now > 1 ? `지금 ${v.runs.now}일째 이어서 걷는 중이야. 내일도 같이 가자!` : v.runs.best > 1 && `가장 길게 이어 걸은 건 ${v.runs.best}일이야. 또 이어 보자!`,
    ].filter(Boolean)
  }
  const out = [`${hey}${ymd(v.from)}부터 ${ymd(v.to)}까지 ${v.days}일치 일기를 모았어!`]
  if (v.googleDays) out.push(`지도에 남은 길은 모두 ${v.totalKm}km, 하루에 평균 ${v.avgKm}km야.`)
  if (v.stepDays) out.push(`앱에는 ${v.appDays}일 동안 ${num(v.totalSteps)}걸음이 쌓였어.`)
  if (v.trips.length) {
    const where = v.tripPlaces?.slice(0, 3).join(', ')
    out.push(where ? `${where}까지 멀리 간 날도 ${v.trips.length}일 있었어. 냄새가 달라서 신났지.` : `멀리 간 날도 ${v.trips.length}일 있었어. 냄새가 달라서 신났지.`)
  }
  if (awardLine) out.push(awardLine)
  out.push(`가장 길게 이어서 쓴 건 ${v.streak}일이야. 내년에도 같이 걷자!`)
  return out
}

// ---- 보낼 것 ---------------------------------------------------------------------------
/**
 * → Map(이름 → { key(내용이 같으면 같은 글), kind, body: 서버에 보낼 { kind, notes, draft, speaker }, show(글) })
 * 이름: 'review' · 'award:상장 id' · 'day:날짜'. 앞에 있는 것부터 보낸다.
 * ctx: { days, review, awards, pets, hero, nick, today }, specials: [{ day, why }], names: { nick: [닉네임] },
 * place: 장소를 보내는 데 동의했는지. 아니면 지도 기록이 든 글(파일의 한 해 정리 · 다녀온 날 · 나들이상)은 넣지 않는다(규칙 글을 쓴다).
 */
export function writeItems({ ctx, specials = [], names = {}, place = false, fileMode = false }) {
  const { days, review, awards, hero, nick } = ctx
  const out = new Map()
  const shops = place ? shopNames(days) : null
  const byDate = new Map(days.map((d) => [d.date, d]))
  const add = (name, kind, speaker, build) => {
    const tags = makeTags(days, { today: ctx.today, names, places: shops }) // 이름표는 글마다 {d1}부터
    const { notes, draft } = build(tags)
    // 쪽지 속의 말하는 펫은 "너"로 쓴다(자기를 남처럼 말하지 않게)
    const you = (text) => text.replaceAll(rang(speaker), '너랑').replaceAll(eul(speaker), '너를')
    const body = { kind, speaker: safeName(speaker), notes: notes.map((n) => ({ ...n, text: you(n.text) })), draft: draft.map((x) => tags.hide(x, 200)).filter(Boolean) }
    if (!place && PLACE_WORDS.test(JSON.stringify(body))) return
    out.set(name, { key: JSON.stringify([body, Boolean(nick), place]), kind, body, show: tags.show })
  }
  if (review && (place || !fileMode)) {
    add('review', 'review', hero.name, (tags) => ({ notes: yearNotes(ctx, tags, place), draft: reviewTalk(review, { nick, awards, fileMode }) }))
  }
  for (const a of awards?.got ?? []) {
    const d = byDate.get(a.at)
    if (!place && ['trip', 'road'].includes(a.id)) continue
    add(`award:${a.id}`, 'award', hero.name, (tags) => ({
      notes: [
        { id: 'award', text: tags.hide(`${a.name}(오늘까지 기록: ${a.short}): ${a.body}`) },
        { id: 'day-1', text: tags.hide(`받은 날 ${tags.d(a.at)}: ${dayFacts(d)}.`) },
      ],
      draft: [awardSay(a.id)],
    }))
  }
  for (const { day, why } of specials) {
    if (!place && day.google !== false) continue
    add(`day:${day.date}`, 'day', (day.pet ?? hero).name, (tags) => ({
      notes: [
        ...why.map((w, i) => ({ id: `why-${i + 1}`, text: tags.hide(`왜 특별한 날: ${w.title}.${w.award ? ` 이날 받은 상장은 ${w.award.name}(오늘까지 기록: ${w.fact}).` : w.fact ? ` ${w.fact}.` : ''}`) })),
        { id: 'day-1', text: tags.hide(`${tags.d(day.date)} 이날: ${dayFacts(day)}.`) },
        ...(place && day.google !== false ? [{ id: 'route-1', text: tags.hide(`이날 간 곳: ${placeFacts(day)}.`) }] : []),
      ],
      draft: [...dayTalk(day, why, nick), ...diaryText(day, { nick })],
    }))
  }
  return out
}

// ---- 받아 두기 -------------------------------------------------------------------------
const SIZE = { review: 1, award: 5, day: 2 } // 처음 부를 때 한 번에 묶는 수(서버는 8개까지 받지만, 길게 묶으면 늦게 온다)
const AT_ONCE = 2
const TRIES = 2 // 글마다 부르는 횟수(두 번째는 하나씩)
const GIVE_UP = 4 // 이만큼 이어서 실패하면 서버가 안 되는 것으로 보고 이 탭에서는 더 부르지 않는다
const texts = shallowReactive(new Map()) // key → { talk, diary, note }(이름표를 되돌리기 전)
const tries = new Map() // key → 이 탭에서 부른 횟수
const flying = new Set() // 답을 기다리는 key
let queue = []
let failed = 0
let running = 0
let life = 0 // 지울 때마다 올린다: 지운 뒤 늦게 온 글을 버린다
let how = null // { scope, nick, post }

export function forgetWriting() {
  life += 1
  texts.clear()
  tries.clear()
  flying.clear()
  queue = []
  running = 0
  failed = 0
}
watch(() => `${auth.user?.uid ?? ''}|${demo.on}`, forgetWriting, { flush: 'sync' })

/** 아직 못 받은 글을 앞에서부터 뒤에서 받는다. 다시 부르면 기다리던 순서만 바뀐다. post: api/index.js diaryWrite */
export function writeSoon(items, { scope, nick, post }) {
  how = { scope, nick, post }
  queue = [...items]
  pump()
}
/** 기다리던 것을 멈춘다(AI를 끄거나 일기를 닫을 때). 이미 보낸 것은 그대로 받는다 */
export const stopWriting = () => (queue = [])

const triesOf = (x) => tries.get(x.key) ?? 0

function pump() {
  while (running < AT_ONCE && failed < GIVE_UP) {
    queue = queue.filter((x) => !texts.has(x.key) && (triesOf(x) < TRIES || flying.has(x.key)))
    const ready = queue.filter((x) => !flying.has(x.key))
    // 처음 부르는 글을 먼저 묶어서 보내고, 다 보낸 뒤에 못 받은 글을 하나씩 다시 부른다
    const first = ready.filter((x) => !triesOf(x))
    const batch = first.length ? first.filter((x) => x.kind === first[0].kind).slice(0, SIZE[first[0].kind]) : ready.slice(0, 1)
    if (!batch.length) return
    send(batch)
  }
}

async function send(batch) {
  const mine = life
  running += 1
  for (const x of batch) {
    tries.set(x.key, triesOf(x) + 1)
    flying.add(x.key)
  }
  let got = {}
  try {
    const { scope, nick, post } = how
    const items = batch.map((x, i) => ({ id: `w${i + 1}`, ...x.body }))
    const res = await post({ scope, ...(scope === 'place' ? { consent: true } : {}), nick, items })
    if (res?.source === 'ai') got = res.items ?? {}
  } catch {
    // 규칙 글을 그대로 쓴다
  }
  if (mine !== life) return
  running -= 1
  failed = Object.keys(got).length ? 0 : failed + 1
  batch.forEach((x, i) => {
    flying.delete(x.key)
    if (got[`w${i + 1}`]) texts.set(x.key, got[`w${i + 1}`])
  })
  pump()
}

/** 받아 둔 글 { talk, diary, note } | null(아직이거나 실패: 규칙 글을 쓴다) */
export function writtenOf(item) {
  const got = item && texts.get(item.key)
  if (!got) return null
  const lines = (v) => (Array.isArray(v) ? v.map((x) => item.show(x)).filter(Boolean) : [])
  return { talk: lines(got.talk), diary: lines(got.diary), note: item.show(got.note ?? '') }
}
