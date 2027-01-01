// Node 25에는 --localstorage-file 없이 쓸 수 없는 전역 localStorage가 있어 jsdom의 것을 가린다.
// 테스트에서는 jsdom 창의 localStorage를 전역에 다시 건다.
if (typeof globalThis.localStorage?.getItem !== 'function' && globalThis.jsdom?.window?.localStorage) {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: globalThis.jsdom.window.localStorage,
  })
}

// jsdom에는 scrollTo가 없어 라우터의 스크롤 복원이 경고를 낸다.
if (typeof window !== 'undefined') window.scrollTo = () => {}

// jsdom에는 캔버스 그리기가 없어 getContext를 부를 때마다 경고를 낸다(언덕길 그림 HillWalk.vue). 그릴 곳이 없다고 답한다.
if (typeof HTMLCanvasElement !== 'undefined') HTMLCanvasElement.prototype.getContext = () => null
