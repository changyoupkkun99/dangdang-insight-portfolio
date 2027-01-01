// 내 펫에게 묻기의 대화 풀이: 이름 이야기 · 가벼운 말 · 앞 대화에 이어지는 말("다음은?" · "그날은?" · "요피는?" · "11월은?") ·
// 오늘/어제/이번 달 같은 말을 실제 날짜로 바꾼 뒤, 답은 lib/statAsk.js(일기와 내 통계)에서 찾는다. 모두 브라우저 안의 규칙이다.
// AI가 켜져 있으면 이 답은 초안으로 AI에 가고, AI가 안 될 때 그대로 보인다(views/WalkDiaryView.vue).
// 앞 대화(memory)는 마지막 답의 topic: { kind, ask(질문의 뼈대), scope(연도 · 달), date, pet, rank(순위), more(더 보여 줄 날) }.
import { findMonth, findMonthDay, findYear, monthsAsked } from './dateText.js'
import { MOCHI_HERO, addDays, kstToday, neun, rang, ya } from './diary.js'
import { WALKER_FAILED, WALKER_ME, WALKER_SECRET, walkerAsk } from './mateAsk.js'
import { DUNNO, NO_RECORD, STRANGER, moreDays, nextInRank, petInText, placeAsked, suggestionsFor } from './petAsk.js'
import { ABOUT_ME, askDiary, partAsked, similarGroup } from './statAsk.js'

