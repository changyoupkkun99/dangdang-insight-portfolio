// 하늘: 사이트의 하늘과 포인트 색은 그 사람이 가장 많이 걷는 시간대를 따른다(아침·낮·저녁·밤).
// 아직 모를 때(로그인 전)는 앱처럼 지금 시각의 하늘을 쓴다. 고른 하늘은 탭을 닫을 때까지만 기억한다.
import { reactive, readonly } from 'vue'

const KEY = 'insight-sky'
const OF_PART = { 새벽: 'night', 아침: 'morning', 낮: 'day', 저녁: 'evening', 밤: 'night' }
const NAMES = ['morning', 'day', 'evening', 'night']

/** 시각(0~23) → 하늘. 앱의 하늘과 같은 때에 바뀐다. */
export const skyAt = (hour) => (hour >= 5 && hour < 10 ? 'morning' : hour >= 10 && hour < 17 ? 'day' : hour >= 17 && hour < 20 ? 'evening' : 'night')

function saved() {
  try {
    const v = window.sessionStorage.getItem(KEY)
    return NAMES.includes(v) ? v : null
  } catch {
    return null
  }
}
function save(name) {
  try {
    if (name) window.sessionStorage.setItem(KEY, name)
    else window.sessionStorage.removeItem(KEY)
  } catch {
    /* 저장할 수 없는 창에서는 새로 고치면 지금 시각의 하늘로 돌아간다 */
  }
}

const state = reactive({ name: 'day' })
export const sky = readonly(state)

function paint(name) {
  state.name = name
  if (typeof document === 'undefined') return
  document.documentElement.dataset.sky = name
  // 휴대폰 주소창도 하늘색으로 잇는다
  const top = getComputedStyle(document.documentElement).getPropertyValue('--sky-top').trim()
  if (top) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', top)
}

/** 앱을 켤 때 한 번 */
export const startSky = (now = new Date()) => paint(saved() ?? skyAt(now.getHours()))

/** 그 사람이 가장 많이 걷는 시간대의 하늘로 */
export function followWalker(part) {
  const name = OF_PART[part]
  if (!name) return
  save(name)
  paint(name)
}

/** 로그아웃하면 지금 시각의 하늘로 돌아간다 */
export function forgetWalker(now = new Date()) {
  save(null)
  paint(skyAt(now.getHours()))
}
