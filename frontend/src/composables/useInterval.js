import { onBeforeUnmount, onMounted } from 'vue'

/** 화면에 있는 동안 ms마다 fn을 부른다. 탭이 숨겨져 있으면 건너뛴다. */
export function useInterval(fn, ms) {
  let timer = null
  onMounted(() => {
    timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return
      fn()
    }, ms)
  })
  onBeforeUnmount(() => {
    if (timer) clearInterval(timer)
    timer = null
  })
}
