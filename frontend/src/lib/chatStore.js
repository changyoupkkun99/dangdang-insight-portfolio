// AI 채팅의 대화. 브라우저 메모리에만 둔다: 기록 검색에 다녀와도 남고, 새로고침 · 로그아웃 · 계정이 바뀌면 지워진다.
// 내 펫에게 묻기(산책 일기)의 대화는 lib/askStore.js 에 따로 있다.
import { ref, watch } from 'vue'
import { auth } from './auth.js'
import { demo } from './demo.js'

const MAX = 30 // 서버가 되짚는 질문 수(views.HISTORY_MAX)와 같다
const turns = ref([]) // [{ id, question, pending, data, error }]
let lastId = 0

export function newChat() {
  turns.value = []
}

/** 질문을 넣고 그 자리를 돌려준다 */
function addTurn(question) {
  turns.value = [...turns.value, { id: ++lastId, question, pending: true, slow: false, data: null, error: null }].slice(-MAX)
  return turns.value.at(-1)
}

/** turn 앞에서 주고받은 말들 [{ q, a }]. 서버는 이것으로 이어 묻는 말을 알아듣는다 */
function before(turn) {
  const i = turns.value.findIndex((t) => t.id === turn.id)
  return turns.value.slice(0, i < 0 ? undefined : i).filter((t) => t.data).map((t) => ({ q: t.question, a: t.data.answer ?? '' }))
}

watch(() => `${auth.user?.uid ?? ''}|${demo.on}`, newChat, { flush: 'sync' })

export const useChat = () => ({ turns, addTurn, before })
