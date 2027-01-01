// 내 펫에게 묻기에서 다른 산책러의 닉네임을 대고 묻는 말: "나랑 ○○이랑 얼마나 닮았어?" · "○○라는 친구랑은?"
// 닉네임은 AI로 보내지 않는다. 앱의 묻기(POST /api/me/ask/, backend/insight/services/mate.py)가 AI 없이 견준 값(비슷한 정도 %)만 받아 펫의 말로 옮긴다.
// 닉네임인지는 서버와 같은 규칙(demo/mate.js, docs/contract/mate-cases.json)으로 보고, 일기에만 있는 펫 · 장소 · 상장 이름과 내 이름은 여기서 거른다.
import { ASKS, PRIVATE, REFUSALS, mateNames } from '../demo/mate.js'
import { hideName } from './nameTags.js'
import { petInText, placeAsked } from './petAsk.js'

const squeeze = (s) => String(s ?? '').replace(/\s+/g, '').toLowerCase()
const bare = (s) => String(s).replace(/[\s?!.,~…]+$/, '').trim()
const TAIL = '(?:이랑|랑|하고|과|와|보다|은|는|이|가|도|의|을|를){0,3}'

// 사람을 가리키는 말. "○○라는 친구"는 펫을 말할 때도 쓴다
const PERSON = new RegExp(
  `(?:라는|라고\\s*하는)\\s*(?:닉네임|사람|분|유저|이용자|산책러)|닉네임(?:이|은)?\\s+\\S.*?(?:인|이란)\\s*(?:사람|분|유저|이용자|산책러|친구|애)|(?<=\\S\\s?)(?<!부모|선생|주인|손|고객|사장)님${TAIL}(?=[\\s?!.,~]|$)`,
)
const FRIEND = /(?:라는|라고\s*하는)\s*(?:이름|친구|애)|이름(?:이|은)?\s+\S.*?(?:인|이란)\s*(?:사람|분|친구|애)/
const WITH_ME = /(?:^|\s)(?:나|저|내)(?:랑|하고|와)/
const NOUN_END = /(?:랑|하고|과|와|은|는|도)(?:요)?$/ // "○○이랑은?" · "○○는?"처럼 이름만 바꾼 짧은 말
const STEPS = /걸[었어음은]|걷/
const CROWD = /또래|사람|남들|평균|산책러|다른|친구|누구|누가|이용자|유저|소울|메이트/
// 산책러의 닉네임으로 보지 않는 말. 뒤의 것은 '나랑'이 없을 때만
const NEVER = new RegExp(`^(?:너|네|넌|너희|펫|반려\\S*|강아지|고양이|개|동물|상|상장|유형|성격|기분|그|그애|그분|걔|얘|쟤|이름)${TAIL}$`)
const ME = new RegExp(`^(?:나|내|저|제)${TAIL}$`)
const DIARY_WORD = new RegExp(`(?:날|때|곳|여행|상장|기록|일기)${TAIL}$`)
const THEY = /^(?:그럼\s*|그러면\s*)?(?:그\s*(?:사람|친구|분|애|산책러)|걔|얘|쟤)(?:은|는|이|가|보다|의|도|랑)?(?=\s|$|[?!.])/

/** 질문 속 내 이름을 '나'로 바꾼다: "콩콩이랑 두부는 닮았어?" → "나랑 두부는 닮았어?" */
function asMe(q, names) {
  const s = [...names].sort((a, b) => b.length - a.length).reduce((t, n) => hideName(t, n, 'nick'), q)
  return s
    .replace(/\{nick\}\s*(?:이?랑|하고|[와과])(은|는|도)?/g, '나랑$1 ')
    .replace(/\{nick\}\s*(?:이(?=[는가도의]))?(?:은|는|이|가|도|의|을|를)?(?![가-힣])/g, '나는')
    .replace(/\{nick\}/g, '나 ')
    .replace(/(^|\s)(?:나|저|내)랑\S*\s+(?=(?:나|저|내)랑)/g, '$1') // "나랑 콩콩이랑"은 나 하나
}

/**
 * 다른 산책러를 묻는 말이면 { ask: 서버에 물을 말 } | { me: true(내 이름을 댔다) } | { secret: true(남의 걸음 · 남들끼리 견주는 말) }, 아니면 null
 * ctx: lib/askTalk.js converse의 ctx + { mine: [내 이름들: 로그인 이름, 묻기에서 알려 준 이름] }
 */
