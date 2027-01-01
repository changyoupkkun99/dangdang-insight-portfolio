// 내 펫에게 묻기의 대화. 브라우저 메모리에만 둔다(서버 DB · 로그 · localStorage에 저장하지 않는다).
// 파일 없이 보기와 파일 보기를 오가거나 다른 메뉴에 다녀와도 남고, 새로고침 · 로그아웃 · 계정이 바뀌면 지워진다.
import { ref, watch } from 'vue'
import { auth } from './auth.js'
import { demo } from './demo.js'

const messages = ref([]) // [{ id, role: 'me' | 'pet', text, … }] (components/diary/AskPages.vue). AI에는 최근 6번의 말을 이름표로 바꿔 보낸다(lib/askNotes.js)
const memory = ref(null) // 마지막 답의 주제 · 순위 · 날짜 · 펫 · 달(lib/askTalk.js)
const called = ref(null) // "○○이라고 불러줘"로 알려 준 이름
const told = new Set() // 지금까지 알려 준 이름 모두(앞 대화를 AI로 보낼 때 옛 이름도 가린다)
let talk = 0 // 대화를 지울 때마다 올린다: 지운 뒤 늦게 온 답을 버린다
let lastId = 0

export function forgetTalk() {
  talk += 1
  messages.value = []
  memory.value = null
  called.value = null
  told.clear()
}

/** 새로 부를 이름을 외운다. null이면 앱 닉네임으로 돌아간다 */
function callMe(name) {
  called.value = name
  if (name) told.add(name)
}

// 로그인한 사람이 바뀌거나 예시로 둘러보기를 켜고 끄면 남의 대화가 보이지 않게 바로 지운다
watch(() => `${auth.user?.uid ?? ''}|${demo.on}`, forgetTalk, { flush: 'sync' })

/** 질문과 답을 넣는다 → { patch(값): 그 답을 고친다(그 사이 대화를 지웠으면 아무것도 하지 않는다), isLast(): 아직 마지막 답인지 } */
function addTurn(question, answer) {
  const id = ++lastId
  const mine = talk
  messages.value = [...messages.value, { role: 'me', text: question, of: id }, { id, role: 'pet', evidence: [], ...answer }]
  const turn = {
    patch(value) {
      if (mine !== talk) return
      const { secret, place } = { ...messages.value.find((m) => m.id === id), ...value } // 질문도 답과 같은 표시를 단다
      messages.value = messages.value.map((m) => (m.id === id ? { ...m, ...value } : m.of === id ? { ...m, secret, place } : m))
    },
    isLast: () => mine === talk && messages.value.at(-1)?.id === id,
  }
  turn.patch({})
  return turn
}

export const useTalk = () => ({ messages, memory, called, told, callMe, addTurn })