const squeeze = (s) => String(s ?? '').replace(/\s+/g, '')
const bare = (s) => String(s).replace(/[\s?!.,~…]+$/, '').trim()
const md = (iso) => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`
const say = (answer, expression = 'happy', more = {}) => ({ answer, expression, evidence: [], local: true, ...more })
const endsClosed = (s) => {
  const code = (s.at(-1) ?? '').charCodeAt(0) - 0xac00
  return code >= 0 && code < 11172 && code % 28 !== 0
}

// ---- 이름 ------------------------------------------------------------------------------
export const NAME_MAX = 12
const same = (a, b) => Boolean(a && b) && squeeze(a).toLowerCase() === squeeze(b).toLowerCase()
const CALL_ME = /^(?:(?:이제(?:부터|는)?|앞으로(?:는)?|그냥|다시(?=\s))\s*)*(?:(?:나|저)(?:는|를|한테)?\s+|난\s*|날\s*|나를\s*|나는\s*|내\s*(?:이름|닉네임|별명)은\s*)?(?:(?:이제(?:부터|는)?|앞으로(?:는)?|그냥|다시(?=\s))\s*)*(.+?)\s*(?:라고|으로|로)\s*(?:불러|부르|해\s*줘)\S*(?:\s*(?:줘|줄래|주라)\S*)?$/
const I_AM = /^(?:나는|난|저는|전|나|내\s*(?:이름|닉네임|별명)은?)\s*(.+?)(?:야|예요|에요|입니다)$/
const MY_NAME = /^내\s*(?:이름|닉네임|별명)은\s*(.+)$/
// "나는 저녁형이야" · "나는 학생이야"처럼 이름이 아닌 말
const NOT_A_NAME =
  /^(?:나|너|우리|누구|내|이거|그거|저거|여기|거기|아니|별로|그대로|진심|최고|꼴찌|바보|천재|처음|마지막|괜찮|지금|오늘|어제|[EI][NS][TF][JP])$|어떤|무슨|뭐|누구|얼마|언제|어디|왜|어때|(?:아침|점심|저녁|밤|새벽|낮|오전|오후|주말|평일|올빼미|종달새|외향|내향|활동|노력|집순이|꾸준)형$|(?:유형|타입|스타일|산책러|사람|학생|직장인|회사원|개발자|선생님|남자|여자|주인|집사|초보|고수|편|중|거|것|게|때|기분|상태|생각|마음|정도|때문|뿐)$|^\d+\s*(?:등|위|살|시|분|일|월|년|명|걸음|보|km|kg)?$/i

/** "콩콩이" → 부르는 이름. '이야 · 이라고'의 '이'는 앞 글자에 받침이 있을 때 뗀다. 앱 닉네임과 같으면 그대로 둔다("산책이") */
function nameFrom(body, appNick) {
  const raw = body.replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').replace(/\s+/g, ' ').trim()
  const cut = raw.endsWith('이') && endsClosed(raw.slice(0, -1)) ? raw.slice(0, -1).replace(/["'“”‘’]+$/, '').trim() : raw
  return same(raw, appNick) ? raw : cut
}

/** 이름을 알려 주는 말 → 답 { name: 새로 부를 이름 | null(앱 닉네임 그대로) }. 이름 이야기가 아니면 null */
function nameTalk(q, { appNick = null, mine = [] }) {
  const asking = /\?\s*$/.test(q)
  const t = bare(q)
  const call = CALL_ME.exec(t)
  const am = !call && !asking ? (I_AM.exec(t) ?? MY_NAME.exec(t)) : null
  const body = (call ?? am)?.[1]
  if (!body) return null
  // 붙여 쓴 "다시콩이로 불러줘": 앱 닉네임이나 전에 알려 준 이름 앞의 '다시'만 뗀다("다시마" 같은 이름은 그대로)
  const again = nameFrom(body.replace(/^다시/, ''), appNick)
  const name = [appNick, ...mine].some((x) => same(again, x)) ? again : nameFrom(body, appNick)
  const known = same(name, appNick)
  if (!known && (!/[\p{L}\p{N}]/u.test(name) || NOT_A_NAME.test(name))) return null
  // "나는 ○○야"는 이름이 아닌 말이 많아서 띄어 쓴 말은 받지 않는다(부탁한 이름과 앱 닉네임은 받는다)
  if (!known && am && /\s/.test(name)) return null
  if (known) return say(`알지, ${ya(appNick)}! 발소리만 들어도 알아.`, 'happy', { name: null })
  if ([...name].length > NAME_MAX) return say(`이름은 ${NAME_MAX}자까지만 외울 수 있어. 조금 짧게 알려 줘!`, 'neutral', { secret: true })
  return say(`반가워! 이제 그렇게 부를게, ${ya(name)}!`, 'happy', { name })
}

// ---- 가벼운 말 ---------------------------------------------------------------------------
// 띄어쓰기와 문장 부호를 뗀 글이 통째로 맞을 때만. 숫자는 말하지 않는다
const LIGHT = [
  [/^(?:ㅎㅇ+|안뇽|하잉|굿모닝|좋은아침(?:이야)?)$/, (hey) => `${hey}반가워! 꼬리가 먼저 흔들렸어.`],
  [/^(?:나)?왔어$/, (hey) => `${hey}어서 와! 현관에서 기다리고 있었어.`],
  [/^(?:지금|오늘)?(?:너|넌|너는)?(?:지금)?뭐(?:해|하니|하고있어|하는중이야|하고놀아)$/, () => '네 발소리 기다리고 있었지! 너는 뭐 해?'],
  [/^(?:나)?(?:너무|진짜|정말)?심심해$|^놀아줘$/, () => '나도 심심했어! 우리 나가서 한 바퀴 돌고 올까?'],
  [/^(?:너|넌|너는)?(?:나|날|나를|내가)?(?:얼마나)?(?:좋아해|좋아|사랑해|좋아하니|좋아하지)$/, (hey) => `${hey}당연하지! 같이 걸을 때가 세상에서 제일 좋아.`],
  [/^(?:이제|나)?(?:잘자|잘게|굿나잇|굿밤|자러갈게)$/, (hey) => `${hey}잘 자! 꿈에서도 같이 걷자.`, 'sleepy'],
  [/^(?:ㅋ+|ㅎㅎ+|하하+|헤헤+|히히+|푸하하+|크크+)$/, () => '헤헤, 웃으니까 나도 꼬리가 흔들려!'],
  [/^(?:ㅠ|ㅜ)+$|^(?:나)?(?:너무)?(?:슬퍼|우울해|속상해)$/, (hey) => `${hey}무슨 일 있어? 옆에 딱 붙어 있을게.`, 'calm'],
  [/^(?:나|나는|난)?(?:오늘)?(?:너무|정말|진짜)?(?:행복해|신나|신난다|기뻐|기분좋아|기분최고)$/, () => '나도 신나! 꼬리가 멈추질 않아.'],
  [/^(?:귀여워|귀엽다|예뻐|예쁘다|착하다|잘했어|최고야)$/, () => '헤헤, 더 쓰다듬어 줘!'],
  [/^미안(?:해)?$/, () => '괜찮아! 같이 걸으면 다 풀려.', 'calm'],
  [/^(?:나)?배고파$/, () => '나는 간식이라면 언제나 좋아!'],
  [/^(?:산책|걷기|걸으)?(?:하자|가자|나가자|같이걷자|걷자|하러가자|러가자|갈래|나갈래|할래)$/, () => '좋아! 현관에서 기다릴게.'],
  [/^(?:응|어|그래|네|넵|웅|ㅇㅇ|ㅇㅋ|오케이|좋아|아하|오|와|우와|대박|굿)$/, () => '좋아! 또 궁금한 게 있으면 물어봐.'],
  [/^(?:안녕히|나)?(?:잘있어|갈게|바이|빠이|다음에봐|또봐)$/, (hey) => `${hey}또 와! 여기서 기다릴게.`, 'calm'],
]
const HELP = /^(?:나좀)?(?:도와줘|도와줄래|도움말|사용법|헬프|help)$|뭐(?:를)?(?:물어볼수있|물어보면|물어봐|할수있|알려줄수있|알고있|알아$)|무엇을물어|어떻게(?:써|물어)|뭘(?:물어볼|물어봐|할수있|알려줄|알아$)/i

function lightTalk(q, { nick = null }) {
  const t = squeeze(q).replace(/[?!.,~…^]+/g, '')
  if (HELP.test(t)) return say('걸은 날, 같이 걸은 펫, 상장, 내 통계를 물어보면 돼. 이런 건 어때?', 'happy', { help: true })
  const hit = LIGHT.find(([re]) => re.test(t))
  return hit ? say(hit[1](nick ? `${ya(nick)}, ` : ''), hit[2] ?? 'happy', { light: true }) : null
}

// ---- 앞 대화에 이어지는 말 -------------------------------------------------------------------
const NEXT = /^(?:그럼|그러면|응|오|와|아)?(?:그?다음(?:은|날은|날|으로는|으로|엔|에는|사람은|사람|펫은|펫|친구는|친구|번은)?|또다른(?:날|사람|펫|곳)(?:은|도)?|다른(?:날|사람|펫|곳)(?:은|도)?|그리고)(?:누구야|뭐야|언제야|어디야|누구|언제|뭐|알려줘|있어)?$|^(?:또|더)(?:또)?(?:있어|있니|있나|있지|없어|없니|알려줘|보여줘|말해줘)?$/
const NEXT_DAY = /^(?:그럼|그러면)?그?다음날(?:은|엔|에는)?$/
const THAT_DAY = /그\s*날(?!씨)|그때/
const LIST_AWARDS = /^(?:그럼|그러면)?(?:뭐뭐|뭐|무엇|무슨|어떤|이름|전부|다)[^?]*(?:받았|있|알려|보여|상장|거|것|상)(?:어|니|지|줘|야|이야)*$/
const NTHS = ['', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열']
const LEAD = '^(?:그럼|그러면|그리고)?\\s*'

/** 앞 질문의 뼈대에 달 · 펫을 갈아 끼운 질문: "2026년 11월에 요피랑 며칠 걸었어?" */
function rebuild(memory, { scope = memory.scope, pet = memory.pet } = {}) {
  const year = scope?.year ? `${scope.year}년 ` : ''
  const when = scope?.months ? `${scope.months.map((x) => `${x.slice(0, 4)}년 ${Number(x.slice(5))}월`).join('이랑 ')}에 ` : scope?.mm ? `${year}${Number(scope.mm)}월에 ` : year ? `${scope.year}년에 ` : ''
  return `${when}${pet ? `${rang(pet.name)} ` : ''}${memory.ask}`
}

/** 받은 상장 이름들 */
function awardNames(awards) {
  const got = awards?.got ?? []
  if (!got.length) return null
  const latest = awards.latest
  return say(`${got.map((a) => a.name).join(', ')}. 이렇게 ${got.length}장이야!`, 'happy', {
    evidence: latest ? [{ date: latest.at, label: md(latest.at), note: latest.name }] : [],
    topic: { kind: 'award', date: latest?.at ?? null, listed: true },
  })
}

/** 이어지는 말 → { reply } | { q: 앞 대화를 채워 넣은 질문, keep?: 순위를 이어 간다 } | null */
function followUp(q, ctx, memory) {
  const { days, awards, pets } = ctx
  const t = squeeze(q).replace(/[?!.,~…]+/g, '')
  const ask = (text) => ({ reply: say(text, 'neutral', { back: true }) })

  // "두 번째로 많이 걸은 날은?"
  const ord = /(두|세|네|다섯|여섯|일곱|여덟|아홉|열|[2-9]|10)\s*번째(?:로)?\s*(?:많이|적게)/.exec(q)
  if (ord) {
    const first = askDiary(q.replace(/(?:두|세|네|다섯|여섯|일곱|여덟|아홉|열|\d+)\s*번째(?:로)?/, '제일'), ctx)
    const at = (NTHS.indexOf(ord[1]) > 0 ? NTHS.indexOf(ord[1]) : Number(ord[1]) - 1)
    if (first.topic?.rank) return { reply: nextInRank(first.topic, ctx, at) }
  }
  if (NEXT_DAY.test(t) && memory?.date && !memory.rank) return { q: `${dayWords(addDays(memory.date, 1))}은?` }
  if (NEXT.test(t)) {
    if (!memory) return ask('무엇의 다음 말이야? "제일 많이 걸은 날은?"처럼 먼저 물어봐 줘!')
    if (memory.rank) return { reply: nextInRank(memory, ctx) }
    if (memory.more) return { reply: moreDays(memory, ctx) }
    if (memory.kind === 'award') return { q: '다음 상장은 뭐야?' }
    if (memory.kind === 'stat' && ['mate', 'mates'].includes(memory.stat)) {
      if (!ctx.overview) return { q: '나랑 비슷한 사람 있어?' }
      return { reply: similarGroup(ctx.overview, memory.stat === 'mates') }
    }
    return { reply: say('방금 이야기는 그게 다야. 다른 것도 물어봐 줘!', 'neutral', { empty: true }) }
  }
  if (/상장|(?:^|\s)상(?:은|을)?\s/.test(q) ? /뭐뭐|무슨\s*상|어떤\s*상|이름|목록|다\s*알려|전부/.test(q) && !/다음|남았/.test(q) : LIST_AWARDS.test(t) && (memory?.kind === 'award' || /^(?:뭐뭐|무슨상|어떤상).*받았/.test(t))) {
    const reply = awardNames(awards)
    return reply ? { reply } : { q: '상장 몇 장 받았어?' }
  }
  if (THAT_DAY.test(q) && !findMonthDay(q)) {
    if (!memory?.date) return ask('어느 날 말이야? "6월 3일에 뭐 했어?"처럼 날짜를 말해 줘!')
    return { q: q.replace(/그\s*날(?!씨)(?:은|에는|엔|에|의)?|그때(?:는|엔)?/, `${dayWords(memory.date)}에 `).replace(/\s+/g, ' '), keep: true }
  }
  if (!memory) return null

  // 어느 해인지 되물은 뒤: "2025년"
  if (memory.kind === 'askYear') {
    const year = new RegExp(`${LEAD}(20\\d\\d)년?(?:은|에|에는|이야|거|도)?$`).exec(bare(q))?.[1]
    if (year) return { q: `${year}년 ${memory.q}` }
  }
  if (memory.ask) {
    // 달만 바꾼 말: "11월은?" · "지난달은?"
    const month = new RegExp(`${LEAD}(?:(20\\d\\d)년\\s*)?(\\d{1,2})월(?:달)?(?:은|는|엔|에는|에|도)?$`).exec(bare(q))
    if (month && Number(month[2]) >= 1 && Number(month[2]) <= 12) {
      const mm = month[2].padStart(2, '0')
      const same = memory.scope?.year
      const year = month[1] ?? (same && days.some((d) => d.date.startsWith(`${same}-${mm}`)) ? same : null)
      return { q: rebuild(memory, { scope: { year, mm } }) }
    }
  }
  // 펫만 바꾼 말: "요피는?"
  if (memory.kind === 'pet') {
    const who = new RegExp(`${LEAD}(.{1,14}?)(?:이?는|은|이?랑은?|하고는?|도)?$`).exec(bare(q))?.[1]
    const pet = petInText(q, days, pets) ?? [...(pets?.list ?? [])].find((p) => p.owned && p.name && p.name === who)
    const only = pet && squeeze(bare(q)).replace(/^(?:그럼|그러면|그리고)/, '').replace(squeeze(pet.name), '').match(/^(?:이?는|은|이?랑은?|하고는?|이?도|이?는요)?$/)
    if (only) return { q: rebuild(memory, { pet: { id: pet.id, name: pet.name } }), keep: false }
    if (!pet && who && /(?:은|는)$/.test(bare(q)) && !/\s/.test(who) && !findMonth(q) && !findMonthDay(q) && !findYear(q) && !relative(q, ctx.today) && !partAsked(q) && !placeAsked(q, days)) return { reply: STRANGER }
  }
  return null
}

// ---- 오늘 · 어제 · 이번 달 -------------------------------------------------------------------
const DAY_WORDS = [[/엊?그저께|엊?그제|그저깨/, -2, '그저께'], [/어제|어저께/, -1, '어제'], [/오늘(?!까지|부터)/, 0, '오늘']]
const MONTH_WORDS = [[/이번\s*달|이달/, 0, '이번 달'], [/지난\s*달|저번\s*달/, -1, '지난달']]
const dayWords = (iso) => `${iso.slice(0, 4)}년 ${md(iso)}`

/** 오늘 · 어제 · 그저께 · 이번 달 · 지난달 → { q: 실제 날짜로 바꾼 질문, word, date | month } | null */
function relative(q, today = kstToday()) {
  for (const [re, n, word] of DAY_WORDS) {
    if (!re.test(q)) continue
    const date = addDays(today, n)
    return { q: q.replace(re, `${dayWords(date)}에 `).replace(/에\s+(?:에는|에|은|는|엔|의)(?=\s|[?!.]|$)/, '에').replace(/\s+/g, ' ').trim(), word, date }
  }
  for (const [re, n, word] of MONTH_WORDS) {
    if (!re.test(q)) continue
    const [y, m] = today.split('-').map(Number)
    const month = new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7)
    return { q: q.replace(re, `${month.slice(0, 4)}년 ${Number(month.slice(5))}월`), word, month }
  }
  return null
}

/** 실제 날짜로 답한다. 그날 · 그달 기록이 없으면 없다고 하고 전체 합계로 넘어가지 않는다. 화면에는 물어본 말("오늘은")로 돌려준다 */
function relativeAnswer(rel, ctx) {
  const { days } = ctx
  if (rel.date ? !days.some((d) => d.date === rel.date) : !days.some((d) => d.date.startsWith(rel.month))) {
    const last = days.at(-1)
    const what = rel.date ? `${rel.word}(${md(rel.date)}) 기록은 아직 일기에 없어.` : `${rel.word}(${Number(rel.month.slice(5))}월) 기록은 일기에 없어.`
    return say(`${what} 제일 최근 일기는 ${md(last.date)}이야.`, 'neutral', { empty: true, asked: rel.q, evidence: [{ date: last.date, label: md(last.date), note: '최근 일기' }] })
  }
  // 달만 말했으면("지난달엔?") 그달에 얼마나 걸었는지
  const q = rel.month && /월(?:은|는|엔|에는|에|도)?\s*[?!.]*$/.test(rel.q) ? `${rel.q.replace(/(?:은|는|엔|에는|에|도)?\s*[?!.]*$/, '')}에 얼마나 걸었어?` : rel.q
  const rule = askDiary(q, ctx)
  const lead = rel.date ? new RegExp(`${md(rel.date)}\\(.\\)(?:에는|은)`) : new RegExp(`(?:${rel.month.slice(0, 4)}년 )?${Number(rel.month.slice(5))}월(?:엔|에는)`)
  const answer = rule.answer.replace(lead, rel.date ? `${rel.word}는`.replace('오늘는', '오늘은') : `${rel.word}에는`)
  return { ...rule, answer, asked: q }
}

// ---- 묻고 답하기 ---------------------------------------------------------------------------
/** "하루야, 제일 많이 걸은 날은?"에서 답하는 펫을 부르는 말을 뗀다 */
function dropCall(q, hero) {
  const call = ya(hero.name)
  if (!q.startsWith(call)) return q
  const rest = q.slice(call.length)
  return /^[\s,!~?.]|^$/.test(rest) ? rest.replace(/^[\s,!~?.]+/, '') : q
}

/**
 * 질문 → lib/statAsk.js askDiary와 같은 답 + { memory: 다음 말을 풀 때 쓸 앞 대화, name?: 새로 부를 이름(null이면 앱 닉네임),
 *   secret?: 질문에 외우지 않은 이름이나 다른 산책러의 닉네임이 있다(AI로 보내지 않는다), walker?: 닉네임 비교를 서버에 물을 말(답은 못 받았을 때의 말. lib/mateAsk.js),
 *   light?: 기록과 상관없는 가벼운 말, follow?: 앞 이야기에 이어서 푼 말, asked?: 날짜 · 앞 대화를 채워 넣은 질문 }
 * ctx: askDiary의 ctx + { appNick(앱 닉네임), nick(지금 부르는 이름), mine(로그인 이름, 전에 알려 준 이름들) }
 */
export function converse(question, ctx, memory = null) {
  const hero = ctx.hero ?? MOCHI_HERO
  const raw = String(question ?? '').trim()
  const done = (reply, keep = false) => {
    // 가벼운 말 · 못 알아들은 말은 앞 대화를 지우지 않는다. "그날…"은 앞의 순위를 이어 간다
    const topic = reply.topic ? (keep && memory?.rank && reply.topic.date === memory.date ? { ...memory, date: reply.topic.date } : reply.topic) : memory
    return { ...reply, memory: topic }
  }
  if (!raw || !ctx.days?.length || !ctx.review) return done(askDiary(raw, ctx))
  const q = dropCall(raw, hero)
  if (!q) return done(say(`응${ctx.nick ? `, ${ya(ctx.nick)}` : ''}! 나 여기 있어.`, 'happy', { light: true }))
  const light = nameTalk(q, ctx) ?? lightTalk(q, ctx)
  if (light) return done(light)
  const walker = walkerAsk(q, ctx, memory)
  if (walker) return done({ ...(walker.ask ? { ...WALKER_FAILED, walker: walker.ask } : walker.me ? WALKER_ME : WALKER_SECRET), secret: true, topic: { kind: 'walker', date: null } })
  if (NO_RECORD.test(q)) return done(askDiary(q, ctx))
  const follow = followUp(q, ctx, memory)
  if (follow?.reply) return done({ ...follow.reply, follow: true })
  if (follow?.q) return done({ asked: follow.q, ...askDiary(follow.q, ctx), follow: true }, follow.keep)
  // "이번 달이랑 지난달 합치면?": 달을 두 개 이상 말했으면 모두 실제 달로 바꿔 한 번에 답한다
  const months = monthsAsked(q, ctx.days, ctx.today ?? kstToday())
  if (months.length > 1 && /이번\s*달|이달|지난\s*달|저번\s*달/.test(q)) {
    const asked = `${months.map((x) => `${x.slice(0, 4)}년 ${Number(x.slice(5))}월`).join('이랑 ')} ${q.replace(/(?:이번|지난|저번)\s*달|이달|\d+월/g, ' ').replace(/^(?:\s*(?:이?랑|하고|과|와|,|은|는|을|를|에|부터|까지)(?=\s|$))+/, '').trim()}`
    return done({ asked, ...askDiary(asked, ctx) })
  }
  const rel = relative(q, ctx.today)
  if (rel) {
    // "지난달은?"은 앞 질문을 그달로 다시 묻는다
    const only = rel.month && memory?.ask && /^(?:그럼\s*|그러면\s*)?(?:이번\s*달|이달|지난\s*달|저번\s*달)(?:은|는|엔|에는|에|도)?$/.test(bare(q))
    if (only) rel.q = rebuild(memory, { scope: { year: rel.month.slice(0, 4), mm: rel.month.slice(5) } })
    return done({ ...relativeAnswer(rel, ctx), ...(only ? { follow: true } : {}) })
  }
  return done(askDiary(q, ctx))
}

// ---- 보여 줄 질문 고르기 ----------------------------------------------------------------------
/** 물어보면 답이 나오는 질문인지. 통계를 아직 받는 중이면 답이 나올 것으로 본다 */
export function answers(q, ctx, memory = null) {
  const r = converse(q, ctx, memory)
  if (r.needsOverview && ['idle', 'loading'].includes(ctx.overviewState)) return true
  return !r.unclear && !r.empty && !r.back && !r.answer.includes(DUNNO)
}

/** 추천 질문 { about: 나에 대해, diary: 우리 일기에서 }: 답이 나오는 것만 */
export function starters(ctx) {
  if (!ctx.days?.length || !ctx.review) return { about: [], diary: [] }
  return { about: ABOUT_ME.filter((q) => answers(q, ctx)), diary: suggestionsFor(ctx).filter((q) => answers(q, ctx)) }
}

const pairs = (s) => {
  const t = squeeze(s).replace(/[?!.,~]/g, '')
  return new Set(Array.from({ length: Math.max(0, t.length - 1) }, (_, i) => t.slice(i, i + 2)))
}
/** 못 알아들었을 때 보여 줄 비슷한 질문: 겹치는 글자가 많은 순. pool: starters 결과 */
export function similarQuestions(q, { about, diary }, n = 3) {
  const mine = pairs(q)
  // 겹치는 것이 없으면 두 묶음에서 번갈아
  const pool = Array.from({ length: Math.max(about.length, diary.length) }, (_, i) => [diary[i], about[i]]).flat().filter(Boolean)
  const score = new Map(pool.map((x) => [x, [...pairs(x)].filter((p) => mine.has(p)).length]))
  return [...new Set(pool)].sort((a, b) => score.get(b) - score.get(a)).slice(0, n)
}

const petName = (ctx, not) => (ctx.review?.pets ?? []).find((p) => p.id !== not)?.name
/** 같은 펫을 더 묻는 말. 답하는 펫이면 "너랑 · 우리"로 */
function petAsks({ pet, ask }, hero) {
  const me = pet.id === hero.id
  if (ask.includes('처음')) return [me ? '너랑 얼마나 걸었어?' : `${rang(pet.name)} 며칠 걸었어?`]
  return [me ? '우리 언제 처음 만났어?' : `${rang(pet.name)} 언제 처음 걸었어?`]
}
/** 답 아래에 보여 줄 이어지는 질문 */
function nextCandidates(memory, ctx) {
  const same = ['그날 누구랑 걸었어?', '그날 몇 시에 걸었어?']
  const other = petName(ctx, memory?.pet?.id)
  switch (memory?.kind) {
    case 'most':
    case 'least':
      return ['그다음은?', ...same]
    case 'pets':
      return ['그다음은?', '내 펫 누구누구 있어?']
    case 'pet':
      return [other && `${neun(other)}?`, ...petAsks(memory, ctx.hero ?? MOCHI_HERO)]
    case 'day':
      return memory.full ? ['다음 날은?', '제일 많이 걸은 날은?'] : [...same, '제일 많이 걸은 날은?']
    case 'place':
    case 'trips':
    case 'places':
    case 'happy':
      return ['또 있어?', '제일 멀리 간 곳은?', '제일 많이 걸은 날은?']
    case 'far':
      return ['그날 누구랑 걸었어?', '여행 간 날 알려 줘']
    case 'award':
      return [memory.listed ? null : '뭐뭐 받았어?', '다음 상장은 뭐야?', '그날 누구랑 걸었어?']
    case 'mypets':
      return ['누구랑 제일 많이 걸었어?', '우리 언제 처음 만났어?']
    case 'total':
    case 'km':
    case 'count':
    case 'weekend': {
      const mm = memory.scope?.mm
      const before = mm && mm !== '01' ? `${Number(mm) - 1}월은?` : null
      return [before, '제일 많이 걸은 날은?', '누구랑 제일 많이 걸었어?', '하루에 얼마나 걸어?']
    }
    case 'walker':
      return ['나랑 비슷한 사람 있어?', '나 잘 걷고 있어?']
    case 'stat':
      return {
        mate: ['다음은?', '나 잘 걷고 있어?'],
        mates: ['나 잘 걷고 있어?', '나는 어떤 산책러야?'],
        type: ['나 잘 걷고 있어?', '몇 시에 제일 많이 걸어?'],
        peer: ['요즘 걸음이 늘었어?', '나랑 비슷한 사람 있어?'],
        change: ['지난주엔 얼마나 걸었어?', '나 잘 걷고 있어?'],
        hour: ['밤에도 걸어?', '주말에 더 많이 걸어?'],
        part: ['몇 시에 제일 많이 걸어?', '주말에 더 많이 걸어?'],
        average: ['나 잘 걷고 있어?', '만 보 넘긴 날은 며칠이야?'],
        tenk: ['제일 많이 걸은 날은?', '하루에 얼마나 걸어?'],
        streak: ['일주일 개근상은 언제 받았어?', '하루에 얼마나 걸어?'],
        week: ['요즘 걸음이 늘었어?', '무슨 요일에 제일 많이 걸어?'],
        weekday: ['주말에 더 많이 걸어?', '몇 시에 제일 많이 걸어?'],
        weekend: ['무슨 요일에 제일 많이 걸어?', '하루에 얼마나 걸어?'],
      }[memory.stat]
    default:
      return []
  }
}

/** 답 아래의 이어지는 질문 n개: 방금 한 질문은 빼고, 물으면 답이 나오는 것만 */
export function nextQuestions(memory, ctx, asked = [], n = 2) {
  const skip = new Set(asked.map((q) => squeeze(q).replace(/[?!.]/g, '')))
  // "오늘 누구랑 걸었어?" 다음에 "그날 누구랑 걸었어?"를 권하지 않는다
  const again = (q) => THAT_DAY.test(q) && asked.some((x) => ['누구', '몇 시'].some((w) => q.includes(w) && squeeze(x).includes(squeeze(w)) && !/제일|가장/.test(x)))
  const out = []
  for (const q of [...(nextCandidates(memory, ctx) ?? []), '제일 많이 걸은 날은?', '나는 어떤 산책러야?', '누구랑 제일 많이 걸었어?', '다 합치면 얼마나 걸었어?']) {
    if (out.length >= n) break
    if (q && !out.includes(q) && !again(q) && !skip.has(squeeze(q).replace(/[?!.]/g, '')) && answers(q, ctx, memory)) out.push(q)
  }
  return out
}
