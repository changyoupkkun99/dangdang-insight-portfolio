// 장소 이름과 분위기: 위치를 브라우저 안의 도시 표에서만 찾는다(지도 서비스에 묻지 않는다).
// 이름 순서: 파일에 적힌 장소 이름(집·회사 제외) → 이 도시 표 → (선택) 도시 수준 칸을 AI가 이름 붙인 값.
// 도시 표의 좌표는 도시 중심의 대략값이다. kind는 그림 종류, landmark는 대표 건물(그림 코드가 그릴 수 있는 것), color는 대표 색.
import { clipStay, haversineMeters } from './timeline.js'

export const NEAR_KM = 30
/** 머문 곳에 도시 이름을 붙이는 거리: 가장 가까운 도시라도 이보다 멀면 그 도시에 갔다고 하지 않는다 */
export const STAY_KM = 20
export const AROUND_KM = 150

/** 그림 종류: 바다 · 산 · 한옥 · 일본 마을 · 도시 · 외국 */
export const KINDS = ['sea', 'mountain', 'hanok', 'japan', 'city', 'abroad']

/**
 * 대표 건물. 앞쪽 8개는 그 장소 전용 그림, 뒤쪽은 어느 도시에나 얹는 공통 그림이다.
 * namsan(남산타워) lotte(롯데타워) gwangan(광안대교) hallasan(한라산) hanok(한옥) osaka_castle pagoda(오층탑) tokyo_tower
 */
export const LANDMARKS = [
  'namsan', 'lotte', 'gwangan', 'hallasan', 'hanok', 'osaka_castle', 'pagoda', 'tokyo_tower',
  'tower', 'eiffel', 'dome', 'stupa', 'skyscraper', 'clocktower', 'castle', 'bridge', 'palm', 'lighthouse',
]

