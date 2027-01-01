<script setup>
// 산책 일기: 앱 기록만으로(파일 없이 바로 보기) 또는 구글 지도 타임라인 파일을 더해(파일 고르기) 일기장으로 보여 준다.
// 일기장 순서: 돌아보기(요약 · 상장 · 일상 · 달력) → 하루하루(기억할 날 목차 · 특별한 날 한 장씩) → 내 펫에게 묻기.
// 같은 날짜는 한 장으로 합친다: 걸음 · 시간대 · 펫은 앱에서, 길 · 들른 곳 · 여행은 구글 지도에서(lib/diary.js mergeDays).
// 위치는 서버로 보내지 않고 저장하지도 않는다(새로고침하면 사라진다. 예외: 선택 동의를 켜면 먼 곳의 약 10km 칸만). 서버에서는 날짜별 앱 걸음 수
// (내 펫 응답의 합계와 내 기록 검색, 둘 다 있으면 검색 값), 시간대별 걸음, 닉네임, 내 펫(도감·날짜별로 같이 걸은 펫)과 내 통계만 받아 와 화면에서 맞춘다.
// 예시로 둘러보는 중(lib/demo.js)이거나 가짜 로그인(VITE_FIXTURES=1)일 때: 파일 없이 바로 보기는 예시 기록으로 열고,
// 구글 지도 파일을 연 일기에는 지어낸 걸음·펫을 붙이지 않는다(그날의 펫은 모찌로 둔다).
// AI 도우미(서버 /api/diary/…)는 두 가지로 나눈다. 실패하거나 한도를 넘어도 화면은 브라우저 규칙 결과로 그대로 보인다.
// - 앱 기록만 쓰는 것(묻기 답 · 일기 글): 늘 켜져 있다. 질문과 걸음 기록 요약(lib/askNotes.js)을 보내고 닉네임과 정확한 날짜는 보내지 않는다.
// - 장소 · 여행 · km가 들어가는 것(먼 곳의 칸 이름 · 장면 속 펫 자리 · 장소 이야기): 파일을 고를 때 선택 동의(aiPlaces)를 켠 사람만(lib/diaryAi.js).
import { computed, inject, onMounted, provide, ref, shallowRef, watch } from 'vue'
import { routerKey } from 'vue-router'
import { askQuestion, diaryAsk, diaryPetPose, diaryPlaceNames, diaryWrite, getOverview, getPets, searchRecords } from '../api/index.js'
import AskPages from '../components/diary/AskPages.vue'
import AwardPages from '../components/diary/AwardPages.vue'
import CoverPages from '../components/diary/CoverPages.vue'
import DailyPages from '../components/diary/DailyPages.vue'
import DayPages from '../components/diary/DayPages.vue'
import DiaryBook from '../components/diary/DiaryBook.vue'
import PageFrame from '../components/PageFrame.vue'
import ReviewPages from '../components/diary/ReviewPages.vue'
import SpecialIndex from '../components/diary/SpecialIndex.vue'
import { HERO_KEY } from '../components/diary/hero.js'
import { forgetTalk, useTalk } from '../lib/askStore.js'
import { converse, nextQuestions, similarQuestions, starters } from '../lib/askTalk.js'
import { buildAwards } from '../lib/awards.js'
import { addDays, buildDiary, diaryPetId, guessHome, heroOf, kstToday, loadAppSteps, mergeDays, monthCalendars, nicknameOf, petHours, petIndex, petStepDays, wa, yearReview } from '../lib/diary.js'
import { auth } from '../lib/auth.js'
import { demo } from '../lib/demo.js'
import { aiAnswer, askRequest, asksPlace, isPlaceTalk, memoryAfter } from '../lib/askNotes.js'
import { WALKER_FAILED, walkerReply } from '../lib/mateAsk.js'
import { DUNNO } from '../lib/petAsk.js'
import { namesMap, placeCells, placementsByDate, poseRequest } from '../lib/diaryAi.js'
import { stopWriting, writeItems, writeSoon, writtenOf } from '../lib/diaryWrite.js'
import { lookupCity } from '../lib/places.js'
import { pickScenes } from '../lib/scene.js'
import { specialDays } from '../lib/specialDays.js'
import { TimelineError, readTimelineFile } from '../lib/timeline.js'
import '../styles/diary.css'

const MIN_LOADER_MS = 900 // 풀밭 달리기가 깜빡하고 사라지지 않게
// 앱 걸음 한 쪽: 10초까지만 기다리고, 시간 초과 · 연결 실패면 두 번까지 다시 해 본다
const STEP_REQUEST = { timeout: 10000, retries: 2 }
const APP_LOOKBACK = 1399 // 앱 기록은 오늘까지 1,400일을 묻는다(검색 한 구간. 파일이 더 오래됐으면 파일의 첫날부터)
const TODAY = kstToday()
// 예시로 둘러보기 · 가짜 로그인 개발 화면: AI 도우미를 부르지 않는다. 앱 걸음·펫은 지어낸 값이라 바로 보기(sample)에서만 쓴다.
const FAKE_SERVER = import.meta.env.DEV && import.meta.env.VITE_FIXTURES === '1'
const noAccount = computed(() => FAKE_SERVER || demo.on)
const whyNoAccount = computed(() => (demo.on ? '예시로 보는 중이라' : '가짜 로그인이라'))
const sample = ref(false) // 예시 기록으로 바로 보기를 열었는가(실제 파일의 일기와 섞이지 않게 첫 장으로 돌아가거나 파일을 열면 지운다)
const noRecords = computed(() => noAccount.value && !sample.value)

