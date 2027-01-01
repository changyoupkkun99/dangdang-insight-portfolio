// 서버의 고정 값을 화면 이름으로.

export const LEVELS = ['쉬는 날', '적게 걸은 날', '가벼운 날', '보통', '활발', '아주 활발']
export const DAY_PARTS = ['새벽', '아침', '낮', '저녁', '밤']

export const SORTS = [
  { value: 'relevance', label: '관련도순' },
  { value: 'recent', label: '최근순' },
  { value: 'steps', label: '걸음순' },
]

export const STAGE_STATUS = {
  ok: '정상',
  late: '늦음',
  warn: '확인 필요',
  waiting: '대기',
  down: '멈춤',
}

export const SYNC_REASON = {
  held: '잠시 멈춤',
  old: '오래됨',
  never: '아직 없음',
}

/** "토요일"·"토" → "토" */
export function shortWeekday(weekday) {
  if (typeof weekday !== 'string' || !weekday) return ''
  return weekday.endsWith('요일') ? weekday.slice(0, -2) : weekday
}
