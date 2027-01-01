<script setup>
// 기록 검색: 말로 찾으면 알아들은 조건을 보여 주고, 달력에 찾은 날을 칠하고, 아래에 하루씩 적는다.
// 조건은 주소(쿼리)에 담아 뒤로 가기·공유가 된다.
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { searchRecords } from '../api/index.js'
import CalendarStrip from '../components/CalendarStrip.vue'
import NoticeCard from '../components/NoticeCard.vue'
import PageFrame from '../components/PageFrame.vue'
import Pagination from '../components/Pagination.vue'
import Panel from '../components/Panel.vue'
import RecordRow from '../components/RecordRow.vue'
import StateBlock from '../components/StateBlock.vue'
import { useAsync } from '../composables/useAsync.js'
import { formatDate, formatNumber } from '../lib/format.js'
import { DAY_PARTS, LEVELS, SORTS } from '../lib/labels.js'

const EXAMPLES = ['주말 저녁', '가장 많이 걸은 날', '만 보 넘게 걸은 날', '지난달 아침']
const PAGE_SIZE = 10
const route = useRoute()
const router = useRouter()

const one = (v) => (Array.isArray(v) ? v[0] : v) ?? ''
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v)
const known = (v, list) => (list.includes(v) ? v : '')

// 주소 → 조건(잘못된 값은 버린다). 정렬은 고른 때만 보내고, 아니면 서버가 말에 맞춰 정한다.
const params = computed(() => {
  const at = (key) => String(one(route.query[key]))
  return {
    q: at('q').slice(0, 100),
    level: known(at('level'), LEVELS),
    day_part: known(at('day_part'), DAY_PARTS),
    weekend: known(at('weekend'), ['true', 'false']),
    date_from: isDate(at('date_from')) ? at('date_from') : '',
    date_to: isDate(at('date_to')) ? at('date_to') : '',
    sort: known(at('sort'), SORTS.map((s) => s.value)),
    page: Math.max(1, Number.parseInt(at('page'), 10) || 1),
    size: PAGE_SIZE,
  }
})
const result = useAsync(() => searchRecords(params.value), {
  watch: () => JSON.stringify(params.value),
  isEmpty: (d) => !d.items?.length,
})
const data = computed(() => result.data.value)

const draft = reactive({ q: '', date_from: '', date_to: '' })
watch(
  params,
  (p) => {
    draft.q = p.q
    draft.date_from = p.date_from
    draft.date_to = p.date_to
  },
  { immediate: true },
)

function go(patch) {
  const next = { ...params.value, page: 1, ...patch }
  const query = {}
  for (const [k, v] of Object.entries(next)) {
    if (k === 'size' || !v || (k === 'page' && v === 1)) continue
    query[k] = String(v)
  }
  router.push({ path: '/search', query })
}
const submit = () => go({ q: draft.q.trim(), date_from: draft.date_from, date_to: draft.date_to, sort: '' })
const example = (q) => router.push({ path: '/search', query: { q } })
const openDay = (date) => router.push({ path: '/search', query: { date_from: date, date_to: date } })
const toggle = (key, value) => go({ [key]: params.value[key] === value ? '' : value })
const reset = () => router.push({ path: '/search' })

const p = params
const filterCount = computed(() => [p.value.level, p.value.day_part, p.value.weekend, p.value.date_from || p.value.date_to].filter(Boolean).length)
const open = ref(false)

// 알아들은 조건: 말에서 찾은 것(서버) + 직접 고른 것
const chosen = computed(() => {
  const { level, day_part: part, weekend, date_from: from, date_to: to } = p.value
  const range = from && from === to ? formatDate(from) : from || to ? `${from ? formatDate(from) : '처음'} ~ ${to ? formatDate(to) : '오늘'}` : ''
  return [range, weekend ? (weekend === 'true' ? '주말' : '평일') : '', part, level].filter(Boolean)
})
const understood = computed(() => [...new Set([...(data.value?.understood ?? []), ...chosen.value])])

const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10)
const days = computed(() => data.value?.days ?? [])
const average = computed(() => {
  const list = days.value.filter((d) => d.steps > 0)
  return list.length ? list.reduce((a, d) => a + d.steps, 0) / list.length : null
})
const allMax = computed(() => Math.max(0, ...days.value.map((d) => d.steps), ...(data.value?.items ?? []).map((r) => r.steps ?? 0)))
const sorts = computed(() => SORTS.filter((s) => s.value !== 'relevance' || data.value?.sort === 'relevance'))
const errorCode = computed(() => (result.status.value === 'error' ? result.error.value?.code : null))
</script>

