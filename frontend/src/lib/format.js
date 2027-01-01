// 화면에 숫자·시각을 보여 줄 때 쓰는 헬퍼. 시각은 항상 한국 시간으로 보여 준다.

const TZ = 'Asia/Seoul'
const numberFmt = new Intl.NumberFormat('ko-KR')

function isNumber(value) {
  return typeof value === 'number' && Number.isFinite(value)
}

/** 1234567 → "1,234,567". 숫자가 아니면 "-". */
export function formatNumber(value, { digits = 0 } = {}) {
  if (!isNumber(value)) return '-'
  if (digits > 0) {
    return new Intl.NumberFormat('ko-KR', {
      minimumFractionDigits: 0,
      maximumFractionDigits: digits,
    }).format(value)
  }
  return numberFmt.format(Math.round(value))
}

function toDate(value) {
  if (value instanceof Date) return value
  if (typeof value === 'number') return new Date(value)
  if (typeof value !== 'string' || value === '') return null
  // 날짜만 있으면 한국 자정으로 본다.
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00+09:00` : value
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d
}

function parts(value, options) {
  const d = toDate(value)
  if (!d) return null
  const out = {}
  for (const p of new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', ...options }).formatToParts(d)) {
    out[p.type] = p.value
  }
  return out
}

/** "2026-12-11T16:38:55+09:00" → "12월 11일 16:38" */
export function formatDateTime(value, { seconds = false } = {}) {
  const p = parts(value, {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...(seconds ? { second: '2-digit' } : {}),
  })
  if (!p) return '-'
  const time = seconds ? `${p.hour}:${p.minute}:${p.second}` : `${p.hour}:${p.minute}`
  return `${p.month}월 ${p.day}일 ${time}`
}

/** "16:38" (seconds 옵션이면 "16:38:55") */
export function formatTime(value, { seconds = false } = {}) {
  const p = parts(value, { hour: '2-digit', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}) })
  if (!p) return '-'
  return seconds ? `${p.hour}:${p.minute}:${p.second}` : `${p.hour}:${p.minute}`
}

/** "2026-12-11" → "12월 11일" (weekday 옵션이면 "12월 11일 (목)") */
export function formatDate(value, { weekday = false } = {}) {
  const p = parts(value, { month: 'numeric', day: 'numeric', ...(weekday ? { weekday: 'short' } : {}) })
  if (!p) return '-'
  const base = `${p.month}월 ${p.day}일`
  if (!weekday) return base
  const names = { Sun: '일', Mon: '월', Tue: '화', Wed: '수', Thu: '목', Fri: '금', Sat: '토' }
  return `${base} (${names[p.weekday] ?? p.weekday})`
}

/** "2026-12-11" → "12/11" (그래프 축용) */
export function formatShortDate(value) {
  const p = parts(value, { month: 'numeric', day: 'numeric' })
  if (!p) return '-'
  return `${p.month}/${p.day}`
}

/** 상대 시각: "방금 전", "3분 전", "2시간 전", "3일 전". 30일이 넘으면 날짜. */
export function formatRelative(value, now = Date.now()) {
  const d = toDate(value)
  if (!d) return '-'
  const nowMs = now instanceof Date ? now.getTime() : now
  const diff = Math.floor((nowMs - d.getTime()) / 1000)
  if (diff < 60) return '방금 전'
  if (diff < 3600) return `${Math.floor(diff / 60)}분 전`
  if (diff < 86400) return `${Math.floor(diff / 3600)}시간 전`
  if (diff < 86400 * 30) return `${Math.floor(diff / 86400)}일 전`
  return formatDate(d)
}

/** 0~23 → "오전 7시" / "오후 6시" */
export function formatHour(hour) {
  if (!isNumber(hour)) return '-'
  const h = ((Math.round(hour) % 24) + 24) % 24
  if (h === 0) return '밤 12시'
  if (h < 12) return `오전 ${h}시`
  if (h === 12) return '낮 12시'
  return `오후 ${h - 12}시`
}


/**
 * 또래 중 내 위치. percentile은 "나보다 적게 걸은 또래 비율"(0~100)이다.
 * 72.4 → "상위 28%". 1% 밑으로는 "상위 1%"로 둔다. 값이 없으면 ''.
 */
export function formatTopPercent(percentile) {
  if (!isNumber(percentile)) return ''
  const top = Math.min(100, Math.max(1, Math.round(100 - percentile)))
  return `상위 ${top}%`
}

/** 이미 퍼센트인 정수: 12 → "+12%", -5 → "-5%", 0 → "0%". 값이 없으면 "-". */
export function formatSignedPct(pct) {
  if (!isNumber(pct)) return '-'
  const r = Math.round(pct)
  if (r === 0) return '0%'
  return r > 0 ? `+${r}%` : `-${Math.abs(r)}%`
}

/** "YYYY-MM-DD"가 토·일인가(한국 날짜 기준). */
export function isWeekendDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const day = new Date(`${value}T00:00:00Z`).getUTCDay()
  return day === 0 || day === 6
}
