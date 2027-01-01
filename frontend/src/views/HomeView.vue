<script setup>
// 내 통계: 첫 장면(요약 + 함께 걷는 친구들) → 최근 28일과 시간대 → 또래와 흐름 → 걸음 소울메이트.
// 그래프 제목에는 이름 대신 결론을 적는다("주말엔 24% 덜 걸어요"). 28일 막대를 누르면 옆 그래프가 그날의 시간대로 바뀐다.
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { getBuddies, getOverview } from '../api/index.js'
import HeroScene from '../components/HeroScene.vue'
import NoticeCard from '../components/NoticeCard.vue'
import PageFrame from '../components/PageFrame.vue'
import Panel from '../components/Panel.vue'
import PeerStrip from '../components/PeerStrip.vue'
import SimilarList from '../components/SimilarList.vue'
import SoulmateCard from '../components/SoulmateCard.vue'
import StateBlock from '../components/StateBlock.vue'
import BarChart from '../components/charts/BarChart.vue'
import LineChart from '../components/charts/LineChart.vue'
import { useAsync } from '../composables/useAsync.js'
import { loadMe, setAiRemaining, useMe } from '../composables/useMe.js'
import { useNarrow } from '../composables/useNarrow.js'
import { useViewer } from '../composables/useViewer.js'
import { errorDetail } from '../lib/errors.js'
import { formatDate, formatHour, formatNumber, formatRelative, formatShortDate, formatTopPercent, isWeekendDate } from '../lib/format.js'
import { shortWeekday } from '../lib/labels.js'
import { followWalker } from '../lib/sky.js'

const overview = useAsync(getOverview)
const buddies = useAsync(getBuddies)
const { me } = useMe()
const viewer = useViewer()
const narrow = useNarrow(860)
loadMe(viewer.value)

const ov = computed(() => overview.data.value)
const m = computed(() => ov.value?.me ?? {})
const peers = computed(() => ov.value?.peers ?? null)
// 하늘은 가장 많이 걷는 시간대를 따른다(사람이 바뀌면 App이 하늘을 되돌린 다음에 다시 고른다)
watch([viewer, () => m.value.peak_day_part], ([, part]) => followWalker(part), { immediate: true, flush: 'post' })
const err = computed(() => (overview.status.value === 'error' ? overview.error.value : null))
const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

function retryAll() {
  overview.run()
  buddies.run()
}

const lastSync = computed(() => {
  const at = me.value?.sync?.last_sync_at
  return at ? `마지막 동기화 ${formatRelative(at)}` : ''
})
const period = computed(() => {
  if (!m.value.window_start || !m.value.window_end) return ''
  const range = `${formatDate(m.value.window_start)} ~ ${formatDate(m.value.window_end)}`
  // 한동안 걷지 않은 사람에게는 마지막으로 걷던 4주를 보여 준다. 최근이라고 하지 않는다.
  return ov.value?.resting ? `마지막 기록까지 4주 · ${range}` : `최근 4주 · ${range}`
})

// 28일 막대. 마지막 날부터 7일 간격으로 날짜를 적는다.
const daily = computed(() => ov.value?.daily ?? [])
const picked = ref(null) // 고른 날짜
const pickedDay = computed(() => daily.value.find((d) => d.date === picked.value) ?? null)
const pick = (date) => {
  picked.value = picked.value === date ? null : date
}
const dailyItems = computed(() =>
  daily.value.map((d, i, arr) => {
    const wd = shortWeekday(d.weekday)
    const weekend = d.weekend ?? (wd === '토' || wd === '일' || isWeekendDate(d.date))
    return {
      key: d.date,
      label: formatShortDate(d.date),
      value: d.steps,
      tone: weekend ? 'muted' : 'strong',
      note: d.date === m.value.best_date ? formatNumber(d.steps) : '',
      axis: (arr.length - 1 - i) % 7 === 0,
      tip: `${formatDate(d.date)}${wd ? ` (${wd})` : ''} · ${formatNumber(d.steps)}걸음${d.level ? ` · ${d.level}` : ''}`,
    }
  }),
)
const dailyTitle = computed(() => {
  const v = m.value.weekend_vs_weekday_pct
  if (!isNum(v)) return '최근 28일'
  if (Math.abs(v) < 5) return '평일과 주말이 비슷해요'
  return `주말엔 ${Math.abs(v)}% ${v > 0 ? '더' : '덜'} 걸어요`
})
const dailySub = computed(() =>
  isNum(m.value.weekday_avg) && isNum(m.value.weekend_avg)
    ? `평일 평균 ${formatNumber(m.value.weekday_avg)} · 주말 평균 ${formatNumber(m.value.weekend_avg)}`
    : '',
)

