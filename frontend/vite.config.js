import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'

// VITE_API_TARGET: dev 서버가 /api 요청을 넘길 Django 주소(기본 http://127.0.0.1:8000).
// VITE_DIARY_API_TARGET: (선택) 로그인 설정(/api/config/)과 산책 일기용 새 API(/api/me/pets/, /api/diary/)만 따로 넘길 주소.
//   예) 나머지는 운영 서버, 로그인 설정과 아직 배포 전인 일기 API는 내 컴퓨터의 Django로.
//   운영 서버가 답하지 않아도 로그인 버튼이 뜨고, /api/me/pets/의 앱 걸음과 펫은 붙는다.
// VITE_FIXTURES=1: 개발 서버에서만 예시 데이터와 가짜 로그인을 쓴다(src/dev/fixtures.js, 빌드에는 들어가지 않음).
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const apiTarget = env.VITE_API_TARGET || 'http://127.0.0.1:8000'
  const proxy = {}
  // 더 구체적인 경로를 먼저 둔다(앞에서부터 맞는 것을 쓴다).
  if (env.VITE_DIARY_API_TARGET) {
    for (const path of ['/api/config', '/api/me/pets', '/api/diary']) proxy[path] = { target: env.VITE_DIARY_API_TARGET, changeOrigin: true }
  }
  proxy['/api'] = { target: apiTarget, changeOrigin: true }

  return {
    base: '/',
    plugins: [vue()],
    server: {
      proxy,
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
    },
    test: {
      environment: 'jsdom',
      include: ['tests/**/*.test.js'],
      setupFiles: ['tests/setup.js'],
    },
  }
})