// 이름|나라|위도|경도|kind|landmark|대표 색|(작은 곳만) 반경 km
// 반경이 있는 줄은 "그 안에 있을 때만" 쓰는 좁은 곳(잠실, 해운대 같은 동네 이름)이다.
const RAW = `
잠실|한국|37.5133|127.1028|city|lotte|#8fa3b3|3
여의도|한국|37.5250|126.9250|city|namsan|#6fa8cf|2.5
남산|한국|37.5512|126.9882|city|namsan|#5f9447|1.5
경복궁|한국|37.5796|126.9770|hanok|hanok|#b5573e|1
북촌 한옥마을|한국|37.5826|126.9830|hanok|hanok|#4b4a52|0.8
해운대|한국|35.1587|129.1604|sea|gwangan|#5aa6d6|3
광안리|한국|35.1532|129.1186|sea|gwangan|#7fb6e0|2
경포|한국|37.7955|128.9080|sea|lighthouse|#6fb3d9|3
설악산|한국|38.1190|128.4655|mountain||#5f8f44|6
한라산|한국|33.3617|126.5292|mountain|hallasan|#7d9b86|6
인천공항|한국|37.4602|126.4407|city||#9fb0bd|4
김포공항|한국|37.5583|126.7906|city||#9fb0bd|2.5
간사이공항|일본|34.4347|135.2440|city||#9fb0bd|4
전주 한옥마을|한국|35.8150|127.1530|hanok|hanok|#4b4a52|1
서울|한국|37.5665|126.9780|city|namsan|#c0533f
인천|한국|37.4563|126.7052|city||#5a8fb8
수원|한국|37.2636|127.0286|city|castle|#b5573e
성남|한국|37.4200|127.1267|city||#9fb0bd
고양|한국|37.6584|126.8320|city||#7fae57
용인|한국|37.2411|127.1776|city||#9fb0bd
부천|한국|37.5034|126.7660|city||#9fb0bd
안산|한국|37.3219|126.8309|city||#9fb0bd
안양|한국|37.3943|126.9568|city||#9fb0bd
남양주|한국|37.6360|127.2165|mountain||#6f9f4e
화성|한국|37.1995|126.8312|city||#9fb0bd
평택|한국|36.9921|127.1129|city||#9fb0bd
의정부|한국|37.7381|127.0337|city||#9fb0bd
파주|한국|37.7600|126.7800|city||#9fb0bd
김포|한국|37.6153|126.7156|city||#9fb0bd
광명|한국|37.4786|126.8646|city||#9fb0bd
하남|한국|37.5393|127.2149|city||#9fb0bd
이천|한국|37.2720|127.4350|city||#b5573e
양평|한국|37.4917|127.4875|mountain||#6f9f4e
가평|한국|37.8315|127.5105|mountain||#5f8f44
포천|한국|37.8949|127.2003|mountain||#6f9f4e
춘천|한국|37.8813|127.7298|mountain||#6fa8cf
원주|한국|37.3422|127.9202|city||#9fb0bd
강릉|한국|37.7519|128.8761|sea|lighthouse|#6fb3d9
속초|한국|38.2070|128.5918|sea|lighthouse|#5aa6d6
양양|한국|38.0754|128.6190|sea||#5aa6d6
동해|한국|37.5247|129.1143|sea|lighthouse|#5aa6d6
삼척|한국|37.4500|129.1652|sea||#5aa6d6
평창|한국|37.3705|128.3900|mountain||#5f8f44
정선|한국|37.3807|128.6608|mountain||#5f8f44
태백|한국|37.1640|128.9856|mountain||#5f8f44
홍천|한국|37.6970|127.8888|mountain||#5f8f44
인제|한국|38.0697|128.1707|mountain||#5f8f44
청주|한국|36.6424|127.4890|city||#9fb0bd
충주|한국|36.9910|127.9260|mountain||#6fa8cf
제천|한국|37.1326|128.1910|mountain||#5f8f44
단양|한국|36.9846|128.3655|mountain||#5f8f44
대전|한국|36.3504|127.3845|city|tower|#8fb0c9
세종|한국|36.4800|127.2890|city||#9fb0bd
천안|한국|36.8151|127.1139|city||#9fb0bd
아산|한국|36.7898|127.0019|city||#9fb0bd
공주|한국|36.4465|127.1190|hanok|hanok|#4b4a52
부여|한국|36.2758|126.9098|hanok|hanok|#4b4a52
보령|한국|36.3333|126.6127|sea||#6fb3d9
태안|한국|36.7456|126.2980|sea||#6fb3d9
서산|한국|36.7845|126.4503|city||#9fb0bd
당진|한국|36.8898|126.6459|city||#9fb0bd
논산|한국|36.1872|127.0987|city||#9fb0bd
전주|한국|35.8242|127.1480|hanok|hanok|#4b4a52
군산|한국|35.9676|126.7369|sea||#6fb3d9
익산|한국|35.9483|126.9577|city||#9fb0bd
남원|한국|35.4164|127.3904|hanok|hanok|#4b4a52
정읍|한국|35.5699|126.8559|mountain||#c98a3a
광주|한국|35.1595|126.8526|city||#9fb0bd
목포|한국|34.8118|126.3922|sea|bridge|#6fb3d9
여수|한국|34.7604|127.6622|sea|bridge|#5aa6d6
순천|한국|34.9506|127.4872|city||#9cc46a
광양|한국|34.9407|127.6959|city||#9fb0bd
나주|한국|35.0160|126.7108|hanok|hanok|#4b4a52
담양|한국|35.3211|126.9882|mountain||#5f8f44
보성|한국|34.7714|127.0800|mountain||#4f8a3c
해남|한국|34.5733|126.5992|sea||#6fb3d9
완도|한국|34.3110|126.7550|sea||#5aa6d6
진도|한국|34.4868|126.2635|sea||#5aa6d6
대구|한국|35.8714|128.6014|city||#9fb0bd
경주|한국|35.8562|129.2247|hanok|hanok|#4b4a52
포항|한국|36.0190|129.3435|sea|lighthouse|#5aa6d6
안동|한국|36.5684|128.7294|hanok|hanok|#4b4a52
구미|한국|36.1195|128.3446|city||#9fb0bd
경산|한국|35.8251|128.7415|city||#9fb0bd
영주|한국|36.8057|128.6240|hanok|hanok|#4b4a52
문경|한국|36.5866|128.1867|mountain||#5f8f44
울진|한국|36.9930|129.4004|sea||#5aa6d6
영덕|한국|36.4151|129.3651|sea|lighthouse|#5aa6d6
울릉도|한국|37.4844|130.9057|sea||#3f8fc4
부산|한국|35.1796|129.0756|sea|gwangan|#5aa6d6
울산|한국|35.5384|129.3114|city||#9fb0bd
창원|한국|35.2281|128.6811|city||#9fb0bd
김해|한국|35.2285|128.8894|city||#9fb0bd
양산|한국|35.3350|129.0373|city||#9fb0bd
진주|한국|35.1800|128.1076|city|castle|#b5573e
통영|한국|34.8544|128.4332|sea||#5aa6d6
거제|한국|34.8806|128.6211|sea||#5aa6d6
남해|한국|34.8376|127.8924|sea||#5aa6d6
사천|한국|35.0037|128.0647|sea|bridge|#5aa6d6
하동|한국|35.0674|127.7514|mountain||#4f8a3c
거창|한국|35.6866|127.9095|mountain||#5f8f44
제주|한국|33.4996|126.5312|sea|hallasan|#f39a2b
서귀포|한국|33.2541|126.5600|sea|hallasan|#f39a2b
성산|한국|33.4580|126.9420|sea|hallasan|#f39a2b
도쿄|일본|35.6812|139.7671|japan|tokyo_tower|#e2583c
요코하마|일본|35.4437|139.6380|japan|skyscraper|#5aa6d6
하코네|일본|35.2324|139.1069|japan||#5f8f44
닛코|일본|36.7199|139.6982|japan|pagoda|#d9542f
시즈오카|일본|34.9756|138.3828|japan||#7d9b86
나고야|일본|35.1815|136.9066|japan|castle|#e0b23c
가나자와|일본|36.5613|136.6562|japan||#4b4a52
오사카|일본|34.6937|135.5023|japan|osaka_castle|#4f7f6a
교토|일본|35.0116|135.7681|japan|pagoda|#d9542f
나라|일본|34.6851|135.8048|japan|pagoda|#7b3f2a
고베|일본|34.6901|135.1955|japan|tower|#d9542f
히로시마|일본|34.3853|132.4553|japan||#d9542f
다카마쓰|일본|34.3428|134.0466|japan||#6fb3d9
마쓰야마|일본|33.8392|132.7657|japan||#f39a2b
후쿠오카|일본|33.5902|130.4017|japan|skyscraper|#5aa6d6
기타큐슈|일본|33.8834|130.8752|japan||#9fb0bd
나가사키|일본|32.7503|129.8779|japan||#5aa6d6
구마모토|일본|32.8031|130.7079|japan|castle|#3b3a3d
가고시마|일본|31.5966|130.5571|japan||#7d7a74
벳푸|일본|33.2846|131.4914|japan||#e9edf0
유후인|일본|33.2650|131.3560|japan||#5f8f44
센다이|일본|38.2682|140.8694|japan||#9fb0bd
삿포로|일본|43.0618|141.3545|japan|clocktower|#e9edf0
오타루|일본|43.1907|140.9947|japan||#6fa8cf
하코다테|일본|41.7687|140.7288|japan||#3f6b45
오키나와|일본|26.2124|127.6809|sea|palm|#3fb3c9
타이베이|대만|25.0330|121.5654|abroad|skyscraper|#5f9447
타이중|대만|24.1477|120.6736|abroad||#d9542f
가오슝|대만|22.6273|120.3014|abroad||#5aa6d6
홍콩|홍콩|22.3193|114.1694|abroad|skyscraper|#5aa6d6
마카오|마카오|22.1987|113.5439|abroad|tower|#e0b23c
상하이|중국|31.2304|121.4737|abroad|skyscraper|#c58bff
베이징|중국|39.9042|116.4074|abroad||#c0533f
칭다오|중국|36.0671|120.3826|abroad||#c0533f
다롄|중국|38.9140|121.6147|abroad||#5aa6d6
광저우|중국|23.1291|113.2644|abroad|tower|#c58bff
선전|중국|22.5431|114.0579|abroad|skyscraper|#9fb0bd
청두|중국|30.5728|104.0668|abroad||#4f8a3c
하얼빈|중국|45.8038|126.5350|abroad|dome|#e9edf0
옌지|중국|42.8913|129.5089|abroad||#9fb0bd
장자제|중국|29.1170|110.4792|mountain||#5f8f44
울란바토르|몽골|47.8864|106.9057|abroad||#6fa8cf
블라디보스토크|러시아|43.1198|131.8869|abroad|bridge|#5aa6d6
방콕|태국|13.7563|100.5018|abroad|stupa|#e0b23c
치앙마이|태국|18.7883|98.9853|abroad|stupa|#e0b23c
파타야|태국|12.9236|100.8825|sea|palm|#3fb3c9
푸껫|태국|7.8804|98.3923|sea|palm|#3fb3c9
다낭|베트남|16.0544|108.2022|sea|bridge|#e0b23c
호이안|베트남|15.8801|108.3380|abroad||#f2b33c
하노이|베트남|21.0278|105.8342|abroad||#c0533f
호찌민|베트남|10.8231|106.6297|abroad|skyscraper|#c0533f
나트랑|베트남|12.2388|109.1967|sea|palm|#3fb3c9
푸꾸옥|베트남|10.2899|103.9840|sea|palm|#3fb3c9
달랏|베트남|11.9404|108.4583|mountain||#5f8f44
비엔티안|라오스|17.9757|102.6331|abroad|stupa|#e0b23c
루앙프라방|라오스|19.8856|102.1347|abroad|stupa|#e0b23c
프놈펜|캄보디아|11.5564|104.9282|abroad|stupa|#e0b23c
시엠레아프|캄보디아|13.3671|103.8448|abroad|stupa|#a49c8c
양곤|미얀마|16.8409|96.1735|abroad|stupa|#e0b23c
싱가포르|싱가포르|1.3521|103.8198|abroad|skyscraper|#c0533f
쿠알라룸푸르|말레이시아|3.1390|101.6869|abroad|skyscraper|#9fb0bd
코타키나발루|말레이시아|5.9804|116.0735|sea|palm|#e2583c
마닐라|필리핀|14.5995|120.9842|abroad||#5aa6d6
세부|필리핀|10.3157|123.8854|sea|palm|#3fb3c9
보라카이|필리핀|11.9674|121.9248|sea|palm|#3fb3c9
발리|인도네시아|-8.3405|115.0920|sea|stupa|#3fb3c9
자카르타|인도네시아|-6.2088|106.8456|abroad|tower|#9fb0bd
뉴델리|인도|28.6139|77.2090|abroad|dome|#e9edf0
뭄바이|인도|19.0760|72.8777|abroad|dome|#e0b23c
몰디브|몰디브|4.1755|73.5093|sea|palm|#3fb3c9
두바이|아랍에미리트|25.2048|55.2708|abroad|skyscraper|#e0b23c
아부다비|아랍에미리트|24.4539|54.3773|abroad|dome|#e9edf0
도하|카타르|25.2854|51.5310|abroad|skyscraper|#9fb0bd
이스탄불|튀르키예|41.0082|28.9784|abroad|dome|#8fa3b3
괌|미국|13.4443|144.7937|sea|palm|#3fb3c9
사이판|미국|15.1850|145.7467|sea|palm|#3fb3c9
호놀룰루|미국|21.3069|-157.8583|sea|palm|#3fb3c9
시드니|호주|-33.8688|151.2093|abroad|bridge|#e9edf0
멜버른|호주|-37.8136|144.9631|abroad|skyscraper|#9fb0bd
브리즈번|호주|-27.4698|153.0251|abroad||#9fb0bd
골드코스트|호주|-28.0167|153.4000|sea|skyscraper|#3fb3c9
오클랜드|뉴질랜드|-36.8485|174.7633|abroad|tower|#9fb0bd
퀸스타운|뉴질랜드|-45.0312|168.6626|mountain||#6fa8cf
뉴욕|미국|40.7128|-74.0060|abroad|skyscraper|#e0b23c
보스턴|미국|42.3601|-71.0589|abroad||#b5573e
워싱턴|미국|38.9072|-77.0369|abroad|dome|#e9edf0
시카고|미국|41.8781|-87.6298|abroad|skyscraper|#3b3a3d
마이애미|미국|25.7617|-80.1918|sea|palm|#3fb3c9
로스앤젤레스|미국|34.0522|-118.2437|abroad|palm|#e0b23c
샌프란시스코|미국|37.7749|-122.4194|abroad|bridge|#d1473a
라스베이거스|미국|36.1699|-115.1398|abroad|tower|#c58bff
시애틀|미국|47.6062|-122.3321|abroad|tower|#9fb0bd
밴쿠버|캐나다|49.2827|-123.1207|abroad|skyscraper|#5f8f44
토론토|캐나다|43.6532|-79.3832|abroad|tower|#9fb0bd
몬트리올|캐나다|45.5017|-73.5673|abroad|dome|#5f9447
멕시코시티|멕시코|19.4326|-99.1332|abroad||#d9542f
칸쿤|멕시코|21.1619|-86.8515|sea|palm|#3fb3c9
상파울루|브라질|-23.5505|-46.6333|abroad|skyscraper|#9fb0bd
리우데자네이루|브라질|-22.9068|-43.1729|sea||#5f8f44
부에노스아이레스|아르헨티나|-34.6037|-58.3816|abroad||#6fa8cf
런던|영국|51.5074|-0.1278|abroad|clocktower|#c9a86a
에든버러|영국|55.9533|-3.1883|abroad|castle|#7d7a74
더블린|아일랜드|53.3498|-6.2603|abroad||#5f9447
파리|프랑스|48.8566|2.3522|abroad|eiffel|#a07a4f
니스|프랑스|43.7102|7.2620|sea|palm|#3fb3c9
암스테르담|네덜란드|52.3676|4.9041|abroad||#b5573e
브뤼셀|벨기에|50.8503|4.3517|abroad|clocktower|#e0b23c
베를린|독일|52.5200|13.4050|abroad|tower|#9fb0bd
뮌헨|독일|48.1351|11.5820|abroad|clocktower|#5f9447
프랑크푸르트|독일|50.1109|8.6821|abroad|skyscraper|#9fb0bd
취리히|스위스|47.3769|8.5417|abroad|clocktower|#c0533f
인터라켄|스위스|46.6863|7.8632|mountain||#5f8f44
빈|오스트리아|48.2082|16.3738|abroad|dome|#5f9447
잘츠부르크|오스트리아|47.8095|13.0550|abroad|castle|#e9edf0
프라하|체코|50.0755|14.4378|abroad|castle|#c0533f
부다페스트|헝가리|47.4979|19.0402|abroad|dome|#c0533f
바르샤바|폴란드|52.2297|21.0122|abroad||#9fb0bd
코펜하겐|덴마크|55.6761|12.5683|abroad||#f2b33c
스톡홀름|스웨덴|59.3293|18.0686|abroad|clocktower|#c0533f
오슬로|노르웨이|59.9139|10.7522|abroad||#6fa8cf
헬싱키|핀란드|60.1699|24.9384|abroad|dome|#e9edf0
레이캬비크|아이슬란드|64.1466|-21.9426|abroad||#6fa8cf
로마|이탈리아|41.9028|12.4964|abroad|dome|#c98a3a
피렌체|이탈리아|43.7696|11.2558|abroad|dome|#c0533f
베네치아|이탈리아|45.4408|12.3155|abroad|clocktower|#c0533f
밀라노|이탈리아|45.4642|9.1900|abroad|castle|#e9edf0
나폴리|이탈리아|40.8518|14.2681|sea||#5aa6d6
바르셀로나|스페인|41.3874|2.1686|abroad|castle|#e0b23c
마드리드|스페인|40.4168|-3.7038|abroad|dome|#c98a3a
세비야|스페인|37.3891|-5.9845|abroad|clocktower|#e0b23c
리스본|포르투갈|38.7223|-9.1393|abroad|bridge|#d1473a
포르투|포르투갈|41.1579|-8.6291|abroad|bridge|#b5573e
아테네|그리스|37.9838|23.7275|abroad|dome|#e9edf0
산토리니|그리스|36.3932|25.4615|sea|dome|#3b6fb6
두브로브니크|크로아티아|42.6507|18.0944|sea|castle|#b5573e
모스크바|러시아|55.7558|37.6173|abroad|dome|#c0533f
카이로|이집트|30.0444|31.2357|abroad||#e0b23c
케이프타운|남아프리카공화국|-33.9249|18.4241|abroad||#5f8f44
`