const FORMAT_LABEL = { 'ios-legacy': '아이폰 파일', semantic: '신형 파일', 'android-legacy': '안드로이드 파일', records: '위치 기록 파일' }
const TABS = [
  { id: 'review', label: '돌아보기' },
  { id: 'days', label: '하루하루' },
  { id: 'ask', label: '묻기' },
]
const TIER_LABEL = { summary: '요약', awards: '상장', daily: '일상', calendar: '달력' }

const mode = ref(null) // null(첫 장) | app(앱 기록만) | file(앱 기록 + 구글 지도 파일)
const agreed = ref(false)
// 선택 동의(기본 꺼짐): 장소(도시 수준) · 여행 · 걸은 거리를 AI 도우미에 보내도 되는지. 새로고침하면 다시 꺼진다.
const aiPlaces = ref(false)
const aiReady = computed(() => auth.config?.diary_ai === true)
const aiTalk = computed(() => aiReady.value && !noAccount.value) // 앱 기록만 쓰는 AI. 늘 켜져 있고, 안 되면 규칙이 답한다
const reading = ref('') // '' | app | file
const error = ref('')
const quickNote = ref('ready') // 바로 보기: ready | empty | error
const timeline = ref(null) // { format, stats, days }
const petsRes = ref(null) // 내 펫 응답(status ok일 때만)
const petsState = ref('idle') // idle | loading | ok | error | off
const pets = computed(() => (petsRes.value ? petIndex(petsRes.value) : null))
const hours = computed(() => petHours(petsRes.value)) // 날짜 → 0~23시 걸음(예전 응답이면 비어 있다)
const nick = computed(() => nicknameOf(petsRes.value)) // 앱 닉네임(없거나 못 받았으면 null)
// 앱 걸음은 두 곳에서 같이 받는다. 먼저 온 쪽을 바로 보여 주고, 겹치는 날은 검색 값을 쓴다.
const petSteps = computed(() => petStepDays(petsRes.value)) // 내 펫 응답의 날짜별 합계(Map 날짜 → { steps }). 못 받았으면 null
const searchSteps = ref(new Map()) // 내 기록 검색(Map 날짜 → { steps }, partialBefore)
const searchState = ref('idle') // idle | loading | ok | empty(404) | error | off
const appSteps = computed(() => new Map([...(petSteps.value ?? []), ...searchSteps.value]))
const stepsPending = computed(() => searchState.value === 'loading' || petsState.value === 'loading')
// 화면에 말할 앱 걸음 상태: idle | loading | ok | empty | error | off. 둘 다 실패했을 때만 error
const appState = computed(() => {
  if (['idle', 'off'].includes(searchState.value)) return searchState.value
  if (appSteps.value.size) return 'ok'
  if (stepsPending.value) return 'loading'
  if (searchState.value === 'empty' && !petSteps.value?.size) return 'empty'
  return searchState.value === 'error' && !petSteps.value ? 'error' : 'ok'
})
// 일기 주인공으로 고른 펫(돌아보기의 내 펫들에서 누름). 고르지 않으면 앱에서 지금 같이 걷는 펫, 없으면 모찌.
const chosenPet = ref(null)
const diaryPet = computed(() => diaryPetId(pets.value, chosenPet.value))
// 일기 주인공 { id, name, portrait }: 묻기 · 하루 · 달력 쪽이 inject해서 같은 펫을 쓴다(펫 정보 전에는 모찌)
const hero = computed(() => heroOf(pets.value, chosenPet.value))
provide(HERO_KEY, hero)

// ---- 일기 값 ----------------------------------------------------------------------
const fileMode = computed(() => mode.value === 'file')
const home = computed(() => (timeline.value ? guessHome(timeline.value.days) : null))
const aiNames = ref(new Map()) // AI 도우미가 붙인 칸 이름(칸 → { name, country, kind })
const days = computed(() =>
  mode.value
    ? buildDiary(mergeDays(timeline.value?.days ?? [], appSteps.value), appSteps.value, {
        home: home.value,
        pets: pets.value,
        chosenPet: diaryPet.value,
        aiNames: aiNames.value,
        hours: hours.value,
        // 한쪽이 아직 오는 중이면 빈 날은 '알 수 없음'이 아니라 '불러오는 중'
        appStatus: stepsPending.value ? 'loading' : appState.value,
      })
    : [],
)
const googleDays = computed(() => days.value.filter((d) => d.google))
const review = computed(() => yearReview(days.value, { by: fileMode.value ? null : 'steps', today: TODAY }))
const calendars = computed(() => monthCalendars(days.value))
const matched = computed(() => days.value.filter((d) => d.steps != null).length)
const scenes = computed(() => (fileMode.value ? pickScenes(googleDays.value, review.value) : []))
const awards = computed(() => buildAwards(days.value, { today: TODAY }))
const special = computed(() => specialDays(days.value, { awards: awards.value, pets: pets.value, nick: nick.value })) // 날짜 → 까닭들
const specials = computed(() => days.value.filter((d) => special.value.has(d.date)).map((day) => ({ day, why: special.value.get(day.date) })))
// 집을 못 찾았거나, 집으로 고른 곳이 한국이 아니거나(해외에서만 찍힌 파일은 숙소를 집으로 본다), 거의 모든 날이 여행으로 잡히면 여행 판정이 믿기 어렵다고 알린다
const homeShaky = computed(() => {
  const list = googleDays.value // 앱 기록만 있는 날은 여행인지 알 수 없어 세지 않는다
  if (!fileMode.value || !list.length) return false
  if (!home.value) return true
  if (lookupCity(home.value)?.city.country !== '한국') return true
  return list.length >= 3 && list.filter((d) => d.trip).length / list.length > 0.6
})

