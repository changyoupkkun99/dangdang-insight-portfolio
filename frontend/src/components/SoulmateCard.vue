<script setup>
// 걸음 소울메이트: 걷는 패턴이 가장 비슷한 산책러 한 명의 닉네임, 비슷한 정도와 이유.
// 상대의 걸음 수는 보이지 않는다. 장면에서 걷는 친구는 내 최애 캐릭터다.
// 넓은 화면은 왼쪽 장면(첫 화면과 같은 하늘) + 오른쪽 그래프 세 개, 휴대폰은 장면 아래에서 그래프를 옆으로 넘긴다.
import { useNarrow } from '../composables/useNarrow.js'
import SkyScene from './SkyScene.vue'
import SoulmateMatch from './SoulmateMatch.vue'
import WalkingBuddy from './WalkingBuddy.vue'

defineProps({
  mate: { type: Object, default: null }, // { nickname, score, reasons, match }
  buddy: { type: Object, default: null }, // 내 최애 캐릭터 { name, portrait, walk }
})
const narrow = useNarrow(860)
const pct = (v) => `${Math.round(v * 100)}%`
</script>

<template>
  <div class="mate">
    <div v-if="mate" class="mate__row" :class="{ 'mate__row--alone': !mate.match }">
      <div class="mate__scene">
        <SkyScene class="mate__stage" road />
        <div class="mate__side">
          <p class="mate__lead">나와 가장 비슷하게 걷는 사람</p>
          <p class="mate__name" data-test="soulmate-name">{{ mate.nickname }}</p>
          <p class="mate__score">걷는 패턴 <strong class="num">{{ pct(mate.score) }}</strong> 비슷</p>
          <ul v-if="mate.reasons?.length" class="mate__reasons" aria-label="비슷한 이유">
            <li v-for="(r, i) in mate.reasons" :key="i">{{ r }}</li>
          </ul>
        </div>
        <WalkingBuddy
          v-if="buddy"
          class="mate__buddy"
          :walk="buddy.walk"
          :portrait="buddy.portrait || ''"
          :size="narrow ? 128 : 192"
          :style="{ '--s': narrow ? '128px' : '192px' }"
          :alt="`걷는 ${buddy.name}`"
        />
      </div>
      <SoulmateMatch v-if="mate.match" :match="mate.match" :nickname="mate.nickname" />
    </div>
    <p v-else class="muted" data-test="soulmate-none">아직 소울메이트를 찾지 못했어요. 최근 28일 중 7일 이상 걸으면 매일 새벽에 찾아봐요.</p>
    <p class="mate__note">랭킹에 참여한 사람끼리 닉네임과 걷는 때의 비율만 서로 보여요. 앱에서 랭킹 공개를 끄면 나도 빠져요.</p>
  </div>
</template>

<style scoped>
.mate {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.mate p {
  margin: 0;
}
.mate__row {
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  gap: 16px;
}
.mate__row--alone {
  grid-template-columns: minmax(0, 1fr);
}
.mate__scene {
  --dot: 3px;
  --road-b: 14px;
  --land: 104px;
  --light-x: 74%;
  --light-k: 0.55;
  position: relative;
  z-index: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-height: 400px;
  border-radius: 24px;
  color: var(--sky-ink);
  overflow: hidden;
}
/* 좁은 장면이라 구름은 뺀다 */
.mate__scene :deep(.sky__cloud) {
  display: none;
}
.mate__buddy {
  position: relative;
  align-self: center;
  margin: -12px 0 calc(var(--s) * -0.2 + 42px);
}
:global([data-sky='night'] .mate__buddy) {
  filter: brightness(0.84) saturate(0.86);
}
.mate__side {
  position: relative;
  padding: 22px 24px 0;
}
.mate .mate__lead {
  font-size: 15px;
  font-weight: 500;
  color: var(--sky-ink-2);
}
.mate .mate__name {
  margin: 2px 0 4px;
  font-size: 32px;
  font-weight: 800;
  line-height: 1.2;
  letter-spacing: -0.035em;
  overflow-wrap: anywhere;
}
.mate .mate__score {
  font-size: 17px;
  color: var(--sky-ink-2);
}
.mate__score strong {
  color: var(--sky-ink);
  font-size: 24px;
  font-weight: 800;
  letter-spacing: -0.02em;
}
.mate__reasons {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
}
.mate__reasons li {
  padding: 5px 12px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.78);
  color: var(--ink);
  font-size: 14px;
  font-weight: 600;
}
.mate .mate__note {
  font-size: 13px;
  color: var(--ink-3);
}
@media (max-width: 1000px) {
  .mate__row {
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
  }
  .mate__scene {
    --dot: 2px;
    --road-b: 10px;
    --land: 74px;
    --light-x: 84%;
    flex-direction: row;
    min-height: 224px;
  }
  .mate__buddy {
    flex-shrink: 0;
    align-self: flex-end;
    margin: 0 4px calc(var(--s) * -0.2 + 29px) -28px;
  }
  .mate__side {
    flex: 1;
    min-width: 0;
    padding: 18px 0 78px 20px;
  }
  .mate .mate__lead {
    font-size: 13px;
  }
  .mate .mate__name {
    font-size: 25px;
  }
  .mate .mate__score {
    font-size: 15px;
  }
  .mate__score strong {
    font-size: 20px;
  }
  .mate__reasons {
    gap: 4px;
    margin-top: 8px;
  }
  .mate__reasons li {
    padding: 3px 10px;
    font-size: 12px;
  }
}
</style>