export const CITIES = RAW.trim()
  .split('\n')
  .map((line) => {
    const [name, country, lat, lon, kind, landmark, color, r] = line.split('|')
    return { name, country, lat: Number(lat), lon: Number(lon), kind, landmark: landmark || null, color, r: r ? Number(r) : null }
  })

const SPOTS = CITIES.filter((c) => c.r != null)
const TOWNS = CITIES.filter((c) => c.r == null)

const km = (a, b) => haversineMeters(a, b) / 1000

/** 좌표 → { city, km, spot } : 좁은 곳(반경 안)이 있으면 그곳, 아니면 가장 가까운 도시 */
export function lookupCity(p) {
  if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) return null
  let spot = null
  for (const s of SPOTS) {
    const d = km(p, s)
    if (d <= s.r && (!spot || d < spot.km)) spot = { city: s, km: d }
  }
  if (spot) return { ...spot, spot: true }
  let best = null
  for (const c of TOWNS) {
    const d = km(p, c)
    if (!best || d < best.km) best = { city: c, km: d }
  }
  return best ? { ...best, spot: false } : null
}

// 좁은 곳 → 그곳이 속한 도시. "서울 간 날"을 물으면 잠실에 머문 날도 센다(반대로 "잠실"을 물으면 서울은 세지 않는다).
const PARENT = {
  잠실: '서울', 여의도: '서울', 남산: '서울', 경복궁: '서울', '북촌 한옥마을': '서울', 김포공항: '서울',
  인천공항: '인천', 해운대: '부산', 광안리: '부산', 경포: '강릉', 서귀포: '제주', 성산: '제주', 한라산: '제주',
  '전주 한옥마을': '전주', 간사이공항: '오사카',
}
/** 이름 → 속한 도시 이름(도시면 자기 이름) */
export const parentOf = (name) => PARENT[name] ?? name
const PARENT_NAMES = Object.keys(PARENT).sort((a, b) => b.length - a.length)
/** 글 속의 도시 안 이름(잠실 · 남산 …)을 도시 이름으로 바꾼다. AI로 보내는 글에만 쓴다 */
export const toCities = (text) => PARENT_NAMES.reduce((s, name) => s.split(name).join(PARENT[name]), String(text ?? ''))

