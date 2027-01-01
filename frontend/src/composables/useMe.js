// 로그인한 사용자 정보(GET /api/me/)를 화면끼리 나눠 쓴다. 사용자가 바뀌거나 로그아웃하면 비운다.
import { shallowRef } from 'vue'
import { getMe } from '../api/index.js'
import { toApiError } from '../api/client.js'

const me = shallowRef(null)
const error = shallowRef(null)
let pending = null
let forUid = null

/** uid가 바뀌었거나 아직 없으면 다시 부른다. */
export function loadMe(uid, { force = false } = {}) {
  if (!uid) return Promise.resolve(null)
  if (!force && forUid === uid && (me.value || pending)) return pending ?? Promise.resolve(me.value)
  if (forUid !== uid) {
    me.value = null
    error.value = null
  }
  forUid = uid
  const p = getMe()
    .then((data) => {
      if (forUid === uid && pending === p) me.value = data
      return data
    })
    .catch((e) => {
      if (forUid === uid && pending === p) error.value = toApiError(e)
      return null
    })
    .finally(() => {
      if (pending === p) pending = null
    })
  pending = p
  return p
}

/** 남은 AI 횟수만 바꾼다(요약을 만든 뒤). */
export function setAiRemaining(n) {
  if (me.value && typeof n === 'number') me.value = { ...me.value, ai_remaining: n }
}

export function clearMe() {
  me.value = null
  error.value = null
  pending = null
  forUid = null
}

export function useMe() {
  return { me, error }
}