<template>
  <PageFrame>
    <template #sky>
      <h1 class="sky__title">기록 검색</h1>
      <form class="find__form" role="search" @submit.prevent="submit">
        <label for="q" class="sr-only">검색어</label>
        <input
          id="q"
          v-model="draft.q"
          class="input find__q"
          type="search"
          maxlength="100"
          placeholder="어떤 날을 찾을까요?"
          autocomplete="off"
          enterkeyhint="search"
        />
        <button type="submit" class="btn btn--primary find__go">찾기</button>
      </form>
      <div class="find__row">
        <div class="find__chips" role="group" aria-label="이렇게 찾아 보세요">
          <button v-for="e in EXAMPLES" :key="e" type="button" class="chip chip--glass" :class="{ 'chip--on': params.q === e }" @click="example(e)">{{ e }}</button>
        </div>
        <button type="button" class="btn btn--small btn--glass" :aria-expanded="open" aria-controls="filters" @click="open = !open">
          조건{{ filterCount ? ` ${filterCount}` : '' }}
        </button>
      </div>

      <div v-show="open" id="filters" class="filters">
        <div v-for="g in [{ key: 'level', name: '걸음 수준', list: LEVELS }, { key: 'day_part', name: '주로 걷는 때', list: DAY_PARTS }]" :key="g.key" class="filter">
          <span :id="`f-${g.key}`" class="filter__name">{{ g.name }}</span>
          <div class="filter__chips" role="group" :aria-labelledby="`f-${g.key}`">
            <button v-for="v in g.list" :key="v" type="button" class="chip" :class="{ 'chip--on': params[g.key] === v }" :aria-pressed="params[g.key] === v" @click="toggle(g.key, v)">{{ v }}</button>
          </div>
        </div>
        <div class="filter">
          <span id="f-week" class="filter__name">요일</span>
          <div class="filter__chips" role="group" aria-labelledby="f-week">
            <button v-for="w in [{ v: 'false', t: '평일' }, { v: 'true', t: '주말' }]" :key="w.v" type="button" class="chip" :class="{ 'chip--on': params.weekend === w.v }" :aria-pressed="params.weekend === w.v" @click="toggle('weekend', w.v)">{{ w.t }}</button>
          </div>
        </div>
        <div class="filter">
          <span class="filter__name">기간</span>
          <div class="filter__dates">
            <input v-model="draft.date_from" class="input input--date" type="date" aria-label="시작 날짜" @change="submit" />
            <input v-model="draft.date_to" class="input input--date" type="date" aria-label="끝 날짜" @change="submit" />
          </div>
        </div>
      </div>
    </template>

    <NoticeCard v-if="errorCode === 'sync_stale'" title="계정 동기화가 잠시 멈췄어요" :text="result.error.value.message">
      <button type="button" class="btn btn--small" @click="result.run()">다시 확인</button>
    </NoticeCard>
    <NoticeCard v-else-if="errorCode === 'not_found'" title="아직 걸음 기록이 없어요" :text="result.error.value.message" />
    <Panel v-else-if="!data"><StateBlock :state="result.status.value" :error="result.error.value" :rows="6" @retry="result.run()" /></Panel>

    <div v-else class="found" :class="{ 'found--none': !data.items.length }" aria-live="polite">
      <Panel class="found__side">
        <p v-if="understood.length" class="found__got">
          <span>이렇게 알아들었어요</span>
          <span v-for="u in understood" :key="u" class="badge" data-test="understood">{{ u }}</span>
        </p>
        <p class="found__count"><strong class="num" data-test="total">{{ formatNumber(data.total) }}</strong>일<template v-if="!understood.length && !params.q"> 기록했어요</template></p>
        <p v-if="average && data.total > 1" class="found__avg num">하루 평균 {{ formatNumber(average) }}걸음</p>
        <p v-if="data.note" class="found__note" role="status">{{ data.note }}</p>
        <button v-if="understood.length || params.q" type="button" class="btn btn--small found__reset" @click="reset">모든 기록 보기</button>
        <CalendarStrip v-if="data.items.length || days.length" class="found__cal" :days="days" :today="today" :weeks="17" @pick="openDay" />
      </Panel>

      <Panel v-if="data.items.length" class="found__main">
        <div v-if="data.total > 1" class="found__sort">
          <div class="seg found__seg" role="group" aria-label="정렬">
            <button v-for="s in sorts" :key="s.value" type="button" class="seg__item" :class="{ 'seg__item--on': data.sort === s.value }" :aria-pressed="data.sort === s.value" @click="go({ sort: s.value })">{{ s.label }}</button>
          </div>
        </div>
        <ol class="found__list" :class="{ 'found__list--wait': result.loading.value }">
          <li v-for="r in data.items" :key="r.date"><RecordRow :record="r" :max="allMax" :hits="understood" /></li>
        </ol>
        <Pagination :page="data.page" :size="data.size" :total="data.total" @change="(n) => go({ page: n })" />
      </Panel>
    </div>
  </PageFrame>