/**
 * 머문 곳 → 하나뿐인 이름 { name, city, km } | null.
 * 좁은 곳 반경 안이면 그 이름, 아니면 가장 가까운 도시(20km 안일 때만). 둘 다 아니면 이름 없음(null).
 */
export function stayPlace(p) {
  const hit = lookupCity(p)
  return hit && (hit.spot || hit.km <= STAY_KM) ? { name: hit.city.name, city: hit.city, km: hit.km } : null
}

const fmtKm = (n) => Math.round(n).toLocaleString('ko-KR')

/** 도시 이름 규칙: 20km 안(간 곳으로 세는 거리와 같다) "오사카", 150km 안 "오사카 근처", 더 멀면 "나라 · 집에서 n km" */
export function cityLabel(p, home = null) {
  const hit = lookupCity(p)
  if (!hit) return null
  if (hit.spot || hit.km <= STAY_KM) return hit.city.name
  if (hit.km <= AROUND_KM) return `${hit.city.name} 근처`
  const from = home ? km(home, p) : null
  return from != null ? `${hit.city.country} · ${fmtKm(from)}km` : hit.city.country
}

/** 그날의 대표 지점: 멀리 간 날은 집에서 가장 먼 방문지, 아니면 하루 경로·방문의 가운데 */
function keyPoint(day, home) {
  const visits = (day.visits ?? []).filter((v) => v.place !== 'home' && v.place !== 'work')
  if (home && visits.length) {
    let far = null
    for (const v of visits) {
      const d = km(home, v)
      if (!far || d > far.d) far = { v, d }
    }
    if (far.d >= 30) return far.v
  }
  const pts = day.track?.length ? day.track : day.visits ?? []
  if (!pts.length) return null
  let lat = 0
  let lon = 0
  for (const p of pts) {
    lat += p.lat
    lon += p.lon
  }
  return { lat: lat / pts.length, lon: lon / pts.length }
}

