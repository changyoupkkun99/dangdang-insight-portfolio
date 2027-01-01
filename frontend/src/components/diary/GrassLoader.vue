<script setup>
// 읽는 동안 모찌가 풀밭을 달린다. 풀·구름은 왼쪽으로 흘러가고 모찌는 오른쪽을 보며 통통 뛴다(움직임 줄이기면 멈춘 그림).
import { MOCHI_PORTRAIT } from '../../lib/mochi.js'

defineProps({
  label: { type: String, default: '일기장을 펼치는 중이에요' },
  hint: { type: String, default: '' },
})

// 16×8칸 풀 조각(도트). 이어 붙여도 이음새가 안 보이게 좌우 끝을 맞췄다.
const TILE =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='16' height='8' shape-rendering='crispEdges'>" +
  "<rect width='16' height='8' fill='%2389a85a'/><rect y='0' width='16' height='2' fill='%23a6c46e'/>" +
  "<rect x='2' y='0' width='1' height='1' fill='%236f8f4e'/><rect x='7' y='1' width='1' height='1' fill='%236f8f4e'/>" +
  "<rect x='12' y='0' width='1' height='1' fill='%236f8f4e'/><rect x='4' y='4' width='1' height='1' fill='%236f8f4e'/>" +
  "<rect x='10' y='5' width='2' height='1' fill='%236f8f4e'/><rect x='14' y='3' width='1' height='1' fill='%23a6c46e'/></svg>"
const TUFT =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='40' height='6' shape-rendering='crispEdges'>" +
  "<rect x='3' y='3' width='1' height='3' fill='%236f8f4e'/><rect x='4' y='1' width='1' height='5' fill='%2389a85a'/><rect x='5' y='3' width='1' height='3' fill='%236f8f4e'/>" +
  "<rect x='24' y='2' width='1' height='4' fill='%2389a85a'/><rect x='25' y='4' width='1' height='2' fill='%236f8f4e'/>" +
  "<rect x='33' y='4' width='1' height='2' fill='%23f2c14e'/><rect x='32' y='3' width='3' height='1' fill='%23f2c14e'/></svg>"
</script>

<template>
  <div class="run" role="status">
    <div class="run__sky" aria-hidden="true">
      <span class="cloud cloud--a" />
      <span class="cloud cloud--b" />
    </div>
    <div class="run__dog" aria-hidden="true">
      <div class="run__bounce">
        <img class="run__mochi" :src="MOCHI_PORTRAIT" width="128" height="128" alt="" />
      </div>
      <span class="run__shadow" />
    </div>
    <div class="run__tufts" :style="{ backgroundImage: `url(&quot;${TUFT}&quot;)` }" aria-hidden="true" />
    <div class="run__ground" :style="{ backgroundImage: `url(&quot;${TILE}&quot;)` }" aria-hidden="true" />
    <p class="run__label">{{ label }}<span class="run__dots" aria-hidden="true">…</span></p>
    <p v-if="hint" class="run__hint">{{ hint }}</p>
  </div>
</template>

<style scoped>
.run {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  min-height: 380px;
  padding: 0;
  overflow: hidden;
  border-radius: 14px;
  background: var(--sky);
}
.run__sky {
  position: absolute;
  inset: 0;
}
.cloud {
  position: absolute;
  width: 72px;
  height: 18px;
  border-radius: 0;
  background: #fff;
  box-shadow:
    12px -10px 0 #fff,
    32px -10px 0 #fff,
    24px -18px 0 #fff;
  opacity: 0.9;
  animation: drift 22s linear infinite;
}
.cloud--a {
  top: 120px;
  left: 70%;
}
.cloud--b {
  top: 170px;
  left: 20%;
  transform: scale(0.7);
  animation-duration: 30s;
}
@keyframes drift {
  from {
    translate: 0 0;
  }
  to {
    translate: -140vw 0;
  }
}
.run__dog {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-bottom: -12px; /* 그림자가 땅 윗선에 걸치게 */
  z-index: 1;
}
.run__bounce {
  animation: hop 0.36s steps(2, jump-none) infinite alternate;
}
/* 2배 그림. 원래 왼쪽을 보니 뒤집고, 아래 빈 12칸(24px)은 당겨서 발끝이 땅에 닿게 한다 */
.run__mochi {
  position: relative; /* 그림자보다 위에 */
  display: block;
  margin-bottom: -24px;
  transform: scaleX(-1);
  image-rendering: pixelated;
}
@keyframes hop {
  from {
    transform: translateY(0);
  }
  to {
    transform: translateY(-10px);
  }
}
.run__shadow {
  width: 64px;
  margin-top: -4px;
  height: 8px;
  border-radius: 50%;
  background: rgba(32, 32, 32, 0.16);
}
.run__tufts,
.run__ground {
  width: 100%;
  image-rendering: pixelated;
  background-repeat: repeat-x;
  animation: scroll 0.8s linear infinite;
}
.run__tufts {
  height: 24px;
  background-size: 160px 24px;
  margin-top: -18px;
}
.run__ground {
  height: 96px;
  background-color: #89a85a; /* 풀 조각 아래는 같은 풀색으로 채운다 */
  background-size: 64px 32px;
  animation-name: scroll-ground;
  animation-duration: 0.32s; /* 풀 조각 64px ÷ 0.32초 = 덤불과 같은 빠르기 */
}
@keyframes scroll-ground {
  from {
    background-position-x: 0;
  }
  to {
    background-position-x: -64px;
  }
}
@keyframes scroll {
  from {
    background-position-x: 0;
  }
  to {
    background-position-x: -160px;
  }
}
.run__label {
  position: absolute;
  top: 36px;
  left: 0;
  right: 0;
  margin: 0;
  text-align: center;
  z-index: 1;
  font-weight: 800;
  color: var(--sky-ink);
}
.run__dots {
  display: inline-block;
  animation: blink 1s steps(2) infinite;
}
@keyframes blink {
  50% {
    opacity: 0.2;
  }
}
.run__hint {
  position: absolute;
  top: 62px;
  left: 0;
  right: 0;
  margin: 0;
  text-align: center;
  z-index: 1;
  font-size: 13px;
  color: var(--sky-ink-2);
}
@media (prefers-reduced-motion: reduce) {
  .cloud,
  .run__bounce,
  .run__tufts,
  .run__ground,
  .run__dots {
    animation: none;
  }
}
</style>
