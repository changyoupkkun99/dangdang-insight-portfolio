// 펫 그림(64×64 PNG)은 몸이 칸 가운데에 있어 발끝이 그림 맨 아래가 아니다. 그림을 읽어 발끝 줄을 찾아 땅에 맞춘다.
// 못 읽으면 보통 펫의 발끝 비율을 쓴다. 같은 그림은 한 번만 읽는다.
import { ref, watch } from 'vue'

const FOOT_GUESS = 0.82
const known = new Map()

function footOf(img) {
  const c = document.createElement('canvas')
  c.width = img.naturalWidth
  c.height = img.naturalHeight
  const g = c.getContext('2d')
  if (!g || !c.width || !c.height) return null
  g.drawImage(img, 0, 0)
  const { data } = g.getImageData(0, 0, c.width, c.height)
  for (let y = c.height - 1; y >= 0; y -= 1) for (let x = 0; x < c.width; x += 1) if (data[(y * c.width + x) * 4 + 3] > 16) return (y + 1) / c.height
  return null
}

/** source: () => 그림 주소 → ref(발끝 높이, 그림 높이의 0~1) */
export function useFoot(source) {
  const foot = ref(FOOT_GUESS)
  watch(
    source,
    (src) => {
      foot.value = known.get(src) ?? FOOT_GUESS
      if (!src || known.has(src) || typeof Image === 'undefined' || typeof document === 'undefined') return
      const img = new Image()
      img.onload = () => {
        try {
          const f = footOf(img)
          if (f == null) return
          known.set(src, f)
          if (source() === src) foot.value = f
        } catch {
          // 그림을 못 읽으면 어림값 그대로 둔다
        }
      }
      img.src = src
    },
    { immediate: true },
  )
  return foot
}
