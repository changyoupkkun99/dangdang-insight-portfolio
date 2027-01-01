// 문장 속 숫자(걸음·퍼센트)를 굵게 보여 주기 위한 나누기.
const NUMBER = /(\d[\d,]*(?:\.\d+)?만?\s?(?:%|걸음))/g

/** "또래보다 19% 더" → [{ text: '또래보다 ', strong: false }, { text: '19%', strong: true }, …] */
export function splitNumbers(text) {
  if (typeof text !== 'string' || !text) return []
  return text
    .split(NUMBER)
    .map((part, i) => ({ text: part, strong: i % 2 === 1 }))
    .filter((p) => p.text)
}
