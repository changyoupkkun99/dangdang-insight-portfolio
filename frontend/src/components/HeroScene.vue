<script setup>
// 내 통계 첫 장면과 그 아래 종이(기본 슬롯). 하늘에는 요약 한 줄과 두 숫자, 땅에는 함께 걷는 친구들이 최애부터 줄지어 걷는다.
// 요약은 들어오자마자 보인다(숫자로 만든 문장). AI를 쓸 수 있을 때만 'AI로 다시 쓰기'를 둔다.
import { computed, ref, shallowRef, watch } from 'vue'
import { postSummary } from '../api/index.js'
import { toApiError } from '../api/client.js'
import { useNarrow } from '../composables/useNarrow.js'
import { formatNumber } from '../lib/format.js'
import NumText from './NumText.vue'
import PageFrame from './PageFrame.vue'
import WalkingBuddy from './WalkingBuddy.vue'

const props = defineProps({
  me: { type: Object, required: true }, // overview.me
  latest: { type: Object, default: null }, // overview.latest_summary { source, summary }
  period: { type: String, default: '' },
  buddies: { type: Object, default: null }, // { status, buddies }
  buddyState: { type: String, default: 'loading' }, // loading | ready | error
  aiAvailable: { type: Boolean, default: false },
  remaining: { type: Number, default: null },
})
const emit = defineEmits(['remaining'])

const narrow = useNarrow(860)
const result = shallowRef(props.latest)
const loading = ref(false)
const note = ref('')
const left = ref(props.remaining)
watch(
  () => props.remaining,
  (v) => {
    if (typeof v === 'number') left.value = v
  },
)

const summary = computed(() => result.value?.summary ?? null)
const lines = computed(() => (summary.value?.lines ?? []).filter((l) => typeof l === 'string' && l.trim()))
const byAi = computed(() => ['ai', 'cache'].includes(result.value?.source))
const canWrite = computed(() => props.aiAvailable && !(typeof left.value === 'number' && left.value <= 0))

async function rewrite() {
  if (loading.value) return
  loading.value = true
  note.value = ''
  try {
    const r = await postSummary(byAi.value)
    result.value = r
    note.value = r.note ?? ''
    if (typeof r.remaining === 'number') {
      left.value = r.remaining
      emit('remaining', r.remaining)
    }
  } catch (e) {
    note.value = toApiError(e).message
  } finally {
    loading.value = false
  }
}

// 그림은 64칸이라 정수배로만 키운다: 최애 3배(폰 2배), 나머지 2배(폰 1배)
const walkers = computed(() =>
  (props.buddies?.buddies ?? []).slice(0, 5).map((b, i) => ({ ...b, size: i === 0 ? (narrow.value ? 128 : 192) : narrow.value ? 64 : 128 })),
)
const buddyNote = computed(() => {
  if (props.buddyState === 'error' || props.buddies?.status === 'unavailable') return '지금은 친구 기록을 불러올 수 없어요.'
  if (props.buddyState === 'ready' && !walkers.value.length) return '앱에서 함께 걷는 친구를 고르면 여기에서 같이 걸어요.'
  return ''
})
</script>

<template>
  <PageFrame road>
    <template #sky>
      <section class="hero" aria-labelledby="hero-title" :aria-busy="loading">
        <div class="hero__sky">
          <div class="hero__text">
            <p class="hero__period num">{{ period }}</p>
            <h1 id="hero-title" class="hero__title">{{ summary?.headline || '내 통계' }}</h1>
            <div class="hero__lines" data-test="summary-lines">
              <p v-for="(line, i) in lines" :key="i"><NumText :text="line" /></p>
            </div>
            <p v-if="byAi || canWrite || note" class="hero__ai">
              <span v-if="byAi" class="badge badge--ink" data-test="summary-badge">Claude Sonnet</span>
              <button v-if="canWrite" type="button" class="btn btn--small btn--glass" :disabled="loading" @click="rewrite">
                <span v-if="loading" class="spinner" aria-hidden="true" />{{ loading ? '쓰는 중이에요' : byAi ? '다시 쓰기' : 'AI로 다시 쓰기' }}
              </button>
              <span v-if="canWrite && typeof left === 'number' && !loading" class="hero__left num" data-test="summary-left">오늘 {{ left }}번 남았어요</span>
              <span v-if="note" role="status">{{ note }}</span>
            </p>
          </div>
          <dl class="hero__nums">
            <div>
              <dt>하루 평균</dt>
              <dd class="num" data-test="hero-avg">{{ formatNumber(me.avg_steps) }}<small>걸음</small></dd>
            </div>
            <div v-if="me.streak_days > 0">
              <dt>연속으로 걸은 날</dt>
              <dd class="num" data-test="hero-streak">{{ formatNumber(me.streak_days) }}<small>일</small></dd>
            </div>
          </dl>
        </div>

        <div class="hero__land">
          <ul v-if="walkers.length" class="parade" aria-label="함께 걷는 친구, 많이 걸은 순서">
            <li v-for="(b, i) in walkers" :key="b.id" class="parade__one" :class="{ 'parade__one--top': i === 0 }" :data-test="i === 0 ? 'buddy-top' : undefined">
              <WalkingBuddy class="parade__sprite" :walk="b.walk" :portrait="b.portrait || ''" :size="b.size" :style="{ '--s': `${b.size}px` }" />
              <p class="parade__name">{{ b.name }} <span>Lv.{{ b.level }}</span></p>
              <p class="parade__steps num">{{ formatNumber(b.steps) }}<template v-if="i === 0"> 함께 걸음</template></p>
            </li>
          </ul>
          <p v-else-if="buddyNote" class="hero__note" data-test="buddy-note">{{ buddyNote }}</p>
        </div>
      </section>
    </template>
    <slot />
  </PageFrame>
