import { onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * 요소의 실제 폭(px)을 잰다. 그래프가 판 폭을 화면 폭에 맞춰 글자 크기가 일정하게 보이도록 쓴다.
 * ResizeObserver가 없으면(테스트 환경 등) 0을 돌려주고, 쓰는 쪽이 기본 폭을 쓴다.
 */
export function useWidth() {
  const el = ref(null)
  const width = ref(0)
  let ro = null
  onMounted(() => {
    if (typeof ResizeObserver === 'undefined' || !el.value) return
    ro = new ResizeObserver((entries) => {
      const w = Math.round(entries[0]?.contentRect?.width ?? 0)
      if (w > 0) width.value = w
    })
    ro.observe(el.value)
  })
  onBeforeUnmount(() => {
    ro?.disconnect()
    ro = null
  })
  return { el, width }
}
