// 이름표: 닉네임과 소울메이트 닉네임은 AI로 보내지 않는다. 보낼 글에서는 {nick} · {mate}로 바꾸고,
// AI가 {nick아} · {nick이랑} · {mate} · {d1}(날짜) · {m1}(달)로 쓴 답을 브라우저가 조사에 맞춰 되돌린다.
import { rang } from './diary.js'
import { COMMON_NAME } from './petAsk.js'

const closed = (word) => rang(word) === `${word}이랑` // 마지막 글자에 받침이 있는지
const TAILS = '이랑|이야|이가|이는|아|야|은|는|이|가|을|를|과|와|랑'
/** 낱말 뒤의 조사를 받침에 맞춘다. call이면 '아 · 야'를 부르는 말로 본다("콩콩아"), 아니면 "8월 29일이야" */
function tailFor(word, tail, call) {
  const b = closed(word)
  switch (tail) {
    case '은': case '는': return b ? '은' : '는'
    case '이': case '가': return b ? '이' : '가'
    case '을': case '를': return b ? '을' : '를'
    case '과': case '와': return b ? '과' : '와'
    case '이랑': case '랑': return b ? '이랑' : '랑'
    case '아': case '야': return call ? (b ? '아' : '야') : b ? '이야' : '야'
    default: return b || !tail.startsWith('이') ? tail : tail.slice(1) // 이야 · 이가 · 이잖아 · 의 · 한테
  }
}

const TAG_RE = new RegExp(`\\{\\s*(d\\d{1,2}|m\\d{1,2}|nick|mate)([가-힣]{0,5})\\s*\\}(\\s*님)?(?:(${TAILS})(?![가-힣])|(였|예요))?`, 'g')

/** 부르는 말이 설 자리인지: 문장의 첫머리이거나, 바로 뒤가 문장부호 또는 글의 끝("나는 {nick아} 옆에서"는 아니다) */
const isCall = (before, after) => /(?:^|[.!?~…])\s*$/.test(before) || /^\s*(?:[,!?.~…]|$)/.test(after)

/**
 * AI가 쓴 글의 이름표를 화면에 보일 말로 바꾼다. word(이름표) → 바꿀 말 | null(없으면 날짜는 "그날 · 그달", 이름은 지운다)
 * names: { nick, mate }
 */
export function fillTags(text, word, { nick = null, mate = null } = {}) {
  const out = String(text ?? '').replace(TAG_RE, (hit, tag, inner, sir, outer, verb, at, all) => {
    const person = tag === 'nick' || tag === 'mate'
    const name = tag === 'nick' ? nick : tag === 'mate' ? mate && `${mate} 님` : (word(tag) ?? (tag[0] === 'd' ? '그날' : '그달'))
    if (!name) return ''
    const full = tag === 'nick' && sir ? `${name} 님` : name
    const tail = outer ?? inner
    if (verb) return `${full}${closed(full) ? (verb === '였' ? '이었' : '이에요') : verb}`
    // 문장 중간에서 부르지 않고 쓴 "아 · 야"는 떼고 이름만 넣는다
    if (tag === 'nick' && /^[아야]$/.test(tail) && !isCall(all.slice(0, at), all.slice(at + hit.length))) return full
    return `${full}${tail && tailFor(full, tail, person)}`
  })
  return out.replace(/\{[^{}]*\}/g, '').replace(/\s+/g, ' ').replace(/^[\s,!]+/, '').replace(/\s+([,!?.])/g, '$1').trim()
}

const escapeRe = (c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/**
 * 보낼 글에서 이름을 이름표로 바꾼다. 띄어 쓰거나 대소문자가 달라도 찾고, 뒤의 '님'도 같이 바꾼다.
 * '하루 · 산책'처럼 평범한 낱말과 같은 이름은 사람을 부르거나 가리킬 때만("하루에 얼마나 걸어?"의 하루는 그대로 둔다).
 */
export function hideName(text, name, tag) {
  const chars = [...String(name ?? '').replace(/\s+/g, '')].map(escapeRe)
  const s = String(text ?? '')
  if (!chars.length) return s
  const body = chars.join('\\s*')
  const plain = chars.length === 1 || COMMON_NAME.includes(String(name).replace(/\s+/g, ''))
  if (plain) return s.replace(new RegExp(`(?<![가-힣A-Za-z0-9])${body}(?:\\s*님|(?=(?:아|야|이야|이랑|랑|이라고|라고|이는|이가)(?![가-힣])))`, 'gi'), `{${tag}}`)
  return s.replace(new RegExp(`${body}(?:\\s*님)?`, 'gi'), `{${tag}}`)
}
