// 모찌 그림과 표정(기분) 이름.
// 그림은 앱 서버의 모찌 초상화(GET /api/me/pets/의 portrait)와 같은 64×64 도트로, 왼쪽을 보고 위아래 12칸이 비어 있다.
// 펫 정보를 받기 전(첫 장 · 파일 읽는 중)이나 서버 그림이 없을 때 쓴다.
export const MOCHI_PORTRAIT =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAABYElEQVR42u2aPQrCQBBGJ+IZ7KwCIqTT3iN4C0/lLTyCvXaCCFZ2XkKrAR2yks3+ZCXvdeLuYna++ZzZjQgAAAAAAIyRKsWii3r+6jPvdn9UuTdgggISRPx6OfVaZ9mssysCBcSIfN+Id1VESiWggBIj/8nzfpbNdpdMCaNXABuABxSa+7m8gBRgA/CA7rl/POxFRGRWr5JUfF28JbYXkAKhkbMdXMg4PGAApj6DNfeGqANQQAkKsJHXzza/XeNQwL8rwFchvvNUSVpvuDzI1ich9QCVYIndoKtmcHmOBNwvoAAZ8B7gV73fhu1BbA+h83x6Bf4FJPAOb1HPX8tm/eXcod1i7G4zqwJy/vgiNkDVsNnu/u7h8YDYlaC6cCwldD0pCrlVRgGS6Ay/rXZ3RdL3tMjWCfQCQynAnhb7Rs4qRNH19HvXPE6FS31HyJWboeNSvDs0egUAAAAAAMA4eQMIjaaACSGHpQAAAABJRU5ErkJggg=='

/** 표정(하루의 기분): 보여 줄 순서와 한국어 이름. 그림은 바뀌지 않고 색(styles/diary.css의 .mood--…)과 글자로 보여 준다. */
export const MOCHI_EXPRESSIONS = [
  { id: 'neutral', label: '기본' },
  { id: 'happy', label: '신남' },
  { id: 'calm', label: '편안' },
  { id: 'sleepy', label: '졸림' },
  { id: 'surprised', label: '놀람' },
  { id: 'sad', label: '시무룩' },
]

/** 모르는 표정 이름은 기본으로 바꾼다(서버가 돌려준 기분 값이 틀려도 화면은 나오게). */
export function normalizeExpression(name) {
  return MOCHI_EXPRESSIONS.some((e) => e.id === name) ? name : 'neutral'
}

export function expressionLabel(name) {
  const id = normalizeExpression(name)
  return MOCHI_EXPRESSIONS.find((e) => e.id === id).label
}
