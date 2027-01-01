<script setup>
// 돌아보기의 상장(펼친 두 쪽). 왼쪽: 고른 상장 한 장을 다이어리에 붙인 모습(상장 · 그날 사진 · 뜯어낸 달력), 아직이면 붙일 자리.
// 오른쪽: 상장첩(모두)과 곧 받을 상장. 상장은 lib/awards.js가 이 브라우저 안의 일기에서 계산한다.
import { computed } from 'vue'
import { frameImage } from '../../lib/awardArt.js'
import { leftText, progressPct } from '../../lib/awards.js'
import { amountText, rang } from '../../lib/diary.js'
import { MOCHI_PORTRAIT } from '../../lib/mochi.js'
import AwardArt from './AwardArt.vue'
import LeafCal from './LeafCal.vue'
import MedalArt from './MedalArt.vue'
import NextAward from './NextAward.vue'
import PixIcon from './PixIcon.vue'
import PolaCard from './PolaCard.vue'
import TierTabs from './TierTabs.vue'

const props = defineProps({
  awards: { type: Object, required: true }, // lib/awards.js buildAwards 결과
  picked: { type: String, default: null }, // 고른 상장 id(없으면 가장 최근에 받은 상장)
  days: { type: Array, default: () => [] },
  nick: { type: String, default: null },
  awardNotes: { type: Object, default: () => ({}) }, // 상장 id → AI가 쓴 쪽지 한 줄(없으면 누구랑 몇 걸음 걸었는지)
})
const emit = defineEmits(['update:tier', 'update:picked', 'jump'])
const WAIT_MAX = 3