/** 파일에 적힌 이름 중 그날 가장 오래 머문 곳(집·회사는 이름이 이미 비어 있다) */
function fileName(day) {
  let best = null
  for (const v of day.visits ?? []) {
    if (!v.name) continue
    const stay = clipStay(v, day.date)
    if (!best || stay > best.stay) best = { name: v.name, stay }
  }
  return best?.name ?? null
}

/**
 * 일기 한 장의 장소 → { name, city, country, kind, landmark, color, km, lat, lon, fromFile } | null
 * name: 파일 이름 → 도시 이름 규칙 순서. city: 표의 도시 이름(근처·먼 곳이어도 가장 가까운 도시)
 */
export function dayPlace(day, home = null) {
  const p = keyPoint(day, home)
  if (!p) return null
  const hit = lookupCity(p)
  if (!hit) return null
  const label = cityLabel(p, home)
  const named = fileName(day)
  const near = hit.spot || hit.km <= NEAR_KM
  return {
    name: named ?? label,
    fromFile: Boolean(named),
    city: hit.city.name,
    country: hit.city.country,
    kind: near || hit.km <= AROUND_KM ? hit.city.kind : hit.city.country === '한국' ? 'city' : 'abroad',
    landmark: near ? hit.city.landmark : null,
    color: hit.city.color,
    km: Math.round(hit.km),
    lat: p.lat,
    lon: p.lon,
  }
}

