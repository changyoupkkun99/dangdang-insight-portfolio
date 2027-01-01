// 예시로 둘러보기를 켰는가. 탭을 닫으면 끝난다. 켜져 있는 동안 개인 API(/me/…)는 서버로 가지 않는다.
import { reactive, readonly } from 'vue'
import { STATIC_DEMO } from './site.js'

const KEY = 'insight-demo'
const store = {
  get() {
    try {
      return window.sessionStorage.getItem(KEY) === '1'
    } catch {
      return false
    }
  },
  set(on) {
    try {
      if (on) window.sessionStorage.setItem(KEY, '1')
      else window.sessionStorage.removeItem(KEY)
    } catch {
      /* 저장할 수 없는 창에서는 새로 고치면 끝난다 */
    }
  },
}
const state = reactive({ on: STATIC_DEMO || store.get() }) // 체험판에서는 늘 켜져 있다
export const demo = readonly(state)

export function setDemo(on) {
  state.on = STATIC_DEMO || Boolean(on)
  store.set(state.on)
}
