<script setup>
// AI 채팅: 내 걸음 기록을 보고 답하는 상담원(POST /api/me/ask/). '그중 주말만', '왜?'처럼 이어 물을 수 있다.
// 규칙이 기록으로 계산하고, AI가 기록 전체와 그 계산을 보고 말로 답한다. AI가 없어도 규칙의 답이 나온다.
// 내 펫과 이야기하는 곳은 산책 일기(components/diary/AskPages.vue)다.
import { computed, nextTick, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { askQuestion } from '../api/index.js'
import { toApiError } from '../api/client.js'
import logoUrl from '../assets/brand/insight-logo.png'
import FactCard from '../components/FactCard.vue'
import NoticeCard from '../components/NoticeCard.vue'
import NumText from '../components/NumText.vue'
import PageFrame from '../components/PageFrame.vue'
import StateBlock from '../components/StateBlock.vue'
import WalkingBuddy from '../components/WalkingBuddy.vue'
import mochiWalk from '../assets/buddies/mochi-walk.png'
import { useNarrow } from '../composables/useNarrow.js'
import { newChat, useChat } from '../lib/chatStore.js'
import { formatNumber, formatShortDate } from '../lib/format.js'
import { shortWeekday } from '../lib/labels.js'

const EXAMPLES = ['내 걸음 분석해줘', '요즘 잘 걷고 있어?', '지난달 주말에 얼마나 걸었어?', '이번 달이랑 지난달 비교해줘', '가장 많이 걸은 날은?', '나랑 제일 비슷한 사람은?']
const MAX = 200
const MOCHI = { src: mochiWalk, frames: 4, ms: 1120 }

const narrow = useNarrow(860)
const { turns, addTurn, before } = useChat()
const question = ref('')
const blocking = ref(null) // sync_stale·not_found는 화면 전체 안내로
const list = ref(null)
const input = ref(null)
const fresh = computed(() => !turns.value.length && !blocking.value) // 아직 묻기 전
const busy = computed(() => turns.value.some((t) => t.pending))
const last = computed(() => turns.value.at(-1) ?? null)
const next = computed(() => (last.value?.data?.suggestions ?? []).slice(0, 3))

async function show(calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
  await nextTick()
  list.value?.lastElementChild?.scrollIntoView?.({ block: 'start', behavior: calm ? 'auto' : 'smooth' })
}
onMounted(() => turns.value.length && show(true)) // 다른 메뉴에 다녀오면 마지막 답부터

async function ask(turn) {
  turn.pending = true
  turn.slow = false
  turn.error = null
  const wait = setTimeout(() => (turn.slow = true), 6000)
  try {
    turn.data = await askQuestion(turn.question, { history: before(turn) })
    blocking.value = null
  } catch (e) {
    const err = toApiError(e)
    if (err.code === 'sync_stale' || err.code === 'not_found') {
      blocking.value = err
      turns.value = turns.value.filter((t) => t.id !== turn.id)
    } else {
      turn.error = err
    }
  } finally {
    clearTimeout(wait)
    turn.pending = false
    if (turn.id === last.value?.id) show() // 답이 붙어 길어진 만큼 다시 맞춘다
  }
}

function send(text) {
  const q = (text ?? question.value).trim()
  if (!q || q.length > MAX || busy.value) return
  question.value = ''
  const typing = document.activeElement === input.value
  const turn = addTurn(q)
  show()
  if (!typing) nextTick(() => list.value?.lastElementChild?.focus({ preventScroll: true })) // 누른 단추가 사라져도 초점이 새 질문에 남게
  ask(turn)
}
function restart() {
  newChat()
  blocking.value = null
  question.value = ''
  nextTick(() => input.value?.focus())
}
function onKeydown(e) {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault()
    send()
  }
}
// 막대에 이미 날짜별 숫자가 있으면 칩에는 날짜만 적는다
const repeated = (d, s) => Boolean(d.facts?.bars?.some((b) => b.label === formatShortDate(s.date)))
const via = (d) => (d.source === 'ai' ? 'Claude Sonnet' : '기록으로 계산')
const oneDay = (date) => ({ path: '/search', query: { date_from: date, date_to: date } })
// 이어 물은 답도 기록 검색에서 같은 날들이 나오게, 질문 대신 풀어낸 조건을 넘긴다
const ORDER = { '걸음 많은 순': '가장 많이 걸은 날', '걸음 적은 순': '가장 적게 걸은 날' }
const compares = (d) => Boolean(d.understood?.some((u) => u.includes('·'))) // 두 기간을 견준 답은 날 목록 하나로 보여 줄 수 없다
const allDays = (turn) => {
  const words = [...(turn.data.conditions ?? []).map((c) => c.drop.replace(/ 조건 빼줘$/, '')), ...(turn.data.understood ?? []).map((u) => ORDER[u]).filter(Boolean)]
  return { path: '/search', query: { q: words.join(' ') || turn.question } }
}
</script>