// ---- AI 도우미 칸 이름(선택 동의를 켰을 때만) -------------------------------------------------
// 도시 표로 이름을 잘 붙이지 못한 먼 곳(표의 도시에서 30km 밖)만, 약 10km 칸으로 뭉갠 좌표를 서버로 보낸다.
// 집 근처(HOME_KM 안)는 보내지 않는다. 집을 추정하지 못했으면(home이 없으면) 어떤 칸도 보내지 않는다.
export const HOME_KM = 15

/** 좌표 → 약 10km 칸 { lat, lon } (소수 첫째 자리) */
export function cellOf(p) {
  return { lat: Math.round(p.lat * 10) / 10 + 0, lon: Math.round(p.lon * 10) / 10 + 0 }
}
export const cellKey = (c) => `${c.lat.toFixed(1)},${c.lon.toFixed(1)}`

/** 이 장소를 AI에게 이름 붙여 달라고 해도 되는지(파일 이름 없음 · 표에서 먼 곳 · 집 근처 아님) */
export function needsAiName(place, home = null) {
  if (!place || place.fromFile || !(place.km > NEAR_KM)) return false
  if (!home || !Number.isFinite(home.lat) || !Number.isFinite(home.lon)) return false
  return km(home, place) >= HOME_KM
}

/** names(Map 칸 → { name, country, kind })에 있는 칸이면 그 이름으로 바꾼 장소(fromAi), 아니면 그대로 */
export function withAiName(place, names, home = null) {
  if (!names?.size || !needsAiName(place, home)) return place
  const hit = names.get(cellKey(cellOf(place)))
  if (!hit?.name) return place
  return {
    ...place,
    name: hit.name,
    country: hit.country || place.country,
    kind: KINDS.includes(hit.kind) ? hit.kind : place.kind,
    fromAi: true,
  }
}

