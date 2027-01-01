<script setup>
// 하늘 장면(배경): 하늘, 해나 달, 구름, 언덕 두 겹, 풀밭, 그리고 걷는 화면이면 벽돌길.
// 색과 그림은 styles/sky.css가 시간대에 맞춰 고른다. 부모가 정하는 값: --land(땅 높이), --road-b(길 아래 끝 높이).
// 움직이는 것은 길과 풀밭뿐이고 도트 한 칸씩 옮긴다(앱과 같다). 움직임 줄이기 설정이면 모두 멈춘다.
defineProps({
  road: { type: Boolean, default: false },
})
</script>

<template>
  <div class="sky" aria-hidden="true">
    <span class="sky__stars" />
    <span class="sky__light" />
    <span class="sky__cloud sky__cloud--a" />
    <span class="sky__cloud sky__cloud--b" />
    <span class="sky__cloud sky__cloud--c" />
    <span class="sky__hill sky__hill--far" />
    <span class="sky__hill sky__hill--near" />
    <span class="sky__land"><span v-if="road" class="sky__meadow" /></span>
    <span v-if="road" class="sky__road" />
  </div>
</template>

<style scoped>
.sky {
  position: absolute;
  inset: 0;
  z-index: -1;
  overflow: hidden;
  background: var(--sky);
}
.sky span {
  position: absolute;
  display: block;
  image-rendering: crisp-edges;
  image-rendering: pixelated;
}
.sky .sky__stars {
  inset: 0 0 var(--land) 0;
  background: var(--stars) 0 0 / calc(var(--dot) * 180) auto;
}
/* 해·달: 한 칸이 도트 두 칸 */
.sky__light {
  bottom: calc(var(--land) + var(--light-up) * var(--light-k, 1));
  left: var(--light-x);
  width: calc(var(--dot) * 20);
  height: calc(var(--dot) * 20);
  background: var(--light-img) center / contain no-repeat;
}
.sky__light::before {
  content: '';
  position: absolute;
  z-index: -1;
  inset: calc(var(--dot) * -36);
  border-radius: 50%;
  background: radial-gradient(closest-side, var(--light-glow), transparent);
}
.sky__cloud {
  top: var(--y);
  left: var(--x);
  background: var(--cloud-1) 0 0 / contain no-repeat;
  width: calc(var(--dot) * 34);
  height: calc(var(--dot) * 18);
}
.sky__cloud--a {
  --x: 41%;
  --y: 24%;
}
.sky__cloud--b {
  --x: 90%;
  --y: 38%;
  background-image: var(--cloud-2);
  width: calc(var(--dot) * 26);
  height: calc(var(--dot) * 16);
}
.sky__cloud--c {
  --x: 2%;
  --y: 52%;
  background-image: var(--cloud-2);
  width: calc(var(--dot) * 26);
  height: calc(var(--dot) * 16);
}
.sky__hill {
  right: 0;
  bottom: calc(var(--land) - var(--dot) * 3);
  left: 0;
  background-repeat: repeat-x;
  background-position: center bottom;
}
.sky__hill--far {
  height: calc(var(--dot) * 52);
  background-image: var(--hill-far);
  background-size: calc(var(--dot) * 480) auto;
}
.sky__hill--near {
  height: calc(var(--dot) * 45);
  background-image: var(--hill-near);
  background-size: calc(var(--dot) * 360) auto;
}
.sky__land {
  right: 0;
  bottom: 0;
  left: 0;
  height: var(--land);
  background: var(--land-fill);
}
/* 친구가 왼쪽을 보고 걸으니 땅은 오른쪽으로 흐른다. 멀리 있는 풀밭은 길보다 느리다. */
.sky__meadow {
  top: calc(var(--dot) * 4);
  right: 0;
  left: calc(var(--dot) * -200);
  height: calc(var(--dot) * 16);
  background: var(--meadow) 0 0 / calc(var(--dot) * 200) auto repeat-x;
  animation: pass 40s steps(200) infinite;
  --by: calc(var(--dot) * 200);
}
.sky__road {
  right: 0;
  bottom: calc(var(--road-b) - var(--dot) * 3);
  left: calc(var(--dot) * -146);
  height: calc(var(--dot) * 18);
  background: var(--road) 0 0 / calc(var(--dot) * 146) auto repeat-x;
  animation: pass 16s steps(146) infinite;
  --by: calc(var(--dot) * 146);
}
/* 좁은 화면에서는 글과 겹치지 않는 자리에 하나만 */
@media (max-width: 860px) {
  /* 좁은 화면은 글이 왼쪽을 채우므로 해와 달을 오른쪽 언덕 위에 띄운다 */
  .sky .sky__light {
    bottom: calc(var(--land) + 30px);
    left: 86%;
  }
  .sky .sky__cloud--a,
  .sky .sky__cloud--c {
    display: none;
  }
  .sky__cloud--b {
    --x: 86%;
    --y: 16%;
  }
}
@keyframes pass {
  to {
    transform: translateX(var(--by));
  }
}
@media (prefers-reduced-motion: reduce) {
  .sky__meadow,
  .sky__road {
    animation: none;
  }
}
</style>
