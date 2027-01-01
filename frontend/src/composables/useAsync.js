import { computed, getCurrentScope, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { toApiError } from '../api/client.js'

/**
 * 비동기 호출 하나의 상태(data·error·loading)를 들고 있는 composable.
 *
 * @param {(...args: any[]) => Promise<any>} fn
 * @param {object} [options]
 * @param {boolean} [options.immediate=true]  만들자마자 한 번 부른다.
 * @param {import('vue').WatchSource | import('vue').WatchSource[]} [options.watch]
 *        바뀌면 이전 값을 비우고 다시 부른다(경로 파라미터·필터).
 * @param {(data: any) => boolean} [options.isEmpty]  결과 없음 판정.
 */
export function useAsync(fn, { immediate = true, watch: sources, isEmpty } = {}) {
  const data = shallowRef(null)
  const error = shallowRef(null)
  const loading = ref(false)
  const updatedAt = ref(null)
  let seq = 0
  let disposed = false

  async function run({ reset = false } = {}) {
    const id = ++seq
    if (reset) data.value = null
    loading.value = true
    error.value = null
    try {
      const result = await fn()
      if (id !== seq || disposed) return
      data.value = result
      updatedAt.value = Date.now()
    } catch (e) {
      if (id !== seq || disposed) return
      error.value = toApiError(e)
    } finally {
      if (id === seq && !disposed) loading.value = false
    }
  }

  /** 지금 값을 두고 다시 부른다(자동 새로고침용). */
  const reload = () => run()

  /**
   * 화면이 그릴 상태 하나.
   * 값이 이미 있으면 새로고침 중이거나 새로고침이 실패해도 'ready'를 유지한다.
   */
  const status = computed(() => {
    if (data.value !== null) {
      return isEmpty && isEmpty(data.value) ? 'empty' : 'ready'
    }
    if (error.value) return 'error'
    if (loading.value || immediate) return 'loading'
    return 'idle'
  })

  if (sources) watch(sources, () => run({ reset: true }))
  if (getCurrentScope()) {
    onScopeDispose(() => {
      disposed = true
    })
  }
  if (immediate) run()

  return { data, error, loading, status, updatedAt, run, reload }
}
