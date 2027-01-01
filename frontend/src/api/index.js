// 백엔드 API를 하나씩 부르는 함수. 화면은 이 함수만 쓴다.
// /api/me/… 는 로그인한 본인 것만 돌려준다(토큰은 client.js가 붙인다).
import { request } from './client.js'

/** 공개 설정: Firebase 웹 설정, 로그인 방법, AI 한도, 처리방침 주소 */
export const getConfig = () => request('/config/', { auth: false, timeout: 5000, retries: 2 })

/** 내 계정: 이름, 데이터 유무, 동기화 상태, 남은 AI 요약 횟수 */
export const getMe = () => request('/me/')

/** 내 통계 한 번에 */
export const getOverview = () => request('/me/overview/')

/** 최애 캐릭터(1~3초 걸릴 수 있음) */
export const getBuddies = () => request('/me/buddies/')

/**
 * 내 펫(산책 일기용): 앱 도감 순서의 펫 목록과 가진 펫, 데리고 다니는 펫, 날짜별로 같이 걸은 펫.
 * 백엔드가 본인 Firestore 기록을 사용자 토큰으로 읽는다(docs/api-spec.md).
 * { status, companion_id, pets: [{ id, name, owned, portrait }], days: { 'YYYY-MM-DD': 펫 id } }
 * 날짜와 펫 id만 오가고 위치는 없다.
 */
export const getPets = () => request('/me/pets/')

/** AI 요약 만들기 { force } */
export const postSummary = (force = false) => request('/me/summary/', { method: 'POST', body: force ? { force: true } : {} })

/** 내 기록 검색 { q, level, day_part, weekend, date_from, date_to, sort, page, size }. options: request의 { timeout, retries } */
export const searchRecords = (query = {}, options = {}) => request('/me/search/', { ...options, query })

/** AI 채팅(산책 일기는 닉네임 비교에만 쓴다). history: 앞에서 주고받은 말들 [{ q, a }]. options: request의 { timeout } */
export const askQuestion = (question, { history = [], ...options } = {}) => request('/me/ask/', { timeout: 60000, ...options, method: 'POST', body: { question, history } }) // AI가 기록을 다시 찾아보면 오래 걸릴 수 있다

// ---- 산책 일기 AI 도우미(docs/api-spec.md) ------------------------------------------------
// 그림과 숫자는 브라우저가 만들고 AI는 말과 목록 고르기만 맡는다. 실패하면 화면은 규칙 결과를 그대로 쓴다.
// 장소가 들어가는 것은 파일을 고를 때 선택 동의를 켠 사람만 부르고 consent: true를 붙인다(place-names · pet-pose는 늘, 묻기 · 일기 글은 scope: 'place'일 때)
const diaryPost = (path, body, timeout = 25000) => request(`/diary/${path}/`, { method: 'POST', auth: true, body, timeout })

/** 약 10km 칸 이름 { cells: [{ lat, lon }] } → { source, names: [{ lat, lon, name, country, kind }], note } */
export const diaryPlaceNames = (cells) => diaryPost('place-names', { consent: true, cells })

/** 장면 속 펫 자리 { scenes: [{ key, theme, season, night, place }] } → { source, placements: { key: {…} }, note } */
export const diaryPetPose = (scenes) => diaryPost('pet-pose', { consent: true, scenes })

/** 내 펫에게 묻기 { scope, question, draft, notes: [{ id, text }], history, speaker, nick, mate } → { source, answer, expression, sources, used, next, note } */
export const diaryAsk = (body) => diaryPost('ask', body)

/** 일기 글(화면 뒤에서 받으므로 서버가 기다리는 40초보다 조금 더 기다린다) { scope, items: [{ id, kind, notes, draft }], speaker, nick } → { source, items: { id: { talk, diary, note } }, note } */
export const diaryWrite = (body) => diaryPost('write', body, 45000)

/** 파이프라인 상태(로그인 없이) */
export const getPipelineStatus = () => request('/pipeline/status/', { auth: false })

export const getHealth = () => request('/health/', { auth: false })
