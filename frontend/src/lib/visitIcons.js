// 방문한 곳의 종류(집 · 회사 · 공항 · 카페 …)와 9×9칸 도트 아이콘.
// 종류는 파일의 집·회사 표시 → 파일의 장소 종류(semanticType 등) → 파일에 적힌 이름의 낱말 → 도시 표의 공항 지점 순서로 정한다.
// 종류를 알 수 없으면 'pin'(걸은 길 카드에서는 순서 번호가 적힌 핀으로 그린다).
// 집·회사는 이름 대신 아이콘만 쓴다(이름은 timeline.js에서 이미 비운다).
import { lookupCity } from './places.js'

export const VISIT_KINDS = ['home', 'work', 'airport', 'cafe', 'food', 'park', 'station', 'hotel', 'shop', 'pin']
export const VISIT_LABEL = {
  home: '집', work: '회사', airport: '공항', cafe: '카페', food: '식당', park: '공원', station: '역', hotel: '숙소', shop: '가게', pin: '머문 곳',
}

const WORDS = [
  ['airport', /공항|airport|terminal/i],
  ['cafe', /카페|커피|cafe|café|coffee|스타벅스|starbucks|투썸|이디야|베이커리|bakery/i],
  ['food', /식당|맛집|국밥|김밥|치킨|피자|분식|레스토랑|restaurant|ramen|라멘|스시|sushi|식육|고기|버거|burger|diner|bistro/i],
  ['park', /공원|park|숲|수목원|정원|garden|해수욕장|beach|산책로|trail|캠핑|camp|글램핑/i],
  ['station', /역$|역 |station|터미널|정류장|metro|subway/i],
  ['hotel', /호텔|hotel|모텔|게스트하우스|hostel|리조트|resort|펜션|숙소|inn$|료칸|ryokan/i],
  ['shop', /마트|mart|시장|market|백화점|몰$|mall|아울렛|outlet|편의점|store|shop|다이소/i],
]

// 장소 종류를 말하는 낱말(한마디 · 장면 글귀용). 종류를 모르는 곳에서는 이런 말을 하지 않는다.
// '산책'의 '산', '역시'의 '역'은 걸리지 않게 한다.
const KIND_WORDS_RE =
  /공원|카페|커피|식당|맛집|밥집|가게|마트|시장|백화점|기차|지하철|정류장|터미널|공항|비행기|호텔|숙소|바다|바닷|파도|해변|모래사장|연못|호수|강가|숲|놀이터|정원|꽃밭|회사|학교|(?<![가-힣])산(?!책)|[가-힣]?역(?=[\s에앞이은도!?.,~]|$)/

/** 글이 장소 종류(공원 · 카페 · 바다 …)를 말하는지 */
export function mentionsKind(text) {
  return KIND_WORDS_RE.test(String(text ?? ''))
}

// 눈에 보이는 큰 건물 · 다리를 말하는 낱말(걷기 카드의 AI 한마디용). 그 근처였는지는 파일로 알 수 없어서 걷기 카드에서는 말하지 않는다.
// '완성' · '궁금해' · '계절' · '탑승' · '다리 아파'는 걸리지 않게, 낱말로 쓰였을 때만 본다.
const JOSA = '(?=$|[\\s!?.,~…]|이(?:다|야|네|랑|\\s)|을|은|도|에|까지|처럼|보다|앞|옆)'
const LANDMARK_RE = new RegExp(
  [
    `(?<![가-힣])성${JOSA}|성(?:곽|벽|문|채)|(?:오사카|히메지|니조|나고야|구마모토|수원|진주|산|읍)성${JOSA}|수원\\s*화성|천수각`,
    '타워|(?<!랩|스크)탑(?!승|재|블|텐|골)',
    `궁궐|(?<!추|곤|양)궁${JOSA}`,
    `(?<![가-힣])절${JOSA}|사찰`,
    '한옥|기와',
    // 다리: 보이거나 건너는 다리만
    '대교|(?:돌|구름|출렁|흔들|저|저기|이|큰|멋진|예쁜|빨간)\\s*다리(?!\\s*(?:가\\s*)?(?:아|저|떨|힘|풀|쉬))|건너\\S*\\s*다리',
    '다리(?:를|가|도)?\\s*(?:건너|건넜|건널|보여|보인|보이|좀\\s*봐|봐|위|밑|아래|너머|난간|불빛|야경|조명|구경)|다리에서',
  ].join('|'),
)
/** 글이 성 · 타워 · 탑 · 궁 · 절 · 한옥 · 다리(건너는 것)를 말하는지 */
export function mentionsLandmark(text) {
  return LANDMARK_RE.test(String(text ?? ''))
}