// AI가 고른 장면 속 펫 자리(날짜 → { slot, direction, pose, caption }). 선택 동의를 켰을 때 서버 도우미가 채운다.
const placements = ref({})

// ---- AI 도우미(장소, 선택 동의) ----------------------------------------------------------
const aiState = ref('off') // off | fake | working | ok | rule | error
const aiNote = ref('')
const placeOn = computed(() => aiPlaces.value && !noAccount.value && Boolean(timeline.value))
let aiRun = 0 // 다른 파일을 열면 늦게 온 답은 버린다

/** 파일을 연 뒤 한 번: 먼 곳의 칸 이름 → (이름이 바뀐) 올해의 장면 속 펫 자리 */
async function decorate() {
  const run = ++aiRun
  aiNames.value = new Map()
  placements.value = {}
  aiNote.value = ''
  if (!aiPlaces.value || !timeline.value || noAccount.value) {
    aiState.value = aiPlaces.value && noAccount.value ? 'fake' : 'off'
    return
  }
  aiState.value = 'working'
  const notes = []
  let used = false
  try {
    const cells = placeCells(googleDays.value, home.value)
    if (cells.length) {
      const res = await diaryPlaceNames(cells)
      if (run !== aiRun) return
      aiNames.value = namesMap(res)
      used ||= res?.source === 'ai' || res?.source === 'cache'
      if (res?.note) notes.push(res.note)
    }
    const req = poseRequest(scenes.value)
    if (req.scenes.length) {
      const res = await diaryPetPose(req.scenes)
      if (run !== aiRun) return
      placements.value = placementsByDate(res, req.keys)
      used ||= res?.source === 'ai' || res?.source === 'cache'
      if (res?.note) notes.push(res.note)
    }
    aiState.value = used ? 'ok' : 'rule'
    aiNote.value = notes[0] ?? ''
  } catch {
    if (run !== aiRun) return
    aiState.value = 'error'
    aiNote.value = 'AI 도우미에 연결하지 못해 기본 그림으로 보여 드려요.'
  }
}

// ---- 일기장 쪽 순서 ------------------------------------------------------------------
// 지금 쪽은 번호가 아니라 key로 기억한다: 앱 기록이 늦게 와서 장 수가 바뀌어도 보던 쪽이 그대로다.
const FIRST = 'review:summary'
const INDEX_ROWS = 12 // 목차 한 펼침에 들어가는 날 수(한 쪽에 6일)
const atKey = ref(FIRST)
const dateOfKey = (key) => (key.startsWith('day:') ? key.slice(4) : null)
/**
 * key를 보고 있을 때의 쪽 목록. 하루하루에는 특별한 날만 있고,
 * 특별하지 않은 날을 열면(달력 · 묻기의 근거) 그날 한 장만 날짜 자리에 끼웠다가 다른 데로 가면 사라진다.
 */
function pagesFor(key) {
  const months = calendars.value.map((c) => c.month)
  const spreads = Math.max(1, Math.ceil(months.length / 2)) // 달력: 펼친 쪽마다 두 달
  const loose = dateOfKey(key)
  const dates = specials.value.map((x) => x.day.date)
  if (loose && !special.value.has(loose) && days.value.some((d) => d.date === loose)) dates.push(loose)
  dates.sort()
  return [
    { tab: 'review', tier: 'summary', key: FIRST },
    { tab: 'review', tier: 'awards', key: 'review:awards' },
    // 일상: 앱 기록 한 펼침, 파일이 있으면 구글 지도 기록 한 펼침 더
    ...(!fileMode.value || review.value?.stepDays ? [{ tab: 'review', tier: 'daily', part: 'steps', key: 'review:daily:steps' }] : []),
    ...(fileMode.value ? [{ tab: 'review', tier: 'daily', part: 'km', key: 'review:daily:km' }] : []),
    ...Array.from({ length: spreads }, (_, i) => {
      const mine = months.slice(i * 2, i * 2 + 2)
      return { tab: 'review', tier: 'calendar', part: i, months: mine, key: `review:calendar:${mine[0] ?? ''}` }
    }),
    ...Array.from({ length: Math.max(1, Math.ceil(dates.length / INDEX_ROWS)) }, (_, i) => ({ tab: 'days', part: i, key: `days:${i}` })),
    ...dates.map((date) => ({ tab: 'days', date, key: `day:${date}` })),
    { tab: 'ask', key: 'ask' },
  ]
}
/** 목록에서 key의 자리. 달력은 달이 늘면 짝이 바뀌므로 그 달이 든 쪽을 찾는다 */
function indexOfKey(list, key) {
  const i = list.findIndex((p) => p.key === key)
  if (i >= 0) return i
  const month = key.startsWith('review:calendar:') ? key.slice(16) : ''
  const near = month ? list.findIndex((p) => p.months?.includes(month)) : key.startsWith('days:') ? list.findLastIndex((p) => p.tab === 'days' && !p.date) : -1
  return Math.max(0, near)
}
const pages = computed(() => pagesFor(atKey.value))
const at = computed(() => indexOfKey(pages.value, atKey.value))
const direction = ref('next')
const page = computed(() => pages.value[at.value])
const tab = computed(() => page.value.tab)
const day = computed(() => (page.value.date ? (days.value.find((d) => d.date === page.value.date) ?? null) : null))
const why = computed(() => (day.value ? (special.value.get(day.value.date) ?? []) : []))
const specialAt = computed(() => (day.value ? specials.value.findIndex((x) => x.day.date === day.value.date) : -1))
const monthDays = computed(() => (day.value ? specials.value.map((x) => x.day).filter((d) => d.date.slice(0, 7) === day.value.date.slice(0, 7)) : []))

