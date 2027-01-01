// 서버 없이 여는 체험판(npm run build:demo): 예시로만 열리고, 어떤 요청도 밖으로 나가지 않는다.
import { createMemoryHistory } from 'vue-router'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.stubEnv('VITE_STATIC_DEMO', '1')
const fetchMock = vi.fn()
vi.stubGlobal('fetch', fetchMock)

const { diaryAsk, getMe, getOverview, getPipelineStatus } = await import('../../src/api/index.js')
const { demo, setDemo } = await import('../../src/lib/demo.js')
const { createAppRouter } = await import('../../src/router.js')

beforeEach(() => fetchMock.mockReset())
afterAll(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('체험판', () => {
  it('늘 예시로 열려 있고 끌 수 없다', () => {
    setDemo(false)
    expect(demo.on).toBe(true)
  })

  it('내 통계와 파이프라인은 예시 값으로 답하고 서버를 부르지 않는다', async () => {
    expect((await getMe()).display_name).toBe('예시 산책러')
    expect((await getOverview()).me).toBeTruthy()
    const pipeline = await getPipelineStatus()
    expect(pipeline.stages.map((s) => s.key)).toEqual(['collect', 'kafka', 'flink', 'hdfs', 'batch', 'search', 'recommend'])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('AI 도우미처럼 예시에 없는 기능은 요청을 보내지 않고 실패로 알린다(화면은 규칙 답을 쓴다)', async () => {
    await expect(diaryAsk({ question: '나는 어떤 산책러야?' })).rejects.toMatchObject({ status: 404 })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('로그인 화면 대신 내 통계를 연다', async () => {
    const router = createAppRouter(createMemoryHistory())
    await router.push('/login')
    expect(router.currentRoute.value.name).toBe('home')
    await router.push('/diary')
    expect(router.currentRoute.value.name).toBe('diary')
  })
})