// 시간대: 고른 날이 있으면 그날, 없으면 4주 평균. 가장 많이 걷는 시각만 검정.
const hourly = computed(() => {
  if (pickedDay.value) return (pickedDay.value.hours ?? []).map((v, hour) => ({ hour, steps: v }))
  return (ov.value?.hourly ?? []).map((h) => ({ hour: h.hour, steps: h.avg_steps }))
})
const hasHourly = computed(() => hourly.value.some((h) => h.steps > 0))
const peakHour = computed(() => hourly.value.reduce((a, h) => (h.steps > (a?.steps ?? 0) ? h : a), null)?.hour ?? null)
const hourlyItems = computed(() =>
  hourly.value.map((h) => ({
    key: h.hour,
    label: `${h.hour}시`,
    value: h.steps,
    tone: h.hour === peakHour.value ? 'strong' : 'light',
    note: h.hour === peakHour.value ? formatHour(h.hour) : '',
    axis: h.hour % 6 === 0,
    tip: `${formatHour(h.hour)} · ${pickedDay.value ? '' : '평균 '}${formatNumber(h.steps)}걸음`,
  })),
)
const hourlyTitle = computed(() => {
  const d = pickedDay.value
  if (d) return `${formatDate(d.date)} ${shortWeekday(d.weekday)}요일`
  return m.value.peak_day_part ? `${m.value.peak_day_part}에 많이 걸어요` : '시간대'
})
const hourlySub = computed(() => {
  const d = pickedDay.value
  if (d) return `${formatNumber(d.steps)}걸음 · ${d.level}`
  return peakHour.value === null ? '' : `가장 몰리는 때는 ${formatHour(peakHour.value)}예요`
})

// 또래
const peerTitle = computed(() => {
  const v = m.value.vs_peer_pct
  if (!isNum(v)) return '또래와 비교'
  if (Math.abs(v) < 3) return '또래와 비슷하게 걸어요'
  return `또래보다 ${Math.abs(v)}% ${v > 0 ? '더' : '덜'} 걸어요`
})
const topText = computed(() => formatTopPercent(m.value.percentile))
const peerSub = computed(() => (peers.value ? `또래 ${formatNumber(peers.value.peers)}명 중 ${topText.value}` : ''))

// 주별: 내 하루 평균(실선) vs 전체 평균(점선)
const weekly = computed(() => ov.value?.weekly ?? [])
const weeklyPoints = computed(() =>
  weekly.value.map((w) => ({ key: w.week_start, label: formatShortDate(w.week_start), value: w.avg_steps, compare: w.overall_avg ?? null })),
)
const hasOverall = computed(() => weekly.value.some((w) => isNum(w.overall_avg)))
const trendTitle = computed(() => {
  const v = m.value.change_pct
  if (!isNum(v)) return '최근 12주'
  if (Math.abs(v) < 3) return '지난 4주와 비슷해요'
  return `지난 4주보다 ${Math.abs(v)}% ${v > 0 ? '늘었어요' : '줄었어요'}`
})

const topBuddy = computed(() => buddies.data.value?.buddies?.[0] ?? null)
const buddyState = computed(() => (buddies.status.value === 'ready' ? 'ready' : buddies.status.value === 'error' ? 'error' : 'loading'))
</script>

