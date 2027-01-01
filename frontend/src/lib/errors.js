// 오류를 화면 문구로. 서버가 준 message(한국어)를 먼저 쓰고, 없을 때만 기본 문구를 쓴다.

const FALLBACK_TEXT = '불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.'

// 고장이 아니라 "지금은 볼 수 없음"에 가까운 오류. 붉은 경고 대신 차분하게 보여 준다.
const CALM_CODES = new Set(['sync_stale', 'not_found', 'search_unavailable', 'pipeline_unavailable', 'ai_limit'])

/** { status, code, message } → 화면 문구 */
export function errorText(error, messages = {}) {
  if (!error) return ''
  if (error.code && messages[error.code]) return messages[error.code]
  if (error.message) return error.message
  return messages.default || FALLBACK_TEXT
}

/** 작은 글씨로 덧붙일 코드("503 sync_stale"). */
export function errorDetail(error) {
  if (!error) return ''
  if (error.status > 0) return `${error.status} ${error.code ?? ''}`.trim()
  return error.code ?? ''
}

export const isCalmError = (error) => Boolean(error && CALM_CODES.has(error.code))