</template>

<style scoped>
.find__form {
  display: flex;
  gap: 10px;
  margin-top: 16px;
  max-width: 760px;
}
.find__q {
  background: var(--card);
  flex: 1;
  min-width: 0;
  height: 60px;
  padding: 0 26px;
  border-radius: 999px;
  font-size: 20px;
}
.find__go {
  height: 60px;
  padding: 0 30px;
  font-size: 18px;
}
.find__row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 14px;
}
.find__chips,
.filter__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}
.filters {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px 32px;
  margin-top: 18px;
  padding: 20px 22px;
  border-radius: 22px;
  background: var(--card);
  color: var(--ink);
}
.filter__name {
  display: block;
  margin-bottom: 8px;
  font-size: 14px;
  font-weight: 700;
  color: var(--ink-2);
}
.filters .input {
  background: var(--inset);
}
.filter__dates {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.found {
  display: grid;
  grid-template-columns: 400px minmax(0, 1fr);
  align-items: start;
  gap: 16px;
}
.found--none {
  grid-template-columns: minmax(0, 1fr);
}
.found__side {
  position: sticky;
  top: calc(var(--head) + 8px);
}
.found--none .found__side {
  position: static;
}
.found__cal {
  margin-top: 26px;
}
.found p {
  margin: 0;
}
.found .found__got {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-bottom: 14px;
  font-size: 14px;
  color: var(--ink-2);
}
.found__got > span:first-child {
  flex-basis: 100%;
}
.found__count {
  font-size: 20px;
  font-weight: 700;
}
.found__count strong {
  margin-right: 3px;
  font-size: 60px;
  font-weight: 800;
  line-height: 1.1;
  letter-spacing: -0.045em;
}
.found__avg {
  font-size: 17px;
  color: var(--ink-2);
}
.found .found__note {
  margin-top: 8px;
  font-size: 15px;
  color: var(--ink-2);
}
.found__reset {
  margin-top: 16px;
}
.found__sort {
  display: flex;
  justify-content: flex-start;
}
.found__seg {
  background: var(--inset);
}
.found__list {
  margin: 10px 0 18px;
  padding: 0;
  list-style: none;
  transition: opacity 0.15s ease;
}
.found__list--wait {
  opacity: 0.5;
}
.found__list li + li {
  box-shadow: inset 0 1px 0 var(--line);
}
@media (max-width: 1000px) {
  .found {
    grid-template-columns: minmax(0, 1fr);
  }
  .found__side {
    position: static;
  }
}
@media (max-width: 860px) {
  .find__form {
    gap: 6px;
  }
  .find__q {
    height: 52px;
    padding: 0 18px;
    font-size: 17px;
  }
  .find__go {
    height: 52px;
    padding: 0 20px;
    font-size: 16px;
  }
  .find__row {
    align-items: flex-start;
    margin-top: 12px;
  }
  .find__chips {
    flex-wrap: nowrap;
    margin-left: -16px;
    padding-left: 16px;
    mask: linear-gradient(to left, transparent, #000 28px);
    padding-right: 24px;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .find__chips .chip {
    flex-shrink: 0;
  }
  .find__row .btn {
    flex-shrink: 0;
  }
  .filters {
    grid-template-columns: minmax(0, 1fr);
    padding: 16px;
  }
  .found {
    gap: 12px;
  }
  .found__cal {
    margin-top: 18px;
  }
  .found__count strong {
    font-size: 46px;
  }
}
</style>
