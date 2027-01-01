// 서버 없이 여는 체험판인가(npm run build:demo). 예시 기록으로만 열리고 어떤 요청도 밖으로 보내지 않는다.
export const STATIC_DEMO = import.meta.env.VITE_STATIC_DEMO === '1'