function go(key) {
  if (!key || key === page.value.key) return
  const from = [at.value, dateOfKey(page.value.key)]
  const list = pagesFor(key)
  const i = indexOfKey(list, key)
  const date = dateOfKey(list[i].key)
  // 끼운 장이 사라지거나 생기면 번호가 밀리므로, 날짜끼리는 날짜로 앞뒤를 정한다
  direction.value = (date && from[1] ? date > from[1] : i >= from[0]) ? 'next' : 'prev'
  atKey.value = list[i].key
}
const turn = (n) => go(pages.value[at.value + n]?.key)
function setTab(id) {
  dropBack()
  go(pages.value.find((p) => p.tab === id)?.key) // 하루하루는 목차부터
}
const setTier = (tier) => go(pages.value.find((p) => p.tier === tier)?.key)
const setCalendar = (i) => go(pages.value.find((p) => p.tier === 'calendar' && p.part === i)?.key)
const pickedAward = ref(null) // 상장첩에서 고른 상장 id
function showAward(id) {
  pickedAward.value = id
  go('review:awards')
}
/** 날짜 쪽으로 간다. 달력에서 왔으면(from === 'calendar') 돌아가기 리본을 단다. */
function jump(date, from) {
  if (!days.value.some((d) => d.date === date)) return
  if (from === 'calendar') {
    backTo.value = page.value.key
    // 브라우저 뒤로 가기도 같은 동작: 기록을 한 칸 쌓아 두고, 뒤로 가면 달력 쪽으로 돌린다
    if (router) router.push({ query: { ...router.currentRoute.value.query, from: 'calendar' } }).catch(() => {})
  }
  go(`day:${date}`)
}

// ---- AI가 쓰는 일기 글(lib/diaryWrite.js) --------------------------------------------------
// 일기를 연 뒤 뒤에서 받아 두고, 보고 있는 장의 글은 중간에 바꾸지 않는다(다음에 그 장을 열 때부터 보인다). 못 받은 글은 규칙 글 그대로다.
// 기록이 다 온 뒤에 만든다(걸음 · 펫 · 장소 이름이 아직 오는 중이면 숫자가 바뀔 수 있다)
const writable = computed(() => {
  if (!mode.value || !aiTalk.value || stepsPending.value || appState.value === 'idle' || aiState.value === 'working') return null
  const ctx = { days: days.value, review: review.value, awards: awards.value, pets: pets.value, hero: hero.value, nick: nick.value, today: TODAY }
  return writeItems({ ctx, specials: specials.value, names: { nick: [nick.value].filter(Boolean) }, place: placeOn.value, fileMode: fileMode.value })
})
const EAGER_DAYS = 6 // 하루하루를 열기 전에는 앞의 며칠만 받아 둔다(열어 보지 않을 글까지 부르지 않게)
const sawDays = ref(false)
/** 받을 순서: 한 해 정리 → 상장 → 지금 보는 날에서 가까운 날부터 */
watch([writable, () => page.value.key], ([items]) => {
  if (tab.value === 'days') sawDays.value = true
  if (!items) return stopWriting()
  const here = day.value?.date ?? ''
  const near = specials.value.findIndex((x) => x.day.date >= here)
  const order = specials.value.map((x, i) => [Math.abs(i - near), `day:${x.day.date}`]).sort((a, b) => a[0] - b[0]).map((x) => x[1])
  const names = [...items.keys()].filter((name) => !name.startsWith('day:'))
  writeSoon([...names, ...(sawDays.value ? order : order.slice(0, EAGER_DAYS))].map((name) => items.get(name)).filter(Boolean), { scope: placeOn.value ? 'place' : 'app', nick: Boolean(nick.value), post: diaryWrite })
})
const opened = shallowRef(new Map()) // 이 장을 열었을 때까지 받은 글(이름 → { key, text })
watch(
  [() => page.value.key, pickedAward, mode, () => hero.value.id, aiTalk],
  () => (opened.value = new Map([...(writable.value ?? [])].map(([name, item]) => [name, { key: item.key, text: writtenOf(item) }]))),
)
/** 이 장에 보일 AI 글. 여는 동안 기록이 바뀌었으면(내용이 달라졌으면) 규칙 글을 쓴다 */
const written = (name) => {
  const got = opened.value.get(name)
  return got?.text && writable.value?.get(name)?.key === got.key ? got.text : null
}
const awardNotes = computed(() => Object.fromEntries(awards.value.got.map((a) => [a.id, written(`award:${a.id}`)?.note]).filter((x) => x[1])))

// ---- 돌아가기 리본("← 달력") -----------------------------------------------------------
const router = inject(routerKey, null) // 라우터 없이 띄운 테스트에서도 동작하게
const backTo = ref(null) // 돌아갈 달력 쪽 key
const backLabel = computed(() => (backTo.value != null && tab.value === 'days' ? '달력' : ''))
const fromCalendar = () => router?.currentRoute.value.query.from === 'calendar'
function goBack() {
  if (backTo.value == null) return
  if (fromCalendar()) return router.back() // 아래 watch가 쪽을 돌린다
  const key = backTo.value
  backTo.value = null
  go(key)
}
/** 리본을 지운다(옆 탭으로 가거나 일기를 닫을 때). 쌓아 둔 주소 표시도 조용히 지운다. */
function dropBack() {
  if (backTo.value == null) return
  backTo.value = null
  if (fromCalendar()) {
    const { from, ...query } = router.currentRoute.value.query
    router.replace({ query }).catch(() => {})
  }
}
if (router) {
  watch(
    () => router.currentRoute.value.query.from,
    (now, before) => {
      if (before === 'calendar' && now !== 'calendar' && backTo.value != null) {
        const key = backTo.value
        backTo.value = null
        go(key)
      }
    },
  )
}
// 하루하루 밖으로 넘어가면(앞 장 버튼 등) 리본을 지운다
watch(tab, (t) => {
  if (t !== 'days') dropBack()
  if (t === 'ask' && mode.value) fetchOverview() // 통계는 묻기를 열 때 받는다
})
const pageLabel = computed(() => {
  const p = page.value
  if (p.tab === 'ask') return '내 펫에게 묻기'
  if (p.date) {
    const [, m, d] = p.date.split('-').map(Number)
    return `${m}월 ${d}일 · ${specialAt.value >= 0 ? `${specialAt.value + 1} / ${specials.value.length}` : '달력에서 꺼낸 날'}`
  }
  if (p.tab === 'days') return '하루하루 · 목차'
  if (p.tier === 'calendar') return `돌아보기 · 달력${p.months.length ? ` ${p.months.map((m) => Number(m.slice(5))).join('·')}월` : ''}`
  return `돌아보기 · ${TIER_LABEL[p.tier]}`
})

