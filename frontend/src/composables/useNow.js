import { ref } from 'vue'
import { useInterval } from './useInterval.js'

/** 상대 시각("3분 전")을 다시 그리기 위한 현재 시각. */
export function useNow(ms = 15000) {
  const now = ref(Date.now())
  useInterval(() => {
    now.value = Date.now()
  }, ms)
  return now
}