const md = (iso) => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`
const a = computed(() => props.awards.list.find((x) => x.id === props.picked) ?? props.awards.latest ?? props.awards.wait[0] ?? props.awards.list[0])
const day = computed(() => props.days.find((d) => d.date === a.value.at) ?? null)
const index = computed(() => props.awards.list.indexOf(a.value))
const mate = computed(() => (day.value?.pet && !day.value.pet.assumed ? rang(day.value.pet.name) : ''))
const frame = { '--frame': frameImage() }
</script>

<template>
  <section class="leaf leaf--fill">
    <TierTabs class="tabs" tier="awards" @update:tier="(t) => emit('update:tier', t)" />
    <div class="board desk grow">
      <template v-if="a.at">
        <div class="paste">
          <span class="tape paste__l" aria-hidden="true" />
          <span class="tape paste__r" aria-hidden="true" />
          <article class="cert" :style="frame">
            <span class="cert__no">제 {{ a.no }}호</span>
            <MedalArt :art="a.art" :tier="a.tier" :size="80" />
            <h2 class="cert__t hand">{{ a.name }}</h2>
            <p v-if="nick" class="cert__who"><b class="hand">{{ nick }}</b> 님</p>
            <p class="cert__body">{{ a.body }}</p>
            <p class="cert__date">{{ a.at.slice(0, 4) }}년 {{ md(a.at) }}</p>
            <div class="cert__by hand">
              <img :src="MOCHI_PORTRAIT" width="64" height="64" alt="" />산책대장 모찌
              <span class="cert__seal" aria-hidden="true"><PixIcon name="paw" :size="30" color="#c0392b" /></span>
            </div>
          </article>
        </div>
        <div class="keep">
          <PolaCard as="div" size="big" :index="index" :title="`${md(a.at)}의 우리`"><AwardArt :id="a.id" :icon="a.art" :portrait="a.pet?.portrait" /></PolaCard>
          <div class="jot">
            <LeafCal class="jot__cal" :date="a.at" />
            <p v-if="awardNotes[a.id]" class="hand jot__t">{{ awardNotes[a.id] }}</p>
            <p v-else-if="day" class="hand jot__t">{{ mate }}<br v-if="mate" />{{ amountText(day, 'steps') }} 걸은 날</p>
            <button type="button" class="cbtn cbtn--small" @click="emit('jump', a.at)">그날 장 보기</button>
          </div>
        </div>
      </template>
      <div v-else class="slot">
        <MedalArt :art="a.art" :tier="a.tier" :size="100" off />
        <h2 class="leaf__title hand">{{ a.name }}</h2>
        <p>여기에 붙일 자리예요.<br />{{ leftText(a) }} 남았어요!</p>
      </div>
    </div>
  </section>

  <section class="leaf leaf--plain leaf--fill">
    <p class="leaf__kicker">상장첩</p>
    <h2 class="leaf__title hand">{{ awards.list.length }}장 중 {{ awards.got.length }}장을 모았어요</h2>
    <div class="board album" :class="{ 'album--five': awards.list.length > 12 }">
      <PolaCard
        v-for="(x, i) in awards.list"
        :key="x.id"
        size="small"
        :index="i"
        :empty="!x.at"
        :class="{ 'album__on': x.id === a.id }"
        :aria-pressed="String(x.id === a.id)"
        :title="x.name"
        :caption="x.at ? md(x.at) : `${Math.floor(progressPct(x))}% 모았어요`"
        @click="emit('update:picked', x.id)"
      >
        <AwardArt :id="x.id" :icon="x.art" :portrait="x.pet?.portrait" />
      </PolaCard>
    </div>
    <template v-if="awards.wait.length">
      <h3 class="leaf__sub">곧 받을 상장</h3>
      <div class="waits"><NextAward v-for="x in awards.wait.slice(0, WAIT_MAX)" :key="x.id" :award="x" /></div>
    </template>
  </section>
</template>

<style scoped>
.tabs {
  margin-bottom: 16px;
}
.desk {
  gap: 26px;
  padding: 26px 22px 22px;
}
.paste {
  position: relative;
  display: flex;
  flex: 1 1 auto;
  transform: rotate(-0.7deg);
  filter: drop-shadow(0 4px 8px rgba(58, 46, 38, 0.18));
}
.paste > .tape {
  position: absolute;
  z-index: 1;
  width: 96px;
  height: 26px;
}
.paste__l {
  top: -9px;
  left: -18px;
  --tp: var(--tape-1);
  transform: rotate(-24deg);
}
.paste__r {
  top: -7px;
  right: -18px;
  --tp: var(--tape-2);
  transform: rotate(22deg);
}
/* 상장 종이: 금줄 테두리는 그림(border-image) */
.cert {
  position: relative;
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-width: 0;
  padding: 14px 14px 10px;
  border: 27px solid transparent;
  border-image: var(--frame) 12 / 27px round;
  background:
    linear-gradient(#fffdf5, #fffdf5) padding-box,
    #e9b949 border-box;
  text-align: center;
  image-rendering: pixelated;
}
.cert__no {
  position: absolute;
  top: 2px;
  left: 6px;
  font-size: 13px;
  color: #74592c;
}
.cert__t {
  margin: 8px 0;
  font-size: 32px;
  font-weight: 700;
  line-height: 1.35;
  word-break: keep-all;
}
.cert__who {
  align-self: flex-end;
  margin: 0 0 8px;
  font-size: 16px;
}
.cert__who b {
  font-size: 20px;
  overflow-wrap: anywhere;
}
.cert__body {
  max-width: 25em;
  margin: 0 0 10px;
  font-size: 16px;
  line-height: 1.8;
  word-break: keep-all;
}
.cert__date {
  margin: 0 0 2px;
}
.cert__by {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 18px;
  font-weight: 700;
}
.cert__by img {
  margin: -12px -4px -8px 0;
  image-rendering: pixelated;
}
.cert__seal {
  display: grid;
  place-items: center;
  width: 46px;
  height: 46px;
  border: 3px solid #c0392b;
  opacity: 0.9;
  transform: rotate(-5deg);
}
.keep {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
  gap: 24px;
  align-items: center;
}
.jot {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
}
.jot__t {
  margin: 0;
  font-size: 16px;
  line-height: 1.7;
  word-break: keep-all;
}
.slot {
  display: grid;
  flex: 1;
  place-content: center;
  justify-items: center;
  gap: 14px;
  min-height: 420px;
  border: 2px dashed #b9a897;
  border-radius: 6px;
  text-align: center;
}
.slot p {
  margin: 0;
  color: var(--pen-2);
}
.album {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 20px 12px;
  align-items: start;
  margin-top: 14px;
  padding: 22px 16px 20px;
}
.album--five {
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 20px 9px;
  padding-inline: 12px;
}
.album__on {
  background: var(--hit);
  box-shadow:
    0 0 0 2px var(--ink),
    0 5px 12px rgba(58, 46, 38, 0.14);
}
@media (max-width: 820px) {
  .keep {
    max-width: 560px;
  }
}
@media (max-width: 520px) {
  .desk {
    padding: 24px 12px 18px;
  }
  .cert {
    padding: 6px 4px;
    border-width: 21px;
    border-image-width: 21px;
  }
  .cert__t {
    font-size: 25px;
  }
  .cert__body {
    font-size: 15px;
  }
  .cert__by {
    font-size: 15px;
  }
  .keep {
    gap: 16px;
  }
  .paste__l {
    left: -8px;
  }
  .paste__r {
    right: -8px;
  }
  .album,
  .album--five {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 18px 8px;
    padding: 20px 10px 16px;
  }
}
</style>
