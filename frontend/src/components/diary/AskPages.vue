<script setup>
// 내 펫에게 묻기(펼친 두 쪽). 왼쪽: 주인공 펫 대화창(마지막 답) + 추천 질문 3개씩(나에 대해 · 우리 일기에서, 버튼으로 바꿔 본다) + (아래) 근거 쪽지(답의 근거가 된 날이 쪽지로 쌓인다).
// 오른쪽: 주고받은 말. 높이가 정해진 대화창 안에서 새 말이 아래에 붙고 앞의 말은 위로 올라간다(스크롤 막대나 손가락으로 끌어 올려 본다). 질문 쓰는 칸은 늘 대화창 바로 아래에 있다.
// 통계 답에는 "내 통계에서 찾았어요" 쪽지, 마지막 답 아래에는 이어서 물을 질문이 붙는다.
// 답은 AI가 기록 쪽지(lib/askNotes.js)를 보고 하고, AI가 안 되면 lib/askTalk.js의 규칙이 한다. 근거 날짜를 누르면 그날 장으로 넘어간다(지금 연 일기에 없는 날은 누를 수 없다).
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { neun, ya } from '../../lib/diary.js'
import DialogueBox from './DialogueBox.vue'
import { useHero } from './hero.js'
import StatNote from './StatNote.vue'

const props = defineProps({
  // [{ role: 'me' | 'pet', text, expression?, evidence?, waiting?(생각하는 중), from?('ai'), hint?(AI를 못 쓴 까닭),
  //    note?(통계 쪽지), stat?(내 통계에서 찾은 답), local?(근거 날짜가 없어도 되는 답) }]
  messages: { type: Array, default: () => [] },
  suggestions: { type: Array, default: () => [] }, // 우리 일기에서(lib/askTalk.js starters)
  about: { type: Array, default: () => [] }, // 나에 대해
  next: { type: Array, default: () => [] }, // 마지막 답 아래: 이어서 물을 질문, 못 알아들었으면 비슷한 질문
  dates: { type: Set, default: null }, // 지금 연 일기에 있는 날짜(없으면 모두 열 수 있다)
  ai: { type: Boolean, default: false }, // AI로 답하는지(개인정보 안내 문구가 달라진다)
  places: { type: Boolean, default: false }, // 파일을 고를 때 장소도 보내는 데 동의했는지
  busy: { type: Boolean, default: false }, // 답을 기다리는 중
})
const emit = defineEmits(['ask', 'jump'])
const hero = useHero()

const text = ref('')
const chat = ref(null) // 대화창 + 질문 쓰는 칸
const log = ref(null)
const lastPet = computed(() => [...props.messages].reverse().find((m) => m.role === 'pet') ?? null)
// 근거 쪽지: 새 답의 근거가 위로, 같은 날은 한 장만, 최대 8장
const NOTE_MAX = 8
const notes = computed(() => {
  const out = []
  for (const m of [...props.messages].reverse()) {
    if (m.role !== 'pet') continue
    for (const e of m.evidence ?? []) if (!out.some((n) => n.date === e.date)) out.push(e)
  }
  return out.slice(0, NOTE_MAX)
})