<template>
  <PageFrame :road="fresh" :center="fresh" flush>
    <template #sky>
      <div v-if="fresh" class="hello">
        <div>
          <h1 class="hello__title">AI 채팅</h1>
          <p class="hello__text">어떤 기록을 찾아 드릴까요?</p>
        </div>
        <WalkingBuddy class="hello__buddy" :walk="MOCHI" :size="narrow ? 128 : 192" />
      </div>
      <div v-else class="chat-top">
        <h1 class="sky__title">AI 채팅</h1>
        <button type="button" class="chat-top__new" :disabled="busy" @click="restart">새 대화</button>
      </div>
    </template>

    <div class="ask">
      <NoticeCard
        v-if="blocking"
        :title="blocking.code === 'sync_stale' ? '계정 동기화가 잠시 멈췄어요' : '아직 걸음 기록이 없어요'"
        :text="blocking.message"
      >
        <RouterLink v-if="blocking.code === 'sync_stale'" to="/pipeline" class="btn btn--small">파이프라인 보기</RouterLink>
      </NoticeCard>

      <div v-if="fresh" class="hello__cards" role="group" aria-label="예시 질문">
        <button v-for="ex in EXAMPLES" :key="ex" type="button" class="hello__card" @click="send(ex)">{{ ex }}</button>
      </div>

      <p class="sr-only" role="status">{{ last?.data?.answer }}</p>
      <ol v-if="turns.length" ref="list" class="talk">
        <li v-for="turn in turns" :key="turn.id" class="turn" tabindex="-1">
          <p class="turn__q">{{ turn.question }}</p>
          <div class="turn__a">
            <img class="turn__face" :class="{ idle: turn.pending }" :src="logoUrl" alt="" width="64" height="64" />
            <div class="turn__body">
              <p v-if="turn.pending" class="turn__wait" role="status"><span class="spinner" aria-hidden="true" />{{ turn.slow ? '기록을 더 꼼꼼히 찾아보고 있어요' : '기록을 살펴보고 있어요' }}</p>
              <StateBlock v-else-if="turn.error" state="error" :error="turn.error" @retry="ask(turn)" />
              <template v-else-if="turn.data">
                <div v-if="turn.data.conditions?.length" class="cond" role="group" aria-label="찾은 조건">
                  <span class="cond__name">찾은 조건</span>
                  <template v-for="c in turn.data.conditions" :key="c.key">
                    <button v-if="turn === last && !busy" type="button" class="cond__one cond__one--on" :aria-label="`${c.label} 조건 빼기`" @click="send(c.drop)">
                      {{ c.label }}<svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m2 2 8 8M10 2l-8 8" /></svg>
                    </button>
                    <span v-else class="cond__one">{{ c.label }}</span>
                  </template>
                </div>
                <p class="turn__answer"><NumText :text="turn.data.answer" /></p>
                <p v-if="turn.data.note" class="turn__note">{{ turn.data.note }}</p>
                <FactCard v-if="turn.data.facts" :facts="turn.data.facts" />
                <div v-if="turn.data.sources?.length" class="turn__days">
                  <RouterLink v-for="s in turn.data.sources" :key="s.date" class="turn__day num" :to="oneDay(s.date)">
                    {{ formatShortDate(s.date) }} {{ shortWeekday(s.weekday) }}<b v-if="!repeated(turn.data, s)">{{ formatNumber(s.steps) }}</b>
                  </RouterLink>
                  <RouterLink v-if="turn.data.total > turn.data.sources.length && !compares(turn.data)" class="turn__day turn__day--all" :to="allDays(turn)">
                    {{ formatNumber(turn.data.total) }}일 모두 보기
                  </RouterLink>
                </div>
                <p v-if="turn.data.facts || turn.data.source === 'ai'" class="turn__via">{{ via(turn.data) }}</p>
              </template>
            </div>
          </div>
        </li>
      </ol>

      <div class="write">
        <div v-if="next.length && !busy" class="write__next" role="group" aria-label="이어서 물어보기">
          <button v-for="q in next" :key="q" type="button" class="chip" @click="send(q)">{{ q }}</button>
        </div>
        <form class="write__form" @submit.prevent="send()">
          <label for="ask-input" class="sr-only">질문</label>
          <textarea id="ask-input" ref="input" v-model="question" class="write__input" rows="1" :maxlength="MAX" :placeholder="fresh ? '내 걸음에 대해 편하게 물어보세요' : '이어서 물어보세요'" enterkeyhint="send" @keydown="onKeydown" />
          <button type="submit" class="write__go" :disabled="!question.trim() || busy" aria-label="물어보기">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5" /><path d="m6 11 6-6 6 6" /></svg>
          </button>
        </form>
      </div>
    </div>
  </PageFrame>