// ---- 앱 기록 받기 ------------------------------------------------------------------
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
// 일기를 열 때마다 실행 번호를 올린다: 이전 일기의 늦은 걸음 응답이 새 일기 위에 덮이지 않게
let openRun = 0

/** 앱 걸음을 물을 날짜의 처음과 끝: 앱 기록이 있는 날을 모두 일기에 넣으므로 파일 기간보다 넓다 */
const stepRange = computed(() => {
  const first = timeline.value?.days[0]?.date
  const last = timeline.value?.days.at(-1)?.date
  const from = addDays(TODAY, -APP_LOOKBACK)
  return [first && first < from ? first : from, last && last > TODAY ? last : TODAY]
})

/** 앱 걸음을 내 기록 검색으로 받아 이미 받은 것(searchSteps)에 더한다. before를 주면 그날보다 앞만 */
async function fetchSteps(run, before = null) {
  if (noRecords.value) {
    searchState.value = 'off'
    return
  }
  searchState.value = 'loading'
  const [from, to] = stepRange.value
  try {
    const got = await loadAppSteps([from, before ? addDays(before, -1) : to], (query) => searchRecords(query, STEP_REQUEST))
    if (run !== openRun) return
    const all = new Map([...searchSteps.value, ...got])
    all.partialBefore = got.partialBefore
    searchSteps.value = all
    searchState.value = 'ok'
  } catch (err) {
    if (run !== openRun) return
    // 다시 불러오다 실패했으면 먼저 받은 쪽은 그대로 둔다. 404: 이 계정에 앱 걸음 기록이 아예 없다(오류가 아니라 '앱 기록이 없어요')
    if (searchSteps.value.size) searchState.value = 'ok'
    else searchState.value = err?.status === 404 ? 'empty' : 'error'
  }
}
// 검색이 일부만 왔고 내 펫 응답의 걸음도 못 받았으면 오래된 날이 빈다(내 펫 쪽이 왔으면 그 값으로 채운다)
const stepsPartial = computed(() => !stepsPending.value && !petSteps.value && Boolean(searchSteps.value.partialBefore))
// 둘 다 실패했거나 위처럼 비었으면 '다시 불러오기'를 보여 준다. 일부만 왔으면 못 받은(더 오래된) 날만 다시 묻는다
const stepsMissing = computed(() => appState.value === 'error' || stepsPartial.value)
function reloadSteps() {
  fetchSteps(openRun, searchSteps.value.partialBefore)
  fetchPets()
}

/** 내 펫(펫 · 걸음 · 시간대 · 닉네임). 어느 일기를 열든 같은 값이라 한 번 받으면 다시 묻지 않는다(실패했을 때만 다시) */
let petsAsking = null
let petsRun = 0 // 첫 장으로 돌아가면 올린다: 버린 요청의 늦은 응답이 새 응답을 덮지 않게
function fetchPets() {
  if (noRecords.value) {
    petsRes.value = null
    petsState.value = 'off'
    return Promise.resolve()
  }
  if (petsState.value === 'ok') return Promise.resolve()
  petsAsking ??= (async (run) => {
    petsState.value = 'loading'
    try {
      const res = await getPets()
      if (run !== petsRun) return
      petsRes.value = res?.status === 'ok' ? res : null
      petsState.value = petsRes.value ? 'ok' : 'error'
    } catch {
      if (run !== petsRun) return
      petsRes.value = null
      petsState.value = 'error'
    }
    petsAsking = null
  })(petsRun)
  return petsAsking
}
// 첫 장에서 닉네임을 부르고 '바로 보기'가 빨리 열리도록 미리 받아 둔다
onMounted(fetchPets)

// ---- 일기 열기 ---------------------------------------------------------------------
function startBook(kind) {
  mode.value = kind
  sawDays.value = false
  atKey.value = FIRST
  direction.value = 'next'
  pickedAward.value = null
}

/** 예시 기록을 지운다. 이 뒤로는 예시 걸음 · 펫 · 통계와 그 대화가 남지 않는다 */
function dropSample() {
  if (!sample.value) return
  sample.value = false
  petsRun += 1
  petsAsking = null
  petsRes.value = null
  petsState.value = 'off'
  overviewAsking = null
  overview.value = null
  overviewState.value = 'idle'
  forgetTalk()
}

