// 하루하루에 넣을 특별한 날 고르기. 매일이 아니라 까닭(why)이 하나라도 있는 날만 한 장이 된다.
// 대표 까닭 순서: 여행(파일 있을 때) → 제일 많이 함께한 펫을 처음 만난 날 → 상장 받은 날 → 다른 펫을 처음 만난 날.
// 앱에는 펫을 얻은 날짜가 저장되지 않는다. 그래서 내 펫 응답의 날짜별 펫(days)에 그 펫이 처음 나온 날을 '처음 만난 날'로 쓴다.
import { eul, guna, isNextDay, iya, petTotals, placeKey, rang, ro, tripCity, ya } from './diary.js'

const num = (n) => Math.round(n).toLocaleString('ko-KR')
const ORDINAL = ['첫날', '둘째 날', '셋째 날', '넷째 날', '다섯째 날', '여섯째 날', '일곱째 날']

// 상장마다: 그날이 어떤 날인지(제목), 펫의 첫마디
const AWARD_WHY = {
  first: ['첫걸음을 뗀 날', '오늘이 우리 첫 산책이야! 앞으로 잘 부탁해.'],
  man: ['처음으로 만 보를 걸은 날', '만 보를 넘은 건 오늘이 처음이야! 발바닥이 뜨끈뜨끈해.'],
  best: ['제일 많이 걸은 날', '우와, 새 기록이야! 이날보다 많이 걸은 날은 아직 없어.'],
  t300: ['30만 걸음을 넘긴 날', '드디어 다 합쳐서 30만 걸음! 내 발바닥이 자랑스러워.'],
  t500: ['50만 걸음을 넘긴 날', '다 합쳐서 50만 걸음이래! 우리 정말 멀리 왔다.'],
  buddy: ['단짝과 10만 걸음을 채운 날', '나랑 걸은 걸음이 10만을 넘었어. 이제 진짜 단짝이지?'],
  streak7: ['일주일 내내 걸은 날', '일곱 날을 하루도 안 빼먹었어. 우리 대단하지?'],
  streak30: ['한 달 내내 걸은 날', '서른 날을 하루도 안 쉬었어! 이건 정말 자랑해야 해.'],
  road: ['지도 길 50km를 넘긴 날', '지도에 남은 길이 50km를 넘었어. 다음엔 어디로 갈까?'],
  trip: ['세 번째로 멀리 나간 날', '멀리 나온 게 벌써 세 번째야. 또 가자!'],
  morning: ['열 번째 아침 산책을 한 날', '아침 산책이 벌써 열 번째야. 아침 냄새가 제일 좋아.'],
  night: ['다섯 번째 밤 산책을 한 날', '밤 산책은 조용해서 좋아. 벌써 다섯 번째 밤이야.'],
  weekend: ['세 번째 주말을 꽉 채운 날', '토요일도 일요일도 같이 걸었어. 이런 주말이 세 번째야.'],
  all: ['다섯 마리째 펫과 걸은 날', '오늘까지 다섯 마리가 번갈아 걸었어. 다들 신났어!'],
}
// 같은 날 상장이 여러 장이면 이 순서로
const AWARD_ORDER = ['first', 'man', 'best', 't500', 't300', 'buddy', 'streak30', 'streak7', 'road', 'trip', 'morning', 'night', 'weekend', 'all']

/** 상장을 받은 날 펫의 한마디(상장 사진 옆 쪽지에도 쓴다) */
export const awardSay = (id) => AWARD_WHY[id]?.[1] ?? ''

/** 날마다 여행의 몇째 날인지: 같은 도시에 이어서 있던 날끼리 묶는다 → Map(날짜 → { nth, length, again(전에도 간 도시) }) */
function tripRuns(days) {
  const out = new Map()
  const seen = new Set()
  let run = []
  const close = () => {
    if (!run.length) return
    const key = placeKey(run[0])
    run.forEach((d, i) => out.set(d.date, { nth: i + 1, length: run.length, again: key != null && seen.has(key) }))
    if (key != null) seen.add(key)
    run = []
  }
  for (const d of days.filter((x) => x.trip && x.google !== false)) {
    const before = run.at(-1)
    if (before && !(isNextDay(before.date, d.date) && placeKey(before) != null && placeKey(before) === placeKey(d))) close()
    run.push(d)
  }
  close()
  return out
}

