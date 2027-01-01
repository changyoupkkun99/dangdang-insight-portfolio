// 지금 화면을 보는 사람: 로그인한 사용자의 uid, 예시로 둘러보는 중이면 'demo', 아니면 null.
import { computed } from 'vue'
import { auth } from '../lib/auth.js'
import { demo } from '../lib/demo.js'

export function useViewer() {
  return computed(() => (demo.on ? 'demo' : auth.user?.uid ?? null))
}