/** 파일 없이 바로 보기: 앱 기록이 하루라도 오면 연다. 위치를 쓰지 않아 동의를 묻지 않는다. 예시로 둘러보는 중이면 예시 기록으로 연다 */
async function openApp() {
  if (reading.value) return
  sample.value = noAccount.value
  error.value = ''
  quickNote.value = 'ready'
  reading.value = 'app'
  const started = Date.now()
  const run = ++openRun
  aiRun += 1
  timeline.value = null
  searchSteps.value = new Map()
  const searching = fetchSteps(run)
  await fetchPets()
  if (!petSteps.value?.size) await searching
  await wait(Math.max(0, MIN_LOADER_MS - (Date.now() - started)))
  if (run !== openRun) return
  reading.value = ''
  if ([...appSteps.value.values()].some((s) => s.steps > 0)) return startBook('app')
  // 검색이 기록 없음(404)이나 빈 목록이라고 답했으면 기록이 없는 것. 검색이 실패했으면 다시 물어볼 수 있게 한다
  quickNote.value = searchState.value === 'error' ? 'error' : 'empty'
}

async function openFile(load) {
  dropSample()
  error.value = ''
  reading.value = 'file'
  const started = Date.now()
  const run = ++openRun
  try {
    const result = await load()
    await wait(Math.max(0, MIN_LOADER_MS - (Date.now() - started)))
    if (run !== openRun) return
    searchSteps.value = new Map()
    timeline.value = result
    startBook('file')
    // 두 요청을 같이 보낸다(기다리지 않는다): 늦거나 실패한 쪽이 다른 쪽을 막지 않게
    fetchSteps(run)
    fetchPets()
    decorate()
  } catch (err) {
    timeline.value = null
    mode.value = null
    error.value = err instanceof TimelineError ? err.message : '파일을 읽다가 문제가 생겼어요. 다른 파일로 다시 해 보세요.'
  } finally {
    if (run === openRun) reading.value = ''
  }
}

function onFile(e) {
  const file = e.target.files?.[0]
  e.target.value = ''
  if (!file) return
  if (!agreed.value) {
    error.value = '먼저 위 동의에 체크해 주세요.'
    return
  }
  openFile(() => readTimelineFile(file))
}

/** 첫 장으로: 파일과 걸음을 모두 지운다. 닉네임 · 펫은 첫 장에서도 쓰므로 받은 값을 그대로 두고, 묻기의 대화도 남긴다(lib/askStore.js) */
function clearAll() {
  dropBack()
  dropSample()
  openRun += 1
  aiRun += 1
  mode.value = null
  aiNames.value = new Map()
  aiState.value = 'off'
  aiNote.value = ''
  placements.value = {}
  timeline.value = null
  searchSteps.value = new Map()
  searchState.value = 'idle'
  chosenPet.value = null
  agreed.value = false
  aiPlaces.value = false
  error.value = ''
  quickNote.value = 'ready'
  atKey.value = FIRST
  if (petsState.value !== 'ok') {
    petsRun += 1
    petsAsking = null
    fetchPets()
  }
}

// ---- 내 통계(묻기에서만 쓴다) ----------------------------------------------------------
// 내 통계 화면과 같은 응답(/api/me/overview/)을 그대로 읽는다. 못 불러와도 일기 답은 그대로 된다.
const overview = ref(null)
const overviewState = ref('idle') // idle | loading | ok | error | off
let overviewAsking = null
function fetchOverview() {
  if (noRecords.value) {
    overviewState.value = 'off'
    return Promise.resolve()
  }
  if (overviewState.value === 'ok') return Promise.resolve()
  overviewAsking ??= (async () => {
    overviewState.value = 'loading'
    const mine = sample.value
    try {
      const got = await getOverview()
      if (mine !== sample.value) return // 기다리는 동안 예시 일기를 닫았다
      overview.value = got
      overviewState.value = overview.value ? 'ok' : 'error'
    } catch {
      if (mine === sample.value) overviewState.value = 'error'
    } finally {
      overviewAsking = null
    }
  })()
  return overviewAsking
}

// ---- 내 펫에게 묻기 ------------------------------------------------------------------
// 모든 질문에 AI가 답한다: 브라우저가 계산한 기록 쪽지와 규칙으로 찾은 답(초안)을 보내고, AI는 뜻을 알아듣고 펫처럼 말한다(lib/askNotes.js).
// AI가 실패했거나 숫자가 쪽지와 다르면 규칙 답(lib/askTalk.js)을 보인다. AI로 보내지 않는 질문:
// 이름을 알려 주는 말, 어느 해인지 되묻는 말, 선택 동의 없이 장소 · 여행 · km를 묻는 말(규칙이 답한다. 나머지는 앱 기록만으로 만든 초안과 쪽지를 보낸다),
// 다른 산책러의 닉네임을 대는 말(앱의 묻기가 AI 없이 견준다. lib/mateAsk.js).
// 대화는 다른 메뉴에 다녀오거나 파일을 열고 닫아도 남는다. 브라우저 메모리에만 있고 로그아웃하면 지워진다(lib/askStore.js).
const OVERVIEW_WAIT_MS = 4000 // AI에 보낼 통계 쪽지를 기다리는 시간(통계로만 답할 수 있는 질문은 끝까지 기다린다)
const { messages, memory, called, told, callMe, addTurn } = useTalk()
const askContext = () => ({
  days: days.value,
  review: review.value,
  hero: hero.value,
  nick: called.value ?? nick.value, // 묻기에서 알려 준 이름이 있으면 그 이름으로
  appNick: nick.value,
  mine: [auth.user?.name, ...told].filter(Boolean), // 로그인 이름으로 불러도 나로 알아듣는다
  awards: awards.value,
  pets: pets.value,
  overview: overview.value,
  overviewState: overviewState.value,
  today: TODAY,
})
/** 파일을 열었지만 장소를 보내는 데 동의하지 않았으면, AI에는 앱 기록만으로 만든 일기를 쓴다 */
function appOnly(ctx) {
  if (ctx.days.every((d) => d.google === false)) return ctx
  const only = buildDiary(mergeDays([], appSteps.value), appSteps.value, { pets: pets.value, chosenPet: diaryPet.value, hours: hours.value })
  return { ...ctx, days: only, review: yearReview(only, { by: 'steps', today: TODAY }), awards: buildAwards(only, { today: TODAY }) }
}
const starts = computed(() => starters(askContext()))
const diaryDates = computed(() => new Set(days.value.map((d) => d.date)))
const busy = computed(() => Boolean(messages.value.at(-1)?.waiting)) // 답을 기다리는 동안은 다음 질문을 받지 않는다
// 마지막 답 아래의 버튼: 못 알아들었으면 비슷한 질문 3개, 아니면 이어서 물을 만한 질문 2개(AI가 고른 것 먼저)
const nexts = computed(() => {
  const [me, pet] = messages.value.slice(-2)
  if (!pet || pet.waiting) return []
  if (pet.unclear || (pet.help && pet.from !== 'ai')) return similarQuestions(me.text, starts.value)
  const mine = (pet.next ?? []).filter((q) => q !== me.text)
  return mine.length >= 2 ? mine : [...new Set([...mine, ...nextQuestions(memory.value, askContext(), [me.text])])].slice(0, 2)
})

