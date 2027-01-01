<script setup>
// 화면의 틀: 위는 하늘 장면(제목과 첫 내용), 아래는 하늘을 덮고 올라온 둥근 종이(카드들).
// 머리글(AppHeader)은 하늘 위에 떠 있으므로 그 높이(--head)만큼 비우고 시작한다.
import SkyScene from './SkyScene.vue'

defineProps({
  road: { type: Boolean, default: false }, // 친구들이 걷는 길까지 그린다
  center: { type: Boolean, default: false }, // 가운데 정렬한 글과 겹치지 않게 구름을 왼쪽으로
  flush: { type: Boolean, default: false }, // 아래 여백 없이(글 쓰는 칸이 바닥에 붙는 화면)
})
</script>

<template>
  <div class="frame" :class="{ 'frame--road': road, 'frame--flush': flush, 'frame--center': center }">
    <div class="frame__sky">
      <SkyScene :road="road" />
      <div class="wrap frame__in"><slot name="sky" /></div>
    </div>
    <div class="frame__sheet">
      <div class="wrap page"><slot /></div>
    </div>
  </div>
</template>

<style scoped>
.frame {
  --over: 36px; /* 종이가 하늘을 덮는 높이 */
  --land: calc(var(--over) + 18px);
  --light-k: 0.55;
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  min-height: 100dvh;
}
.frame--road {
  --road-b: 106px;
  --land: 214px;
  --light-k: 1;
}
.frame__sky {
  position: relative;
  z-index: 0;
  flex-shrink: 0;
  padding: calc(var(--head) + 14px) 0 calc(var(--land) + 48px);
  color: var(--sky-ink);
}
.frame--road .frame__sky {
  padding-top: var(--head);
  padding-bottom: 0;
}
.frame__sheet {
  position: relative;
  z-index: 1;
  flex: 1;
  margin-top: calc(var(--over) * -1);
  padding: 28px 0 72px;
  border-radius: var(--over) var(--over) 0 0;
  background: var(--bg);
}
.frame--center :deep(.sky__cloud--a) {
  --x: 19%;
  --y: 30%;
}
/* 낮은 하늘에서는 왼쪽 작은 구름이 제목 아래 글과 겹친다 */
.frame:not(.frame--road) :deep(.sky__cloud--c) {
  display: none;
}
.frame--flush .frame__sheet {
  display: flex;
  padding-bottom: 0;
}
@media (max-width: 860px) {
  .frame {
    --over: 28px;
    --land: calc(var(--over) + 12px);
  }
  .frame--road {
    --road-b: 76px;
    --land: 150px;
  }
  .frame__sky {
    padding-top: calc(var(--head) + 6px);
    padding-bottom: calc(var(--land) + 34px);
  }
  .frame--road .frame__sky {
    padding-top: var(--head);
    padding-bottom: 0;
  }
  .frame__sheet {
    padding: 16px 0 calc(104px + env(safe-area-inset-bottom, 0px));
  }
  .frame--flush .frame__sheet {
    padding-bottom: 0;
  }
}
</style>