<template>
  <!-- 화면 전체 안내: 동기화 멈춤·기록 없음·불러오기 실패 -->
  <PageFrame v-if="err">
    <template #sky><h1 class="page__title">내 통계</h1></template>
    <NoticeCard v-if="err.code === 'sync_stale'" title="계정 동기화가 잠시 멈췄어요" :text="err.message" :detail="lastSync">
      <button type="button" class="btn btn--small" @click="retryAll">다시 확인</button>
      <RouterLink to="/pipeline" class="btn btn--small">파이프라인 보기</RouterLink>
    </NoticeCard>
    <NoticeCard v-else-if="err.code === 'not_found'" title="아직 걸음 기록이 없어요" :text="err.message">
      <button type="button" class="btn btn--small" @click="retryAll">다시 확인</button>
    </NoticeCard>
    <NoticeCard v-else title="통계를 불러오지 못했어요" :text="err.message" :detail="errorDetail(err)">
      <button type="button" class="btn btn--primary btn--small" @click="retryAll">다시 시도</button>
    </NoticeCard>
  </PageFrame>

  <PageFrame v-else-if="overview.status.value === 'loading'" road>
    <template #sky>
      <h1 class="sr-only">내 통계</h1>
      <div class="home__wait"><StateBlock state="loading" :rows="4" /></div>
    </template>
    <div class="home__grid">
      <Panel class="span-2"><StateBlock state="loading" :rows="5" /></Panel>
      <Panel><StateBlock state="loading" :rows="5" /></Panel>
    </div>
  </PageFrame>

  <HeroScene
    v-else-if="ov"
    :me="m"
    :latest="ov.latest_summary"
    :period="period"
    :buddies="buddies.data.value"
    :buddy-state="buddyState"
    :ai-available="Boolean(me?.ai_available)"
    :remaining="me?.ai_remaining ?? null"
    @remaining="setAiRemaining"
  >
    <div class="home__grid">
      <Panel class="span-2" :title="dailyTitle" :subtitle="dailySub">
        <template #actions><span class="home__hint">막대를 누르면 그날을 봐요</span></template>
        <BarChart
          :items="dailyItems"
          :height="narrow ? 210 : 250"
          unit="걸음"
          aria-label="최근 28일 하루 걸음 막대 그래프. 화살표로 옮기고 엔터로 그날의 시간대를 봐요."
          selectable
          :selected="picked"
          @select="pick"
        />
        <div class="legend">
          <span class="legend__item"><span class="legend__swatch" />평일</span>
          <span class="legend__item"><span class="legend__swatch legend__swatch--muted" />주말</span>
        </div>
      </Panel>

      <Panel :title="hourlyTitle" :subtitle="hourlySub" data-test="hourly">
        <template v-if="picked" #actions>
          <button type="button" class="btn btn--small" @click="picked = null">4주 평균</button>
        </template>
        <BarChart
          v-if="hasHourly"
          :key="picked ?? 'all'"
          :items="hourlyItems"
          :height="narrow ? 180 : 282"
          unit="걸음"
          :aria-label="picked ? '고른 날의 시간대별 걸음 막대 그래프' : '시간대별 평균 걸음 막대 그래프'"
        />
        <p v-else class="muted">{{ picked ? '이 날은 시간대 기록이 없어요.' : '시간대 기록이 아직 없어요.' }}</p>
      </Panel>
    </div>

    <div class="home__pair">
      <Panel class="home__peers" :title="peerTitle" :subtitle="peerSub">
        <PeerStrip v-if="peers" :peers="peers" :mine="m.avg_steps ?? null" :percentile="m.percentile ?? null" />
        <p v-else class="muted" data-test="no-peers">
          {{
            ov.source === 'live'
              ? '또래 비교는 매일 새벽에 만들어요. 내일 아침에 다시 봐 주세요.'
              : m.peer_eligible === false
                ? '최근 28일 중 7일 이상 걸으면 또래와 비교해 드려요.'
                : '비교할 또래가 아직 모자라요. 10명이 모이면 보여요.'
          }}
        </p>
      </Panel>
      <Panel :title="trendTitle" subtitle="최근 12주, 주마다 하루 평균">
        <LineChart v-if="weeklyPoints.length" :points="weeklyPoints" :height="narrow ? 180 : 212" unit="걸음" area aria-label="최근 12주 주별 하루 평균 걸음 선 그래프" />
        <p v-else class="muted">주별 기록이 아직 없어요.</p>
        <div v-if="hasOverall" class="legend">
          <span class="legend__item"><span class="legend__swatch" />나</span>
          <span class="legend__item"><span class="legend__swatch legend__swatch--dash" />전체 평균</span>
        </div>
      </Panel>
    </div>

    <Panel title="걸음 소울메이트">
      <SoulmateCard :mate="ov.soulmate ?? null" :buddy="topBuddy" />
      <SimilarList v-if="ov.similar?.count" class="home__similar" :group="ov.similar" />
    </Panel>
  </HeroScene>
</template>

<style scoped>
.home__wait {
  min-height: 512px;
  padding-top: 24px;
  max-width: 520px;
}
.home__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}
.home__pair {
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
  gap: 16px;
}
.span-2 {
  grid-column: span 2;
}
.home__hint {
  padding-top: 4px;
  font-size: 14px;
  color: var(--ink-3);
}
.home__peers {
  display: flex;
  flex-direction: column;
}
.home__similar {
  margin-top: 20px;
}
@media (max-width: 1000px) {
  .home__grid,
  .home__pair {
    grid-template-columns: minmax(0, 1fr);
  }
  .span-2 {
    grid-column: auto;
  }
}
@media (max-width: 860px) {
  .home__grid,
  .home__pair {
    gap: 12px;
  }
  .home__wait {
    min-height: 360px;
  }
  .home__hint {
    display: none;
  }
}
</style>