/** 방문 { place, name, lat, lon } → 종류 */
export function visitKind(v) {
  if (!v) return 'pin'
  if (v.place === 'home') return 'home'
  if (v.place === 'work') return 'work'
  if (VISIT_KINDS.includes(v.type) && v.type !== 'pin') return v.type
  if (v.name) for (const [kind, re] of WORDS) if (re.test(v.name)) return kind
  const hit = lookupCity(v)
  if (hit?.spot && hit.city.name.endsWith('공항')) return 'airport'
  return 'pin'
}

// 9×9 도트. 글자: . 빈칸, o 테두리, a 주색, b 보조색, w 흰색
const SPRITES = {
  home: ['....o....', '...oao...', '..oaaao..', '.oaaaaao.', 'ooooooooo', '.obbbbbo.', '.obwbobo.', '.obwbobo.', '.ooooooo.'],
  work: ['..ooooo..', '.oaaaaao.', '.oawawao.', '.oaaaaao.', '.oawawao.', '.oaaaaao.', '.oawawao.', '.oaaoaao.', 'ooooooooo'],
  airport: ['....o....', '...oao...', '...oao...', '.ooaaaoo.', 'oaaaaaaao', '.ooaaaoo.', '...oao...', '..oaaao..', '..ooooo..'],
  cafe: ['..b.b....', '...b.b...', '.........', 'ooooooo..', 'owwwwwooo', 'oaaaaao.o', 'oaaaaaooo', '.oaaao...', '..ooo....'],
  food: ['.o.o.o...', '.o.o.o..o', '.o.o.o.oa', '.ooooo.oa', '..oao..oa', '..oao..oo', '..oao...o', '..oao...o', '..ooo...o'],
  park: ['...ooo...', '..oaaao..', '.oaaaaao.', 'oaaaaaaao', '.oaaaaao.', '..ooboo..', '....b....', '....b....', '..ooooo..'],
  station: ['.ooooooo.', 'oaaaaaaao', 'oawwawwao', 'oaaaaaaao', 'oaaaaaaao', 'oabaaabao', '.ooooooo.', '..o...o..', '.o.....o.'],
  hotel: ['.........', 'o........', 'o.ooo....', 'o.owo....', 'oooooooo.', 'oaaaaaaao', 'oaaaaaaao', 'oo.....oo', 'o.......o'],
  shop: ['...ooo...', '..o...o..', 'ooooooooo', 'oaaaaaaao', 'oaaaaaaao', 'oaaaaaaao', 'oaaaaaaao', 'oaaaaaaao', 'ooooooooo'],
  pin: ['..ooooo..', '.oaaaaao.', 'oaawwwaao', 'oaawwwaao', '.oaaaaao.', '..oaaao..', '...oao...', '....o....', '.........'],
}
const COLORS = {
  home: { a: '#c0533f', b: '#f3e3c7' },
  work: { a: '#7d8790', b: '#cfd6db' },
  airport: { a: '#5b7c99', b: '#cfe0ec' },
  cafe: { a: '#8a5a3c', b: '#c9b79f' },
  food: { a: '#d39b3a', b: '#f3e3c7' },
  park: { a: '#6f8f4e', b: '#8a6a45' },
  station: { a: '#5b7c99', b: '#3a2e26' },
  hotel: { a: '#a47551', b: '#f3e3c7' },
  shop: { a: '#d39b3a', b: '#f3e3c7' },
  pin: { a: '#c0533f', b: '#f3e3c7' },
}
export const ICON_SIZE = 9

/** 종류 → 도트 칸 목록 [{ x, y, fill }] (가로로 이어진 칸은 한 줄로 합친다: w) */
export function iconRects(kind) {
  const rows = SPRITES[kind] ?? SPRITES.pin
  const c = { o: '#3a2e26', w: '#ffffff', ...(COLORS[kind] ?? COLORS.pin) }
  const out = []
  rows.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      const ch = row[x]
      if (ch === '.') {
        x += 1
        continue
      }
      let w = 1
      while (row[x + w] === ch) w += 1
      out.push({ x, y, w, fill: c[ch] })
      x += w
    }
  })
  return out
}
