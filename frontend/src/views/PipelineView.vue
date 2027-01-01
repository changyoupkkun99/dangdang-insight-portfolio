<script setup>
// 파이프라인(로그인 없이): 1분마다 흐르는 길(수집기 → Kafka → Flink → Elasticsearch)과
// 새벽에 한 번 도는 길(HDFS → Spark → 추천)을 나눠 보여 준다. 20초마다 새로 받는다.
import { computed, ref, watch } from 'vue'
import { getPipelineStatus } from '../api/index.js'
import BatchTimeline from '../components/BatchTimeline.vue'
import FlowNode from '../components/FlowNode.vue'
import PageFrame from '../components/PageFrame.vue'
import Panel from '../components/Panel.vue'
import StateBlock from '../components/StateBlock.vue'
import { useAsync } from '../composables/useAsync.js'
import { useInterval } from '../composables/useInterval.js'
import { useNow } from '../composables/useNow.js'
import { formatNumber, formatRelative, formatTime } from '../lib/format.js'
import { SYNC_REASON } from '../lib/labels.js'

const status = useAsync(getPipelineStatus)
const now = useNow(10000)
useInterval(() => status.reload(), 20000)

const data = computed(() => status.data.value)
const byKey = computed(() => Object.fromEntries((data.value?.stages ?? []).map((s) => [s.key, s])))
const isNum = (v) => typeof v === 'number' && Number.isFinite(v)
const n = (v) => formatNumber(Number(v) || 0)
const ago = (v) => (v ? formatRelative(v, now.value) : '')

// 처음 본 숫자를 기억해 두고, 열어 둔 동안 늘어난 만큼 보여 준다
const first = ref({})
watch(byKey, (map) => {
  for (const s of Object.values(map)) if (isNum(s.count) && !(s.key in first.value)) first.value[s.key] = s.count
})
const gain = (key) => (isNum(byKey.value[key]?.count) ? byKey.value[key].count - (first.value[key] ?? byKey.value[key].count) : 0)

const listOf = (key) => (Array.isArray(byKey.value[key]?.detail) ? byKey.value[key].detail : [])
const objOf = (key) => (byKey.value[key]?.detail && !Array.isArray(byKey.value[key].detail) ? byKey.value[key].detail : {})
const LINES = {
  collect: () => (byKey.value.collect.latest_at ? `${ago(byKey.value.collect.latest_at)}에 확인` : ''),
  kafka: () => (listOf('kafka').length ? `토픽 ${listOf('kafka').length}개` : ''),
  flink: () => (isNum(objOf('flink').walkers) ? `산책러 ${n(objOf('flink').walkers)}명의 기록` : ''),
  search: () => (byKey.value.search.latest_at ? `${ago(byKey.value.search.latest_at)}에 색인` : ''),
  hdfs: () => (isNum(objOf('hdfs').day_folders) ? `날짜 ${n(objOf('hdfs').day_folders)} · 월 ${n(objOf('hdfs').month_folders)}` : ''),
  batch: () => (byKey.value.batch.latest_at ? `${ago(byKey.value.batch.latest_at)}에 끝남` : ''),
  recommend: () => (isNum(objOf('recommend').patterns) ? `패턴 ${n(objOf('recommend').patterns)}명 비교` : ''),
}
const WHAT = {
  collect: '새 걸음을 1분마다 확인',
  kafka: '걸음 메시지를 순서대로 보관',
  flink: '중복을 걸러 PostgreSQL에 저장',
  search: '말로 찾을 수 있게 색인',
  hdfs: '모든 날을 파일로 보관',
  batch: '평균·또래·추세 계산',
  recommend: '걷는 패턴이 닮은 사람 찾기',
}
const LANES = [
  { key: 'live', title: '1분마다', keys: ['collect', 'kafka', 'flink', 'search'] },
  { key: 'night', title: '매일 새벽 3시 30분', keys: ['hdfs', 'batch', 'recommend'] },
]
const lanes = computed(() =>
  LANES.map((l) => ({ ...l, nodes: l.keys.map((k) => byKey.value[k]).filter(Boolean).map((s) => ({ stage: s, what: WHAT[s.key], line: LINES[s.key]?.() ?? '', gain: gain(s.key) })) })).filter((l) => l.nodes.length),
)
const stages = computed(() => data.value?.stages ?? [])
const okCount = computed(() => stages.value.filter((s) => s.status === 'ok').length)
const headline = computed(() => (okCount.value === stages.value.length ? '모두 잘 돌고 있어요' : `${stages.value.length - okCount.value}곳을 확인해야 해요`))

const ai = computed(() => data.value?.ai ?? null)
const sync = computed(() => data.value?.sync ?? null)
const usd = (v) => (isNum(v) ? `$${v.toFixed(2)}` : '-')
const budget = computed(() => (ai.value?.month_budget_usd > 0 ? Math.min(100, Math.max(0, (100 * (ai.value.month_spent_usd ?? 0)) / ai.value.month_budget_usd)) : 0))
</script>