export function walkerAsk(q, ctx, memory = null) {
  const { days = [], pets = null, awards = null, overview = null } = ctx
  const petNames = new Set([...(pets?.list ?? []).filter((p) => p.owned && p.name).map((p) => p.name), ...days.filter((d) => d.pet && !d.pet.assumed).map((d) => d.pet.name), ctx.hero?.name].filter(Boolean).map(squeeze))
  const mine = [...new Set([ctx.nick, ctx.appNick, ...(ctx.mine ?? [])])].filter((n) => n && !petNames.has(squeeze(n)))
  const t = asMe(q, mine)
  const person = PERSON.test(t) || (FRIEND.test(t) && !petInText(t, days, pets))
  const after = memory?.kind === 'walker' || (memory?.kind === 'stat' && ['mate', 'mates'].includes(memory.stat))
  const short = NOUN_END.test(bare(t)) && !STEPS.test(t)
  if (memory?.kind === 'walker' && THEY.test(t)) return { secret: true }

  let ask = t
  let names = mateNames(t)
  if (!Array.isArray(names) && short && (person || after)) {
    const more = `${bare(t)} 비슷해?`
    const got = mateNames(more)
    if (Array.isArray(got) && got.length) [ask, names] = [more, got]
    else if (t !== q && got === null) return { me: true }
  }
  if (Array.isArray(names) && names.length && names.every((n) => ME.test(n))) names = null
  if (Array.isArray(names)) {
    if (!names.length) return null // "나랑 제일 비슷한 사람은?"은 내 통계로 답한다
    if (!person && names.some((n) => NEVER.test(n) || petNames.has(squeeze(n)))) return null
    if (!person && !WITH_ME.test(t) && (names.some((n) => DIARY_WORD.test(n)) || awardIn(t, awards) || placeAsked(t, days))) return null
    // 소울메이트와 닮은 까닭은 통계에 있다(닉네임은 이름표로 바꿔 보낸다)
    const mate = overview?.soulmate?.nickname
    if (mate && names.some((n) => squeeze(n) === squeeze(mate)) && /왜|이유|뭐가|어디가|어떤\s*점/.test(t)) return null
    return { ask }
  }
  if (names === PRIVATE) {
    if (person) return { secret: true }
    const words = t.split(/\s+/).map(bare)
    const diary = petInText(t, days, pets) || placeAsked(t, days) || awardIn(t, awards) || words.some((x) => NEVER.test(x) || DIARY_WORD.test(x))
    return !diary && /얼마나|몇|보다|많이|적게|비슷|닮|비교/.test(t) && !/걸(?:으면|어야|으려면|을수록)/.test(t) ? { secret: true } : null
  }
  // "콩콩이랑 얼마나 닮았어?"에서 콩콩이 나다
  return t !== q && WITH_ME.test(t) && ASKS.test(t) && !CROWD.test(t) ? { me: true } : null
}
const awardIn = (t, awards) => [...(awards?.got ?? []), ...(awards?.wait ?? [])].some((a) => a.name && squeeze(t).includes(squeeze(a.name)))

// ---- 펫의 말 -----------------------------------------------------------------------------
const say = (answer, expression = 'neutral', more = {}) => ({ answer, expression, evidence: [], local: true, empty: true, ...more })
export const WALKER_ME = say('그건 너잖아! 다른 산책러 닉네임으로 물어보면 얼마나 닮았는지 알려 줄게.', 'happy')
export const WALKER_SECRET = say('다른 산책러가 얼마나 걸었는지는 나도 몰라. "나랑 ○○이랑 얼마나 닮았어?"처럼 닉네임으로 물으면 닮은 정도만 알려 줄 수 있어!')
export const WALKER_FAILED = say('지금은 그 닉네임을 찾아보지 못했어. 조금 있다가 다시 물어봐 줘!')
const REPLIES = {
  few: '비교하려면 네 기록이 조금 더 있어야 해. 최근 4주에 7일 이상 걸으면 다음 날부터 알려 줄게!',
  me: WALKER_ME.answer,
  many: '같은 닉네임을 쓰는 산책러가 여럿이라 누구인지 모르겠어.',
  none: '그 닉네임은 비교할 수 있는 산책러 중에 없어. 앱 전체 랭킹에 참여하고 최근 4주에 7일 이상 걸은 사람만 알 수 있거든!',
  [PRIVATE]: WALKER_SECRET.answer,
}

/** 서버의 답(/api/me/ask/) → 펫의 말 { answer, expression, note?(비교 막대), … }. 닉네임 비교의 답이 아니면 못 찾았다고 한다 */
export function walkerReply(res) {
  const f = res?.facts
  const name = /^(.+) 님과 비슷한 정도$/.exec(f?.label ?? '')?.[1]
  if (name && typeof f.value === 'number') {
    const said = String(res.answer ?? '')
    const [, parts, week] = /시간대는 (\d+)%, 요일은 (\d+)%/.exec(said) ?? []
    const lead = said.startsWith('내 걸음 소울메이트') ? `${name} 님이 나랑 제일 닮은 산책러야! 걷는 모습이 ${f.value}% 닮았어.` : `${name} 님이랑은 ${f.value}%${f.value >= 80 ? '나 닮았어!' : ' 닮았어.'}`
    const bars = (f.bars?.length ? f.bars : [{ label: name, value: f.value, strong: true }]).map((b) => ({ label: b.label, value: b.value, on: Boolean(b.strong) }))
    return {
      answer: `${lead}${parts ? ` 걷는 시간대는 ${parts}%, 요일은 ${week}% 비슷해.` : ''}`,
      expression: 'happy',
      evidence: [],
      local: true,
      stat: true,
      empty: false,
      note: { caption: '나와 비슷한 정도', unit: '%', bars },
    }
  }
  const state = Object.keys(REFUSALS).find((k) => REFUSALS[k] === res?.answer)
  return state ? say(REPLIES[state], state === 'me' ? 'happy' : 'neutral') : WALKER_FAILED
}
