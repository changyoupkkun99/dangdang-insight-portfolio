// 예시로 둘러보기: 로그인 없이 만든 자료로 모든 화면을 본다. client.js가 /me/… 요청만 여기로 돌린다.
// 서버에는 아무것도 보내지 않는다. 파이프라인 상태는 실제 값을 부르고, 서버가 없는 체험판에서만 예시 값을 쓴다.
import { ApiError } from '../api/client.js'
import { askIn, kstToday, makeBuddies, makeOverview, makePets, makeRecords, searchIn } from './data.js'
import { makePipeline } from './pipeline.js'

let cache = null
function world() {
  const today = kstToday()
  if (cache?.today !== today) {
    const records = makeRecords(today)
    cache = { today, records, overview: makeOverview(records), buddies: makeBuddies(today) }
  }
  return cache
}

export async function demoRequest(method, path, query, body) {
  const w = world()
  await new Promise((r) => setTimeout(r, path === '/me/ask/' ? 450 : 120))
  if (path === '/me/') {
    return { provider: null, display_name: '예시 산책러', has_data: true, sync: { stale: false, reason: null, last_sync_at: new Date().toISOString() }, ai_available: false, ai_remaining: 0 }
  }
  if (path === '/me/overview/') return w.overview
  if (path === '/me/buddies/') return w.buddies
  if (path === '/me/pets/') return makePets(w.records, w.buddies)
  if (path === '/me/search/') return searchIn(w.records, w.today, query)
  if (path === '/me/ask/' && method === 'POST') return askIn(w.records, w.today, w.overview, String(body?.question ?? ''), body?.history ?? [])
  if (path === '/pipeline/status/') return makePipeline(w.today)
  throw new ApiError({ status: 404, code: 'not_found', message: '예시에는 없는 기능이에요.' })
}