// 입력 칸의 예시: 내 일기에서 만든 추천 질문 중 '○월엔 얼마나 걸었어?'(없으면 첫 추천 질문)
const example = computed(
  () => props.suggestions.find((q) => /월엔 얼마나 걸었어\?$/.test(q)) ?? props.suggestions[0] ?? '제일 많이 걸은 날은?',
)
// 키보드가 있는 기기에서만 Tab 안내를 붙인다(휴대폰에는 Tab 키가 없다)
const finePointer = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: fine)').matches)
const placeholder = computed(() => `예: ${example.value}${finePointer ? '  (Tab 키로 넣기)' : ''}`)
/** 칸이 비어 있을 때 Tab을 누르면 예시 질문을 그대로 쳐 준다. 글이 있으면 Tab은 원래대로 다음 칸으로 간다. */
function fillExample(e) {
  if (e.isComposing || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return
  if (text.value.trim()) return
  e.preventDefault()
  text.value = example.value
}

// 추천 질문은 묶음마다 3개씩. "다른 질문 보기"를 누르면 다음 3개(끝까지 가면 처음부터 이어 붙인다)
const SHOW = 3
const turn = ref(0)
const slice = (list) => (list.length <= SHOW ? list : Array.from({ length: SHOW }, (_, i) => list[(turn.value * SHOW + i) % list.length]))
const groups = computed(() => [
  { name: '나에 대해', list: slice(props.about) },
  { name: '우리 일기에서', list: slice(props.suggestions) },
].filter((g) => g.list.length))
const more = computed(() => props.about.length > SHOW || props.suggestions.length > SHOW)
const canOpen = (date) => !props.dates || props.dates.has(date)
const openTitle = (e) => (canOpen(e.date) ? `${e.label} 쪽으로` : '지금 연 일기에는 없는 날이에요')

let asking = false // 물어본 뒤 답이 올 때까지. 답이 오면 위쪽 펫 칸이 길어져 대화창이 밀리므로 한 번 더 맞춘다
function submit(q = text.value) {
  const v = String(q).trim()
  if (!v || props.busy) return
  emit('ask', v.slice(0, 200))
  text.value = ''
  asking = true
  showChat()
}
/** 물어보면 대화창과 질문 쓰는 칸이 다 보이게 옮긴다(좁은 화면에서 추천 질문을 눌렀을 때). 이미 다 보이면 그대로다 */
async function showChat() {
  await nextTick()
  chat.value?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
}
/** 마지막 말이 보이게 대화를 올린다. 답이 대화창보다 길면 끝이 아니라 답의 첫 줄에 맞춘다 */
async function toEnd(behavior = 'smooth') {
  await nextTick()
  const box = log.value
  if (!box?.scrollTo) return
  const end = box.scrollHeight - box.clientHeight
  const last = box.querySelector('.msg--pet:last-child')
  box.scrollTo({ top: last ? Math.min(end, Math.max(0, last.offsetTop - 16)) : end, behavior })
}
watch([() => props.messages.length, () => props.messages.at(-1)?.text, () => props.next.length], () => {
  toEnd()
  if (!asking || props.messages.at(-1)?.waiting) return
  asking = false
  showChat()
})
onMounted(() => props.messages.length && toEnd('auto')) // 다른 메뉴에 다녀와도 마지막 말부터
</script>

<template>
  <section class="leaf leaf--fill">
    <p class="leaf__kicker">내 펫에게 묻기</p>
    <h2 class="leaf__title hand">{{ ya(hero.name) }}, 궁금한 게 있어</h2>
    <p class="muted intro">{{ neun(hero.name) }} 내 통계와 이 일기장 안에서만 찾아서 답해요. 기록에 없는 건 지어내지 않고 모른다고 해요.</p>
    <p v-if="ai" class="tiny sent">질문과 걸음 기록 요약을 AI로 보내요. 닉네임과 정확한 날짜는 보내지 않아요.</p>

    <DialogueBox
      class="dlg"
      :lines="[lastPet ? (lastPet.waiting ? `${lastPet.text}…` : lastPet.text) : '안녕! 우리 일기에 대해 뭐든 물어봐. 근거가 된 날짜도 같이 알려 줄게.']"
      :expression="lastPet?.expression ?? 'happy'"
      :name="hero.name"
      :portrait="hero.portrait"
    />

    <div class="grow">
      <template v-for="g in groups" :key="g.name">
        <h3 class="leaf__sub">{{ g.name }}</h3>
        <div class="sugs" role="group" :aria-label="`추천 질문: ${g.name}`">
          <button v-for="s in g.list" :key="s" type="button" class="sug" @click="submit(s)">{{ s }}</button>
        </div>
      </template>
      <button v-if="more" type="button" class="other" @click="turn += 1">다른 질문 보기</button>
    </div>
    <div class="ev" :class="{ 'ev--none': !notes.length }">
      <h3 class="leaf__sub">근거 쪽지 <small v-if="notes.length" class="unit">{{ notes.length }}장</small></h3>
      <div class="notes">
        <button
          v-for="(n, i) in notes"
          :key="n.date"
          type="button"
          class="pnote"
          :style="{ '--r': `${[-3, 2, -1.5, 3, -2.5, 1.5, -1, 2.5][i % 8]}deg` }"
          :disabled="!canOpen(n.date)"
          :title="openTitle(n)"
          @click="emit('jump', n.date)"
        >
          <b>{{ n.label }}</b>
          <small v-if="n.note">{{ n.note }}</small>
        </button>
        <p v-if="!notes.length" class="tiny notes__empty">물어보면 답의 근거가 된 날이 여기에 쪽지로 쌓여요. 쪽지를 누르면 그날 쪽으로 가요.</p>
      </div>
    </div>
  </section>

  <section class="leaf leaf--plain leaf--fill">
    <div ref="chat" class="chat grow" :class="{ 'chat--none': !messages.length }">
      <p class="leaf__kicker">주고받은 말</p>
      <div ref="log" class="log" role="log" aria-label="주고받은 말" aria-live="polite" tabindex="0">
        <p v-if="!messages.length" class="muted empty">아직 물어본 게 없어요. 추천 질문을 눌러 보세요.</p>
        <div v-for="(m, i) in messages" :key="i" class="msg" :class="`msg--${m.role}`">
          <p class="msg__text">{{ m.text }}<span v-if="m.waiting" class="dots" aria-hidden="true"><i /><i /><i /></span></p>
          <p v-if="m.role === 'pet' && !m.waiting && (m.from === 'ai' || m.hint)" class="tiny msg__ai">{{ m.from === 'ai' ? 'AI가 내 기록을 보고 답했어요' : m.hint }}</p>
          <StatNote v-if="m.note" :note="m.note" />
          <div v-if="m.role === 'pet' && !m.waiting && (m.evidence?.length || !m.local)" class="msg__ev">
            <template v-if="m.evidence?.length">
              <span class="tiny">근거</span>
              <button v-for="e in m.evidence" :key="e.date" type="button" class="dchip" :disabled="!canOpen(e.date)" :title="openTitle(e)" @click="emit('jump', e.date)">
                {{ e.label }} <small v-if="e.note">{{ e.note }}</small>
              </button>
            </template>
            <span v-else class="tiny">근거 날짜 없음</span>
          </div>
          <div v-if="i === messages.length - 1 && m.role === 'pet' && next.length" class="nexts" role="group" aria-label="이어서 물어보기">
            <button v-for="s in next" :key="s" type="button" class="next" @click="submit(s)">{{ s }}</button>
          </div>
        </div>
      </div>
      <form class="ask" @submit.prevent="submit()">
        <input
          v-model="text"
          class="ask__in"
          type="text"
          maxlength="200"
          :placeholder="placeholder"
          :aria-label="`${hero.name}에게 물어볼 말`"
          @keydown.tab="fillExample"
        />
        <button type="submit" class="cbtn" :disabled="busy || !text.trim()">묻기</button>
      </form>
    </div>
    <p v-if="ai" class="tiny privacy">
      질문, 최근에 나눈 말, 걸음 기록 요약이 AI로 가요. 날짜와 닉네임은 이름표로 바꿔 보내고, 서버에는 저장하지 않아요. 다른 산책러의 닉네임으로 물으면 AI 없이 댕댕 인사이트 서버에서만 비교해요.
      {{ places ? '파일을 고를 때 동의한 도시 이름과 걸은 거리도 함께 보내요.' : '다녀온 곳과 걸은 거리는 보내지 않고, 그런 질문은 이 브라우저 안에서 답해요.' }} 새로고침하거나 로그아웃하면 대화가 지워져요.
    </p>
    <p v-else class="tiny privacy">질문과 답은 이 브라우저 안에만 있어요. 다른 산책러의 닉네임으로 물을 때만 댕댕 인사이트 서버에서 비교하고 저장하지 않아요. 새로고침하거나 로그아웃하면 지워져요.</p>
  </section>
</template>

<style scoped>
.intro {
  margin: 6px 0 14px;
  font-size: 13px;
}
.sent {
  margin: -4px 0 14px;
}
.dots i {
  display: inline-block;
  width: 4px;
  height: 4px;
  margin-left: 4px;
  border-radius: 50%;
  background: currentColor;
  vertical-align: 2px;
  animation: dot 1.2s infinite;
}
.dots i:nth-child(2) {
  animation-delay: 0.2s;
}
.dots i:nth-child(3) {
  animation-delay: 0.4s;
}
@keyframes dot {
  50% {
    opacity: 0.2;
  }
}
@media (prefers-reduced-motion: reduce) {
  .dots i {
    animation: none;
  }
}
.ask {
  display: flex;
  gap: 8px;
  margin-top: 14px;
}
.ask__in {
  flex: 1;
  min-width: 0;
  height: 40px;
  padding: 0 14px;
  border: 0;
  border-radius: 999px;
  background: var(--inset);
  color: var(--pen);
  font: inherit;
}
.sugs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.sug {
  padding: 5px 12px;
  border: 0;
  border-radius: 999px;
  background: var(--paper-2);
  color: var(--coffee-800);
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.sug:hover {
  background: var(--latte);
}
.other {
  margin-top: 12px;
  padding: 4px 0;
  border: 0;
  background: none;
  color: var(--pen-2);
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
.other:hover {
  color: var(--pen);
}
.nexts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;
}
.next {
  padding: 5px 12px;
  border: 0;
  border-radius: 999px;
  background: var(--card);
  box-shadow: inset 0 0 0 1px var(--chip-hover);
  color: var(--coffee-800);
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  text-align: left;
  cursor: pointer;
}
.next:hover {
  background: var(--hit);
}
.dchip:disabled,
.pnote:disabled {
  opacity: 0.55;
  cursor: default;
}
/* 대화창과 질문 쓰는 칸은 한 덩어리: 질문이 늘어도 길어지지 않고, 머리글과 아래 메뉴 사이에 다 들어온다 */
.chat {
  max-height: max(360px, calc(100vh - var(--head) - 120px));
  scroll-margin: calc(var(--head) + 10px) 0 92px;
}
.log {
  position: relative;
  display: flex;
  flex: 1 1 320px;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
  margin-top: 4px;
  padding: 16px 6px 4px 0;
  overflow: hidden auto;
  /* 위로 올라간 말이 뚝 잘리지 않고 흐려진다 */
  -webkit-mask-image: linear-gradient(transparent, #000 16px);
  mask-image: linear-gradient(transparent, #000 16px);
}
/* 끌어 올릴 수 있다는 것이 보이게 스크롤 막대를 늘 띄운다 */
.log::-webkit-scrollbar {
  width: 8px;
}
.log::-webkit-scrollbar-thumb {
  border-radius: 999px;
  background: var(--chip-hover);
}
.log::-webkit-scrollbar-thumb:hover {
  background: var(--pen-3);
}
@supports not selector(::-webkit-scrollbar) {
  .log {
    scrollbar-width: thin;
  }
}
.log:focus-visible {
  outline: 2px solid var(--coffee-700);
  outline-offset: 2px;
  border-radius: 12px;
}
.empty {
  margin: auto;
  text-align: center;
}
.msg:first-child {
  margin-top: auto; /* 말이 적을 때는 질문 쓰는 칸 바로 위부터 쌓인다 */
}
.msg {
  flex: none;
  max-width: 86%;
  padding: 10px 14px;
  border-radius: 16px;
  font-size: 14px;
  line-height: 1.55;
}
.msg__text {
  margin: 0;
  overflow-wrap: anywhere;
}
.msg--me {
  align-self: flex-end;
  background: var(--coffee-700);
  color: var(--paper);
  border-bottom-right-radius: 4px;
}
.msg--pet {
  align-self: flex-start;
  background: var(--paper-2);
  border-bottom-left-radius: 4px;
}
.msg__ai {
  margin: 4px 0 0;
  color: var(--pen-2);
}
.msg__ev {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 6px;
  margin-top: 8px;
}
/* 근거 버튼의 작은 글자(기본값이면 10px로 줄어 휴대폰에서 읽기 어렵다) */
.msg__ev .dchip small {
  font-size: 12px;
}
.privacy {
  margin: 10px 0 0;
}
.unit {
  margin-left: 4px;
  font-size: 11px;
  font-weight: 700;
  color: var(--pen-3);
}
.notes {
  display: flex;
  flex-wrap: wrap;
  align-content: flex-start;
  gap: 8px 6px;
  min-height: 96px;
  padding: 4px 2px;
}
.notes__empty {
  margin: auto 0;
}
.pnote {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  width: 96px;
  min-height: 56px;
  padding: 8px 10px;
  border: 0;
  border-radius: 12px;
  background: var(--hit);
  font: inherit;
  text-align: left;
  color: var(--pen);
  cursor: pointer;
  transform: rotate(var(--r, 0deg));
  transition: transform 0.15s;
}
.pnote:nth-child(3n + 2) {
  background: var(--chip);
}
.pnote:nth-child(3n) {
  background: var(--inset);
}
.pnote b {
  font-size: 13px;
}
.pnote small {
  overflow: hidden;
  max-width: 100%;
  font-size: 11px;
  color: var(--pen-2);
  white-space: nowrap;
  text-overflow: ellipsis;
}
.pnote:not(:disabled):hover,
.pnote:focus-visible {
  outline: 2px solid var(--coffee-700);
  transform: rotate(0deg) translateY(-2px);
}
/* 한 쪽씩 이어지는 좁은 화면: 대화창 높이를 화면에 맞추고, 아직 없는 근거 쪽지는 감춰 대화창이 바로 이어지게 한다 */
@media (max-width: 820px) {
  .chat {
    height: clamp(360px, calc(100vh - 240px), 600px);
  }
  .chat--none {
    height: auto;
  }
  .chat--none .log {
    flex-basis: 120px;
  }
  .ev--none {
    display: none;
  }
}
</style>