const THINKING = { text: '생각하는 중', expression: 'calm', waiting: true, local: true }
const bubble = (rule) => ({
  text: rule.answer,
  expression: rule.expression,
  evidence: rule.evidence,
  note: rule.note ?? null,
  stat: rule.stat,
  local: rule.local,
  unclear: rule.unclear,
  help: rule.help,
  secret: rule.secret,
  waiting: false,
})
/** 다른 산책러와 닮은 정도: 닉네임은 AI로 보내지 않고 앱의 묻기에만 묻는다 */
async function askWalker(q, rule) {
  const { patch, isLast } = addTurn(q, { ...THINKING, secret: true })
  let got = WALKER_FAILED
  try {
    if (noRecords.value) got = { ...WALKER_FAILED, answer: `${whyNoAccount.value} 다른 산책러는 찾아볼 수 없어.` }
    else got = walkerReply(await askQuestion(rule.walker, { timeout: 10000 }))
  } catch {
    // 못 받으면 조금 있다가 다시 물어봐 달라고 한다
  }
  patch(bubble({ ...rule, ...got }))
  if (isLast()) memory.value = rule.memory
}
async function ask(q) {
  if (busy.value) return
  // 기다리는 동안 일기를 닫아도 물어본 때의 일기로 답한다
  let ctx = askContext()
  const before = memory.value
  const earlier = messages.value
  let rule = converse(q, ctx, before)
  const scope = placeOn.value ? 'place' : 'app'
  const forAi = () => aiTalk.value && !rule.secret && rule.name === undefined && !rule.askYear && (scope === 'place' || !asksPlace(q, rule, ctx.days, before))
  if (rule.walker) return askWalker(q, rule)
  const useAi = forAi()
  const { patch, isLast } = addTurn(q, useAi || rule.needsOverview ? THINKING : { ...bubble(rule), place: isPlaceTalk(q, rule, ctx.days, before) })
  const finish = (value, next = rule.memory) => {
    patch(value)
    if (!isLast()) return
    memory.value = next
    if (rule.name !== undefined) callMe(rule.name)
  }
  // 통계가 있어야 답할 수 있는 질문이면 기다린다. AI에 보낼 통계 쪽지도 잠깐은 기다린다
  if (rule.needsOverview || (useAi && !overview.value && overviewState.value !== 'error')) {
    await (rule.needsOverview ? fetchOverview() : Promise.race([fetchOverview(), wait(OVERVIEW_WAIT_MS)]))
    ctx = { ...ctx, overview: overview.value, overviewState: overviewState.value }
    rule = converse(q, ctx, before)
  }
  const plain = { ...bubble(rule), place: isPlaceTalk(q, rule, ctx.days, before) }
  if (!useAi || !forAi()) return finish(plain)
  const mine = scope === 'place' ? ctx : appOnly(ctx)
  const draft = mine === ctx ? rule : converse(q, mine, before)
  // 앱 기록에는 없고 지도 기록에만 있는 날처럼, 앱 기록만으로 답이 안 되면 규칙 답을 쓴다
  const lost = (r) => r.unclear || r.empty || r.answer.includes(DUNNO)
  if (mine !== ctx && lost(draft) && !lost(rule)) return finish(plain)
  const names = { nick: [ctx.nick, ctx.appNick, ...told].filter(Boolean), mate: ctx.overview?.soulmate?.nickname ?? null, me: auth.user?.name || null }
  try {
    const request = askRequest(q, { ctx: mine, rule: draft, memory: before, messages: earlier, scope, names })
    const res = await diaryAsk(request.body)
    const answer = aiAnswer(res, request, { days: ctx.days })
    if (answer) finish({ ...answer, from: 'ai', waiting: false }, memoryAfter(answer, draft))
    else finish({ ...plain, hint: res?.note })
  } catch {
    finish({ ...plain, hint: 'AI에 연결하지 못해 일기에서 찾은 답을 보여 드려요.' })
  }
}
</script>