</template>

<style scoped>
.ask {
  display: flex;
  flex: 1;
  flex-direction: column;
  width: 100%;
  max-width: 900px;
  margin: 0 auto;
}
.ask p,
.hello p {
  margin: 0;
}
.hello {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  min-height: 400px;
  padding-top: 28px;
  text-align: center;
}
.hello__title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--sky-ink-2);
}
.hello .hello__text {
  margin-top: 4px;
  font-size: 48px;
  font-weight: 800;
  line-height: 1.2;
  letter-spacing: -0.04em;
}
.hello__buddy {
  margin-bottom: calc(192px * -0.2 + 86px);
}
.hello__cards {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  width: 100%;
}
.hello__card {
  padding: 18px 20px;
  border-radius: 22px;
  background: var(--card);
  font-size: 16px;
  font-weight: 600;
  text-align: left;
  letter-spacing: -0.02em;
  cursor: pointer;
}
.hello__card:hover {
  background: var(--chip);
}
.talk {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 36px;
  margin: 0;
  padding: 12px 0 28px;
  list-style: none;
}
.turn:focus {
  outline: none;
}
.turn {
  scroll-margin-top: calc(var(--head) + 16px);
}
.turn .turn__q {
  width: fit-content;
  max-width: 80%;
  margin: 0 0 14px auto;
  padding: 12px 20px;
  border-radius: 24px 24px 6px 24px;
  background: var(--ink);
  color: #fff;
  font-size: 17px;
  overflow-wrap: anywhere;
}
.turn__a {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}
.turn__face {
  flex-shrink: 0;
}
.turn__body {
  flex: 1;
  min-width: 0;
  padding: 22px 26px;
  border-radius: 6px 28px 28px 28px;
  background: var(--card);
}
.turn__wait {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--ink-2);
}
.chat-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.chat-top__new {
  min-height: 40px;
  padding: 0 18px;
  border-radius: 999px;
  background: var(--card);
  color: var(--ink);
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
}
.chat-top__new:disabled {
  color: var(--ink-3);
  cursor: default;
}
.cond {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-bottom: 12px;
}
.cond__name {
  margin-right: 4px;
  font-size: 13px;
  color: var(--ink-2);
}
.cond__one {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 32px;
  padding: 0 13px;
  border-radius: 999px;
  background: var(--chip);
  color: var(--ink-2);
  font-size: 14px;
  font-weight: 600;
}
.cond__one--on {
  background: var(--ink);
  color: #fff;
  cursor: pointer;
}
.turn__answer {
  font-size: 18px;
  line-height: 1.7;
  white-space: pre-line;
  letter-spacing: -0.015em;
}
.turn .turn__note {
  margin-top: 6px;
  font-size: 14px;
  color: var(--ink-2);
}
.turn__days {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 14px;
}
.turn__day {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 36px;
  padding: 0 13px;
  border-radius: 999px;
  background: var(--chip);
  color: var(--ink-2);
  font-size: 14px;
  text-decoration: none;
}
.turn__day b {
  color: var(--ink);
}
.turn__day:hover {
  background: var(--chip-hover);
}
.turn__day--all,
.turn__day--all:hover {
  background: none;
  color: var(--ink);
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.turn .turn__via {
  margin-top: 12px;
  font-size: 13px;
  color: var(--ink-3);
}
.write {
  position: sticky;
  bottom: 0;
  z-index: 5;
  margin-top: auto;
  padding: 12px 0 24px;
  background: var(--bg);
}
/* 답이 글 쓰는 칸 밑으로 스며들게 */
.write::before {
  content: '';
  position: absolute;
  right: 0;
  bottom: 100%;
  left: 0;
  height: 28px;
  background: linear-gradient(to top, var(--bg), transparent);
  pointer-events: none;
}
.write__next {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-bottom: 10px;
}
.write__next .chip {
  background: var(--card);
}
.write__form {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 8px 8px 26px;
  border-radius: 999px;
  background: var(--card);
  box-shadow: 0 6px 24px rgba(32, 36, 48, 0.1);
}
.write__form:focus-within {
  outline: 2px solid var(--ink);
  outline-offset: 2px;
}
.write__input {
  flex: 1;
  min-width: 0;
  height: 28px;
  padding: 0;
  background: none;
  color: var(--ink);
  font: inherit;
  font-size: 18px;
  line-height: 28px;
  resize: none;
  outline: none;
  border: 0;
}
.write__go {
  display: grid;
  flex-shrink: 0;
  place-items: center;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: var(--ink);
  color: #fff;
  cursor: pointer;
}
.write__go:disabled {
  background: var(--chip);
  color: var(--ink-3);
  cursor: default;
}
@media (max-width: 860px) {
  .ask {
    padding-bottom: calc(76px + env(safe-area-inset-bottom, 0px));
  }
  .hello {
    min-height: 268px;
    padding-top: 14px;
  }
  .hello__title {
    font-size: 14px;
  }
  .hello .hello__text {
    font-size: 30px;
  }
  .hello__buddy {
    margin-bottom: calc(128px * -0.2 + 60px);
  }
  .hello__cards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .hello__card {
    padding: 15px 16px;
    border-radius: 20px;
    font-size: 15px;
  }
  .talk {
    gap: 26px;
  }
  .turn__a {
    flex-direction: column;
    gap: 0;
  }
  .turn__face {
    margin-bottom: -4px;
  }
  .turn__body {
    align-self: stretch;
    padding: 18px;
    border-radius: 24px;
  }
  .turn__answer {
    font-size: 16px;
  }
  .write {
    bottom: calc(76px + env(safe-area-inset-bottom, 0px));
    padding-bottom: 14px;
  }
  /* 아래 탭 뒤까지 바탕을 이어 글이 비치지 않게 */
  .write::after {
    content: '';
    position: absolute;
    top: 100%;
    right: 0;
    left: 0;
    height: calc(76px + env(safe-area-inset-bottom, 0px));
    background: var(--bg);
  }
  .write__next {
    flex-wrap: nowrap;
    justify-content: flex-start;
    margin-right: -16px;
    margin-left: -16px;
    padding: 0 16px;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .write__next .chip {
    flex-shrink: 0;
  }
  .write__form {
    padding-left: 20px;
  }
  .write__input {
    font-size: 16px;
  }
}
</style>