// 흔한 낱말과 같은 도시 이름(나라·파리·고양이의 고양…). 그 근처에 간 날이 있을 때만 장소로 본다.
export const AMBIGUOUS = new Set([
  '나라', '빈', '고양', '공주', '진도', '부여', '양산', '구미', '인제', '세종', '광명', '화성', '경주', '진주', '세부', '파리',
  '대구', '영주', '동해', '남해',
])
// 도시 이름 바로 뒤에 붙어도 되는 말(조사·장소 꼬리)
const AFTER = ['에서', '에는', '에선', '에', '엔', '은', '는', '이랑', '이', '가', '을', '를', '도', '랑', '하고', '의', '으로', '로', '까지', '부터', '근처', '쪽', '여행', '시', '역', '공항', '항', '갔', '다녀']
const HANGUL = /[가-힣]/

// 수를 세는 말: "이천 보", "이천걸음", "천안 km"처럼 숫자 낱말 뒤에 오면 도시 이름이 아니다
const COUNT_AFTER = /^\s*(보(?![러다고물기])|걸음|km|킬로|키로|미터|m(?![a-z]))/i

/** text의 at 자리에 있는 name이 낱말로 쓰였는지(앞은 낱말 시작, 뒤는 끝·조사) */
function asWord(q, at, name) {
  if (at > 0 && HANGUL.test(q[at - 1])) return false
  const rest = q.slice(at + name.length)
  if (COUNT_AFTER.test(rest)) return false
  return !rest || !HANGUL.test(rest[0]) || AFTER.some((a) => rest.startsWith(a))
}

