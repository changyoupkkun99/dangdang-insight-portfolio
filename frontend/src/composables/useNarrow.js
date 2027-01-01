import { onBeforeUnmount, onMounted, ref } from 'vue'

/** 화면 폭이 max(px) 이하인가. 창 크기가 바뀌면 따라간다. matchMedia가 없으면(테스트) 항상 false. */
export function useNarrow(max) {
  const narrow = ref(false)
  let query = null
  const update = () => {
    narrow.value = Boolean(query?.matches)
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    query = window.matchMedia(`(max-width: ${max}px)`)
    update()
  }
  onMounted(() => query?.addEventListener?.('change', update))
  onBeforeUnmount(() => query?.removeEventListener?.('change', update))
  return narrow
}