</template>

<style scoped>
.hero {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 4px;
  min-height: 512px;
}
.hero p {
  margin: 0;
}
.hero__sky {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 32px;
  padding-top: 20px;
}
.hero__text {
  min-width: 0;
}
.hero__period {
  font-size: 15px;
  font-weight: 500;
  color: var(--sky-ink-2);
}
.hero__title {
  margin: 4px 0 12px;
  font-size: 60px;
  font-weight: 800;
  line-height: 1.12;
  letter-spacing: -0.045em;
}
.hero__lines p {
  font-size: 20px;
  line-height: 1.6;
  letter-spacing: -0.01em;
  color: var(--sky-ink-2);
}
.hero__lines :deep(strong) {
  color: var(--sky-ink);
  font-weight: 800;
}
.hero .hero__ai {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  margin-top: 14px;
  font-size: 14px;
  color: var(--sky-ink-2);
}
.hero__nums {
  display: flex;
  flex-shrink: 0;
  gap: 40px;
  margin: 0;
  text-align: right;
}
.hero__nums dt {
  font-size: 15px;
  font-weight: 500;
  color: var(--sky-ink-2);
}
.hero__nums dd {
  margin: 4px 0 0;
  font-size: 60px;
  font-weight: 800;
  line-height: 1.12;
  letter-spacing: -0.045em;
}
.hero__nums small {
  margin-left: 3px;
  font-size: 19px;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.hero__land {
  position: relative;
  min-height: 120px;
}
/* 최애가 맨 앞(왼쪽)에서 걷고 나머지가 따라온다. 발은 그림 높이의 80%쯤이라 그만큼 내려 길 가운데를 밟게 한다. */
.parade {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 8px;
  margin: 0 12px 0 -28px;
  padding: 0 0 48px;
  list-style: none;
  color: var(--land-ink);
}
.parade__one {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 128px;
  text-align: center;
}
.parade__sprite {
  position: relative;
  margin-bottom: calc(var(--s) * -0.2 + 42px);
}
.parade__name {
  font-size: 16px;
  font-weight: 800;
  line-height: 24px;
  white-space: nowrap;
}
.parade__name span,
.parade__steps {
  font-size: 14px;
  font-weight: 500;
  line-height: 20px;
  color: var(--land-ink-2);
  white-space: nowrap;
}
.parade__one--top .parade__name {
  font-size: 18px;
}
.hero .hero__note {
  position: absolute;
  bottom: 56px;
  left: 0;
  font-size: 16px;
  color: var(--land-ink);
}
/* 밤에는 친구들도 어둑하게(앱과 같다) */
:global([data-sky='night'] .parade__sprite) {
  filter: brightness(0.84) saturate(0.86);
}
@media (max-width: 860px) {
  .hero {
    min-height: 0;
  }
  .hero__sky {
    flex-direction: column;
    gap: 14px;
    padding: 10px 4px 0;
  }
  .hero__period {
    font-size: 13px;
  }
  .hero__title {
    margin: 2px 0 8px;
    font-size: 36px;
  }
  .hero__lines p {
    font-size: 16px;
    line-height: 1.55;
  }
  .hero__nums {
    gap: 28px;
    text-align: left;
  }
  .hero__nums dt {
    font-size: 13px;
  }
  .hero__nums dd {
    margin-top: 0;
    font-size: 36px;
  }
  .hero__nums small {
    font-size: 15px;
  }
  .hero__land {
    min-height: 150px;
  }
  .parade {
    gap: 0;
    margin: 12px -8px 0 -14px;
    padding-bottom: 36px;
  }
  .parade__one {
    min-width: 0;
  }
  .parade__sprite {
    margin-bottom: calc(var(--s) * -0.2 + 26px);
  }
  /* 그림 둘레의 빈칸만큼 겹쳐 좁은 폰(360px)에서도 다섯이 다 들어온다 */
  .parade__one:not(.parade__one--top) {
    margin: 0 -8px;
  }
  .parade__name,
  .parade__one--top .parade__name {
    font-size: 13px;
    line-height: 18px;
  }
  .parade__name span,
  .parade__steps {
    font-size: 12px;
    line-height: 16px;
    letter-spacing: -0.02em;
  }
  .parade__one:not(.parade__one--top) .parade__name span {
    display: none;
  }
  .hero .hero__note {
    bottom: 44px;
    font-size: 14px;
  }
}
@media (max-width: 380px) {
  .parade__one:not(.parade__one--top) {
    margin: 0 -12px;
  }
}
</style>