/** 글 속에 나오는 표의 도시 이름들(긴 이름 먼저). "가평은?" → [가평]. 흔한 낱말과 같은 이름은 ambiguous로 표시한다. */
export function citiesInText(text) {
  const q = String(text ?? '')
  const out = []
  for (const c of [...CITIES].sort((a, b) => b.name.length - a.name.length)) {
    if (out.some((o) => o.name.includes(c.name))) continue
    let at = q.indexOf(c.name)
    while (at >= 0 && !asWord(q, at, c.name)) at = q.indexOf(c.name, at + 1)
    if (at >= 0) out.push({ ...c, ambiguous: AMBIGUOUS.has(c.name) })
  }
  return out
}

const staysOf = (day) => (day.visits?.length ? day.visits : day.place ? [day.place] : []).filter((p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lon))

/**
 * 그 곳에 "간 날"인지 → 그날 그곳에 머문 곳의 이름(예: 서울을 물었으면 '서울'이나 '잠실') | null(안 감).
 * 머문 곳(방문)마다 정한 이름(stayPlace)이 물어본 이름과 같거나 그 도시에 속하면 간 날이다. 기차·차로 지나가기만 한 경로 점은 세지 않는다.
 * 방문 기록이 하나도 없는 날만 그날의 대표 지점(day.place)으로 본다.
 */
export function stayedAt(day, name) {
  const names = staysOf(day).map((p) => stayPlace(p)?.name).filter(Boolean)
  return names.find((n) => n === name) ?? names.find((n) => parentOf(n) === name) ?? null
}

/** 간 날은 아니지만 그 곳에서 30km 안에 머문 곳 중 가장 가까운 것 → { name: 그곳 이름(없으면 null), km } | null */
export function nearestStay(day, city, limitKm = NEAR_KM) {
  let best = null
  for (const p of staysOf(day)) {
    const d = km(p, city)
    if (d <= limitKm && (!best || d < best.km)) best = { p, km: d }
  }
  return best ? { name: stayPlace(best.p)?.name ?? null, km: best.km } : null
}