<template>
  <PageFrame>
    <template #sky>
      <h1 class="sky__title">산책 일기</h1>
      <p class="sky__desc">내 산책 기록을 {{ wa(hero.name) }} 함께 한 장씩 넘겨 보는 일기장이에요.</p>
    </template>

    <div class="diary">
      <div v-if="mode" class="head__right">
        <span v-if="fileMode" class="badge">{{ FORMAT_LABEL[timeline.format] ?? '타임라인' }} · {{ timeline.stats.days }}일</span>
        <span v-else class="badge">{{ sample ? '예시 기록' : '댕댕워커즈 기록' }} · {{ days.length }}일</span>
        <span v-if="fileMode || stepsPending || stepsPartial" class="app" :class="`app--${appState}`">
          <template v-if="!fileMode">{{ stepsPending ? '더 불러오는 중…' : '오래된 날은 다 못 불러왔어요' }}</template>
          <template v-else-if="appState === 'loading'">앱 걸음 맞추는 중…</template>
          <template v-else-if="appState === 'ok'">앱 걸음 {{ matched }}일 맞춤{{ stepsPending ? ' (더 불러오는 중…)' : stepsPartial ? ' (오래된 날은 다 못 불러왔어요)' : '' }}</template>
          <template v-else-if="appState === 'empty'">앱 기록이 없어요</template>
          <template v-else-if="appState === 'error'">앱 걸음을 불러오지 못했어요</template>
          <template v-else-if="appState === 'off'">{{ whyNoAccount }} 앱 걸음을 붙이지 않았어요</template>
        </span>
        <button v-if="stepsMissing" type="button" class="btn btn--small" @click="reloadSteps">다시 불러오기</button>
        <span v-if="aiState !== 'off'" class="app" :class="`app--ai-${aiState}`">
          <template v-if="aiState === 'working'">AI 도우미가 장소·장면을 고르는 중…</template>
          <template v-else-if="aiState === 'ok'">AI 도우미가 장소·장면을 골랐어요</template>
          <template v-else-if="aiState === 'fake'">{{ whyNoAccount }} AI 도우미를 부르지 않았어요</template>
          <template v-else>{{ aiNote || 'AI 없이 기본 그림으로 보여 드려요' }}</template>
        </span>
        <button type="button" class="btn btn--small" @click="clearAll">{{ fileMode ? '다른 파일 열기' : '첫 장으로 돌아가기' }}</button>
      </div>

      <DiaryBook v-if="!mode" page-key="cover" page-label="첫 장">
        <CoverPages
          v-model:agreed="agreed"
          v-model:ai-places="aiPlaces"
          :ai-ready="aiReady"
          :ai-talk="aiTalk"
          :reading="reading"
          :error="error"
          :quick="quickNote"
          :sample="noAccount"
          :nick="nick"
          @file="onFile"
          @quick="openApp"
        />
      </DiaryBook>

      <DiaryBook
        v-else
        :tabs="TABS"
        :tab="tab"
        :page-key="page.key"
        :direction="direction"
        :can-prev="at > 0"
        :can-next="at < pages.length - 1"
        :page-label="pageLabel"
        :back="backLabel"
        @back="goBack"
        @update:tab="setTab"
        @prev="turn(-1)"
        @next="turn(1)"
      >
        <AwardPages
          v-if="page.tier === 'awards'"
          :awards="awards"
          :picked="pickedAward"
          :days="days"
          :nick="nick"
          :award-notes="awardNotes"
          @update:tier="setTier"
          @update:picked="(id) => (pickedAward = id)"
          @jump="jump"
        />
        <DailyPages v-else-if="page.tier === 'daily' && review" :key="page.key" :review="review" :part="page.part" :file-mode="fileMode" @update:tier="setTier" @jump="jump" />
        <ReviewPages
          v-else-if="tab === 'review' && review"
          :review="review"
          :days="days"
          :file-mode="fileMode"
          :nick="nick"
          :awards="awards"
          :special="special"
          :calendars="calendars"
          :scenes="scenes"
          :pets="pets"
          :pets-state="petsState"
          :chosen-pet="diaryPet"
          :app-state="appState"
          :placements="placements"
          :tier="page.tier"
          :calendar-page="page.part ?? 0"
          :talk="written('review')?.talk ?? null"
          :award-notes="awardNotes"
          @update:tier="setTier"
          @update:calendar-page="setCalendar"
          @update:chosen-pet="(id) => (chosenPet = id)"
          @jump="jump"
          @award="showAward"
        />
        <DayPages
          v-else-if="day"
          :ai="placeOn"
          :day="day"
          :why="why"
          :index="specialAt"
          :total="specials.length"
          :month-days="monthDays"
          :days="days"
          :file-mode="fileMode"
          :nick="nick"
          :written="written(`day:${day.date}`)"
          :caption="placements[day.date]?.caption ?? null"
          @jump="jump"
          @award="showAward"
        />
        <SpecialIndex
          v-else-if="tab === 'days'"
          :days="specials"
          :page="page.part"
          :per-leaf="INDEX_ROWS / 2"
          :total="days.length"
          :file-mode="fileMode"
          @jump="jump"
          @calendar="setTier('calendar')"
        />
        <AskPages v-else-if="tab === 'ask'" :messages="messages" :suggestions="starts.diary" :about="starts.about" :next="nexts" :dates="diaryDates" :ai="aiTalk" :places="placeOn" :busy="busy" @ask="ask" @jump="jump" />
      </DiaryBook>
      <template v-if="mode">
        <p v-if="homeShaky" class="notice tiny" role="note">집을 찾지 못해 여행 판정이 정확하지 않을 수 있어요.</p>
        <p class="keys tiny">← → 키나 손가락으로 밀어서 장을 넘길 수 있어요.</p>
      </template>
    </div>
  </PageFrame>
</template>

<style scoped>
.head__right {
  margin-bottom: 14px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.app {
  font-size: 13px;
  color: var(--ink-2);
}
.app--error,
.app--ai-error {
  color: var(--down);
}
.keys {
  margin: 12px 0 0;
  text-align: center;
  color: var(--pen-2);
}
.notice {
  margin: 12px 0 0;
  text-align: center;
  color: var(--warn);
}
</style>