function tripWhy(d, run) {
  const city = tripCity(d) ?? placeKey(d)
  const fact = [d.walkKm > 0 && `걸은 길 ${d.walkKm}km`, d.places > 0 && `들른 곳 ${d.places}곳`].filter(Boolean).join(', ')
  let title
  let say
  if (d.flyDir === 'back') {
    title = `${d.flyCity}에서 돌아온 날`
    say = `${d.flyCity}에서 돌아왔어! 비행기가 정말 컸지?`
  } else if (!city) {
    title = '멀리 다녀온 날'
    say = '처음 맡아 보는 냄새야! 볼 게 정말 많아.'
  } else {
    title = run.length > 1 ? `${city} 여행 ${ORDINAL[run.nth - 1] ?? `${run.nth}일째`}` : `${ro(city)} 여행 간 날`
    if (run.nth > 1) say = `${city}에서 맞은 ${ORDINAL[run.nth - 1] ?? `${run.nth}일째 날`}이야. 오늘도 킁킁거리며 걷자!`
    else say = run.again ? `${city}에 또 왔어! 이 냄새 기억나.` : `${city} 냄새는 처음이야! 볼 게 정말 많아.`
  }
  return { kind: 'trip', art: 'train', title, fact, say }
}

function meetWhy(p, top, nick) {
  const buddy = p.id === top?.id
  return {
    kind: 'meet',
    art: 'gift',
    petId: p.id,
    buddy, // 제일 많이 함께한 펫
    title: `${buddy ? '단짝 ' : ''}${eul(p.name)} 처음 만난 날`,
    mine: nick ? `${eul(nick)} 처음 만난 날` : null, // 그 펫이 쓰는 일기에서
    fact: p.steps > 0 ? `지금까지 ${p.days}일, ${num(p.steps)}걸음을 같이 걸었어요` : `지금까지 ${p.days}일을 같이 걸었어요`,
    say: `${nick ? `네가 ${guna(nick)}? ` : ''}안녕, 나는 ${iya(p.name)}! 오늘 처음 같이 걸었어.${buddy && p.days > 1 ? ' 우리가 제일 오래 걷게 될 줄은 몰랐지?' : ''}`,
    named: Boolean(nick), // 첫마디에 벌써 닉네임이 있다
  }
}

/**
 * → Map(날짜 → 까닭 목록 [{ kind(trip | meet | award), art, title, mine?, fact, say, award?, petId? }]). 까닭이 없는 날은 들어 있지 않다.
 * days: buildDiary 결과, awards: buildAwards 결과, pets: petIndex 결과(날짜별 펫의 첫날을 찾는다), nick: 앱 닉네임(없으면 null)
 */
export function specialDays(days, { awards = null, pets = null, nick = null } = {}) {
  const totals = petTotals(days)
  const top = totals[0] ?? null
  const byPet = new Map(totals.map((p) => [p.id, p]))
  // 처음 만난 날: 내 펫 응답의 날짜별 펫에서. 그날 일기가 없으면(걸음이 없는 날) 장을 만들지 않는다
  const met = new Map()
  const seen = new Set()
  const picked = pets?.days?.size ? [...pets.days].sort((a, b) => a[0].localeCompare(b[0])) : days.filter((d) => d.pet && !d.pet.assumed).map((d) => [d.date, d.pet.id])
  for (const [date, id] of picked) {
    if (seen.has(id)) continue
    seen.add(id)
    if (byPet.has(id)) met.set(date, byPet.get(id))
  }
  const runs = tripRuns(days)
  const out = new Map()
  for (const d of days) {
    const why = []
    if (runs.has(d.date)) why.push(tripWhy(d, runs.get(d.date)))
    const pet = met.get(d.date)
    if (pet && pet.id === top?.id) why.push(meetWhy(pet, top, nick))
    for (const id of AWARD_ORDER) {
      const a = awards?.got.find((x) => x.id === id && x.at === d.date)
      if (!a) continue
      const [title, say] = AWARD_WHY[id]
      const buddy = id === 'buddy' && a.pet
      why.push({ kind: 'award', art: a.art, award: a, title: buddy ? `${rang(a.pet.name)} 10만 걸음을 채운 날` : title, mine: buddy && nick ? `${rang(nick)} 10만 걸음을 채운 날` : null, fact: a.short, say })
    }
    if (pet && pet.id !== top?.id) why.push(meetWhy(pet, top, nick))
    if (why.length) out.set(d.date, why)
  }
  return out
}

/**
 * 하루 장에서 펫이 할 말 2~4마디. 첫마디는 그날이 특별한 까닭, 뒤에는 그날 기록(lib/diary.js petLines).
 * 닉네임은 첫마디에서 한 번만 부른다.
 */
export function dayTalk(d, why = [], nick = null) {
  const say = why.slice(0, 2).map((w) => w.say)
  // 까닭을 말했으면 기분만 말하는 줄(d.lines[0])은 남는 자리에만 넣는다
  const rest = say.length ? d.lines.slice(1) : d.lines
  const lines = [...say, ...rest].slice(0, 4)
  if (lines.length < 2 && say.length) lines.push(d.lines[0])
  if (nick && !why.slice(0, 2).some((w) => w.named)) lines[0] = `${ya(nick)}, ${lines[0]}`
  return lines
}