<template>
  <PageFrame>
    <template #sky>
      <p class="sky__kicker">파이프라인</p>
      <h1 class="sky__title">{{ stages.length ? headline : '걸음이 흐르는 길' }}</h1>
      <p v-if="data?.generated_at" class="pipe__stamp num">{{ formatTime(data.generated_at, { seconds: true }) }} 기준</p>
    </template>

    <Panel>
      <StateBlock :state="status.status.value" :error="status.error.value" :rows="4" @retry="status.run()">
        <section v-for="lane in lanes" :key="lane.key" class="lane" :class="`lane--${lane.key}`">
          <h2 class="lane__title">{{ lane.title }}</h2>
          <ol class="lane__nodes" :style="{ '--n': lane.nodes.length }">
            <FlowNode v-for="(x, i) in lane.nodes" :key="x.stage.key" v-bind="x" :class="{ 'is-flowing': i > 0 && x.stage.status === 'ok', 'has-prev': i > 0 }" />
          </ol>
        </section>
      </StateBlock>
    </Panel>

    <div v-if="data" class="pipe__low">
      <Panel title="지난 새벽 배치">
        <BatchTimeline v-if="listOf('batch').length" :tasks="listOf('batch')" />
        <p v-else class="muted">아직 돌린 적이 없어요.</p>
      </Panel>
      <div class="pipe__side">
      <Panel title="계정 동기화">
        <p v-if="sync" class="small__line">
          <span class="dot" :class="sync.stale ? 'dot--warn' : 'dot--ok'" aria-hidden="true" />
          {{ sync.stale ? `멈춰 있어요${sync.reason ? ` (${SYNC_REASON[sync.reason] ?? sync.reason})` : ''}` : '잘 돌고 있어요' }}
          <span class="num">{{ sync.last_sync_at ? ago(sync.last_sync_at) : '기록 없음' }}</span>
        </p>
        <p v-else class="small__line">동기화 상태를 읽지 못했어요.</p>
      </Panel>
      <Panel title="AI 사용량">
        <template v-if="ai?.configured">
          <p class="small__line num">이번 달 {{ usd(ai.month_spent_usd) }} / {{ usd(ai.month_budget_usd) }}<span>오늘 {{ n(ai.today_calls) }}번</span></p>
          <div class="bar" role="progressbar" aria-label="이번 달 AI 예산 사용" :aria-valuenow="Math.round(budget)" aria-valuemin="0" aria-valuemax="100"><span class="bar__fill" :style="{ width: `${budget.toFixed(1)}%` }" /></div>
        </template>
        <p v-else class="small__line">{{ ai ? 'AI 키를 넣기 전이라 기록으로 계산해 답해요.' : '사용량을 읽지 못했어요.' }}</p>
      </Panel>
      </div>
    </div>
  </PageFrame>
</template>

<style scoped>
.pipe__stamp {
  margin: 6px 0 0;
  font-size: 15px;
  color: var(--sky-ink-2);
}
.lane + .lane {
  margin-top: 26px;
}
.lane__title {
  margin: 0 0 10px;
  font-size: 16px;
  font-weight: 700;
}
.lane__nodes {
  --gap: 44px;
  display: grid;
  grid-template-columns: repeat(var(--n), minmax(0, 1fr));
  gap: var(--gap);
  margin: 0;
  padding: 0;
  list-style: none;
}
/* 앞 단계에서 이어지는 점선. 잘 돌고 있으면 점이 오른쪽으로 흐른다. */
.has-prev::before {
  content: '';
  position: absolute;
  top: 50%;
  left: calc(var(--gap) * -1 + 6px);
  width: calc(var(--gap) - 12px);
  height: 6px;
  margin-top: -3px;
  background: radial-gradient(circle at 3px 3px, var(--ink-4) 3px, transparent 3.4px) 1px 0 / 11px 6px repeat-x;
}
.is-flowing::before {
  background-image: radial-gradient(circle at 3px 3px, var(--ink) 3px, transparent 3.4px);
  animation: flow 1s linear infinite;
}
.lane--night .is-flowing::before {
  animation: none;
}
@keyframes flow {
  to {
    background-position-x: 12px;
  }
}
.pipe__low {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
  gap: 16px;
}
.pipe__side {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.pipe__side > * {
  flex: 1;
}
.small__line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  margin: 0;
  font-size: 15px;
  color: var(--ink-2);
}
.small__line .num,
.small__line.num span {
  margin-left: auto;
}
.pipe__side .bar {
  margin-top: 10px;
}
@media (max-width: 860px) {
  .pipe__stamp {
    font-size: 13px;
  }
  .lane__nodes {
    --gap: 22px;
    grid-template-columns: minmax(0, 1fr);
  }
  .has-prev::before {
    top: calc(var(--gap) * -1 + 3px);
    left: 28px;
    width: 6px;
    height: calc(var(--gap) - 6px);
    margin-top: 0;
    background-position: 0 1px;
    background-size: 6px 9px;
    background-repeat: repeat-y;
  }
  .is-flowing::before {
    animation-name: flow-down;
  }
  @keyframes flow-down {
    to {
      background-position-y: 10px;
    }
  }
  .pipe__low {
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
  .pipe__side {
    gap: 12px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .is-flowing::before {
    animation: none;
  }
}
</style>
