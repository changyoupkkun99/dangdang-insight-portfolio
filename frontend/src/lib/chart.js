// 그래프 축 계산 도구.

// 보기 좋은 끝값의 앞자리와 그때의 눈금 칸 수(눈금이 1천·5백처럼 딱 떨어지게).
const STEPS = [
  [1, 4],
  [1.5, 3],
  [2, 4],
  [2.5, 5],
  [3, 3],
  [4, 4],
  [5, 5],
  [6, 3],
  [8, 4],
  [10, 4],
]

/** 축의 위쪽 끝을 1·1.5·2·2.5·3·4·5·6·8·10 단위의 보기 좋은 값으로 올린다. */
export function niceMax(value) {
  if (!Number.isFinite(value) || value <= 0) return 1
  const exp = 10 ** Math.floor(Math.log10(value))
  const f = value / exp
  const lead = STEPS.find(([n]) => f <= n + 1e-9)[0]
  return lead * exp
}

/** 0부터 max까지 눈금 값. count를 주지 않으면 끝값의 앞자리에 맞춰 칸 수를 고른다. */
export function ticks(max, count) {
  if (!count) {
    const lead = max / 10 ** Math.floor(Math.log10(max))
    count = (STEPS.find(([n]) => Math.abs(n - lead) < 1e-9) ?? [0, 4])[1]
  }
  return Array.from({ length: count + 1 }, (_, i) => (max / count) * i)
}

/** 축 숫자 짧게: 12000 → "1.2만" */
export function axisLabel(value) {
  if (value >= 1e4) return `${Math.round((value / 1e4) * 10) / 10}만`
  if (value >= 1000) return `${Math.round((value / 1000) * 10) / 10}천`
  return String(Math.round(value * 10) / 10)
}
