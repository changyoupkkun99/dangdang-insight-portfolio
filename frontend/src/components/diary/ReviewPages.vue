<script setup>
// 돌아보기의 요약과 달력(펼친 두 쪽). 상장은 AwardPages, 일상은 DailyPages.
// 요약 왼쪽: 큰 숫자 · 내 펫들 · 선 그래프(+ 파일이 있으면 앱/구글 날짜 띠). 오른쪽: 펫의 정리 · 다이어리 판(올해의 장면 · 올해 받은 상장).
// 달력: 한 쪽에 한 달. 날짜나 사진을 누르면 그날 장으로 넘어간다(jump).
import { computed } from 'vue'
import { ga, rang, tripLabel, wa } from '../../lib/diary.js'
import { reviewTalk } from '../../lib/diaryWrite.js'
import { awardSay } from '../../lib/specialDays.js'
import { MOCHI_EXPRESSIONS } from '../../lib/mochi.js'
import { petPlacement } from '../../lib/scene.js'
import AwardArt from './AwardArt.vue'
import DialogueBox from './DialogueBox.vue'
import HeroFace from './HeroFace.vue'
import { useHero } from './hero.js'
import MixBar from './MixBar.vue'
import MonthCalendar from './MonthCalendar.vue'
import MonthLine from './MonthLine.vue'
import NextAward from './NextAward.vue'
import PixIcon from './PixIcon.vue'
import PolaCard from './PolaCard.vue'
import SceneArt from './SceneArt.vue'
import TierTabs from './TierTabs.vue'

const props = defineProps({
  review: { type: Object, required: true },
  days: { type: Array, default: () => [] },
  fileMode: { type: Boolean, default: false }, // 구글 지도 파일을 같이 열었는지
  nick: { type: String, default: null },
  awards: { type: Object, default: null }, // lib/awards.js buildAwards 결과
  special: { type: Map, default: () => new Map() }, // lib/specialDays.js 결과(달력에 표시)
  calendars: { type: Array, default: () => [] },
  tier: { type: String, default: 'summary' }, // summary | calendar
  scenes: { type: Array, default: () => [] }, // lib/scene.js pickScenes 결과(파일이 있을 때만)
  pets: { type: Object, default: null }, // lib/diary.js petIndex 결과
  petsState: { type: String, default: 'idle' }, // idle | loading | ok | error | off
  chosenPet: { type: String, default: 'mochi' }, // 일기 주인공 펫 id(내 펫들에서 가진 펫을 누르면 바뀐다)
  appState: { type: String, default: 'ok' }, // 앱 걸음: idle | loading | ok | empty | error | off
  placements: { type: Object, default: () => ({}) }, // (선택) 날짜 → AI가 고른 펫 자리 { slot, direction, pose, caption }
  talk: { type: Array, default: null }, // AI가 쓴 한 해 정리 대사(lib/diaryWrite.js). 없으면 규칙 글
  awardNotes: { type: Object, default: () => ({}) }, // 상장 id → AI가 쓴 쪽지 한 줄
  calendarPage: { type: Number, default: 0 }, // 달력: 몇 번째 펼친 쪽(한 쪽에 한 달, 펼친 쪽에 두 달)
})
const emit = defineEmits(['update:tier', 'update:calendarPage', 'update:chosenPet', 'jump', 'award'])

const r = computed(() => props.review)
const md = (iso) => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`
const num = (n) => Math.round(n).toLocaleString('ko-KR')
const yearText = computed(() => r.value.years.join('~'))
/** 요약 기간의 날짜: 일기가 두 해에 걸치면 연도를 붙인다 */
const ymd = (iso) => (r.value.years.length > 1 ? `${iso.slice(0, 4)}년 ` : '') + md(iso)

// 닉네임은 이 화면에서 제목과 첫마디에만 부른다. AI가 쓴 글이 있으면 그것을, 없으면 규칙 글을 쓴다
const lines = computed(() => (props.talk?.length ? props.talk : reviewTalk(r.value, { nick: props.nick, awards: props.awards, fileMode: props.fileMode })))

const moods = computed(() => MOCHI_EXPRESSIONS.map((e) => ({ ...e, n: r.value.moodCount[e.id] ?? 0 })).filter((e) => e.n > 0))

// 내 펫들: 도감 순서 그대로. 안 가진 펫은 이름 대신 ???와 실루엣.
const petList = computed(() => props.pets?.list ?? [])
const ownedCount = computed(() => petList.value.filter((p) => p.owned).length)
// 일기 주인공(WalkDiaryView가 내려 줌): 고른 펫 → 앱 짝꿍 → 모찌
const hero = useHero()
const title = computed(() => {
  if (props.fileMode) return `${yearText.value}년, ${wa(hero.value.name)} 걸은 길`
  return props.nick ? `${wa(props.nick)} ${hero.value.name}의 산책` : `${yearText.value}년, ${wa(hero.value.name)} 걸은 날`
})
// 앱 걸음이 하루도 없을 때: 못 불러온 것, 기록이 없는 계정, 이 기간만 모르는 것을 나눠 말한다
const appStepEmpty = computed(
  () =>
    ({ error: '불러오지 못했어요', off: '붙이지 않았어요', empty: '앱 기록이 없어요', loading: '불러오는 중…', idle: '불러오는 중…' })[props.appState] ??
    '알 수 없음',
)

// ---- 요약 아래 선 그래프: 앱만 보면 주마다 하루 평균 걸음, 파일이 있으면 달마다 앱 걸음(없으면 걸은 거리) ----
const WEEK_MAX = 26 // 반년. 더 길면 점이 붙어서 최근 것만 그린다
const useSteps = computed(() => r.value.stepDays > 0)
const multiYear = computed(() => r.value.years.length > 1)
const monthName = (key) => (multiYear.value ? `${key.slice(2, 4)}.${Number(key.slice(5))}` : `${Number(key.slice(5))}월`)
const graph = computed(() => {
  if (!props.fileMode) {
    const weeks = r.value.weeks.slice(-WEEK_MAX)
    return {
      name: '주마다 하루 평균 걸음',
      note: r.value.weeks.length > WEEK_MAX ? `최근 ${WEEK_MAX}주` : '',
      one: '한 주 치 기록이라 주마다 비교할 선은 아직 없어요.',
      points: weeks.map((w) => ({ key: w.start, label: `${Number(w.start.slice(5, 7))}/${Number(w.start.slice(8))}`, value: w.avg, text: `${num(w.avg)}걸음` })),
    }
  }
  return {
    name: useSteps.value ? '달마다 앱 걸음' : '달마다 걸은 거리',
    note: '',
    one: '한 달 치 기록이라 달마다 비교할 선은 아직 없어요.',
    // 앱 기록이 없는 달은 0걸음이 아니라 모르는 달이라 점을 찍지 않는다
    points: r.value.months.filter((m) => !useSteps.value || m.stepDays > 0).map((m) => ({
      key: m.month,
      label: monthName(m.month),
      value: useSteps.value ? m.steps : m.meters,
      text: useSteps.value ? `${num(m.steps)}걸음` : `${m.km}km`,
    })),
  }
})

// ---- 다이어리 판: 올해의 장면 · 올해 받은 상장 -------------------------------------------------
const AWARD_SHOW = 3
const lastYear = computed(() => r.value.years.at(-1))
// 일기의 마지막 해에 받은 상장. 그해에 받은 것이 없으면 지금까지 받은 상장을 보여 준다
const prizes = computed(() => {
  const got = props.awards?.got ?? []
  const mine = got.filter((a) => a.at.startsWith(lastYear.value))
  return mine.length ? { title: '올해 받은 상장', list: mine } : { title: '받은 상장', list: got }
})
const shownPrizes = computed(() => prizes.value.list.slice(0, AWARD_SHOW))
// AI가 고른 한 줄(목록 확인을 통과했을 때만). 없으면 한 줄을 비운다.
const sceneCaption = (s) => petPlacement(s.scene, s.d.date, props.placements[s.d.date]).caption
const sceneMemo = computed(() => {
  const d = props.scenes[0]?.d
  if (!d) return ''
  return d.trip ? `${tripLabel(d)}까지 간 날. 냄새가 달라서 신났다!` : `${d.walkKm}km나 걸은 날. 발이 참 바빴다!`
})

// ---- 달력: 이 펼친 쪽의 두 달(오른쪽이 없으면 달 고르기 목록) ------------------------------------
const calLeft = computed(() => props.calendars[props.calendarPage * 2] ?? null)
const calRight = computed(() => props.calendars[props.calendarPage * 2 + 1] ?? null)
const total = (c, pick) => c.cells.reduce((n, x) => n + (x.entry ? pick(x.entry) : 0), 0)
/** 달 고르기 한 줄: 걸은 거리(지도에 남은 달)나 걸음 */
function monthAmount(c) {
  const meters = total(c, (d) => d.walkMeters)
  if (meters > 0) return `${Math.round(meters / 100) / 10}km`
  const steps = total(c, (d) => (d.spike ? 0 : (d.steps ?? 0)))
  return steps > 0 ? `${num(steps)}걸음` : ''
}
</script>

<template>
  <!-- 요약 -->
  <template v-if="tier === 'summary'">
    <section class="leaf leaf--fill">
      <div class="toprow">
        <TierTabs :tier="tier" @update:tier="(t) => emit('update:tier', t)" />
        <ul v-if="moods.length" class="moodline" :aria-label="`올해 ${hero.name} 표정`">
          <li v-for="m in moods" :key="m.id" :title="`${m.label} ${m.n}일`">
            <span class="moodline__chip" :class="`mood--${m.id}`" :aria-label="`${m.label} ${m.n}일`">{{ m.label }}</span>
            <b>{{ m.n }}</b>
          </li>
        </ul>
      </div>
      <p class="leaf__kicker">한 해 돌아보기</p>
      <h2 class="leaf__title hand big">{{ title }}</h2>
      <p class="muted period">{{ ymd(r.from) }} ~ {{ ymd(r.to) }}</p>
      <div v-if="fileMode" class="bigs">
        <div class="bigs__i">
          <span class="bigs__k">일기 쓴 날</span>
          <span class="bigs__v">{{ r.days }}<small>일</small></span>
        </div>
        <div class="bigs__i">
          <span class="bigs__k">함께 걸은 거리</span>
          <span class="bigs__v">{{ r.totalKm }}<small>km</small></span>
          <span class="tiny">구글 지도 {{ r.googleDays }}일</span>
        </div>
        <div class="bigs__i">
          <span class="bigs__k">앱 걸음</span>
          <span v-if="r.stepDays" class="bigs__v">{{ num(r.totalSteps) }}<small>걸음</small></span>
          <span v-else class="bigs__v bigs__v--none">{{ appStepEmpty }}</span>
          <span v-if="r.stepDays" class="tiny">{{ r.stepDays }}일 치</span>
        </div>
        <button v-if="r.bestDay?.walkMeters > 0" type="button" class="bigs__i bigs__i--btn" @click="emit('jump', r.bestDay.date)">
          <span class="bigs__k">제일 긴 길을 걸은 날</span>
          <span class="bigs__v">{{ md(r.bestDay.date) }}</span>
          <span class="tiny">{{ r.bestDay.walkKm }}km · 그날 장 보기 ›</span>
        </button>
      </div>
      <div v-else class="bigs">
        <div class="bigs__i">
          <span class="bigs__k">모두 걸은 걸음</span>
          <span class="bigs__v">{{ num(r.totalSteps) }}<small>걸음</small></span>
        </div>
        <div class="bigs__i">
          <span class="bigs__k">함께 걸은 날</span>
          <span class="bigs__v">{{ r.appDays }}<small>일</small></span>
        </div>
        <div class="bigs__i">
          <span class="bigs__k">이어서 걷는 중</span>
          <span v-if="r.runs.now" class="bigs__v">{{ r.runs.now }}<small>일째</small></span>
          <span v-else class="bigs__v bigs__v--none">잠깐 쉬는 중</span>
          <span class="tiny">가장 길게 {{ r.runs.best }}일</span>
        </div>
        <button v-if="r.bestSteps" type="button" class="bigs__i bigs__i--btn" @click="emit('jump', r.bestSteps.date)">
          <span class="bigs__k">제일 많이 걸은 날</span>
          <span class="bigs__v">{{ md(r.bestSteps.date) }}</span>
          <span class="tiny">{{ num(r.bestSteps.steps) }}걸음 · 그날 장 보기 ›</span>
        </button>
      </div>
      <p v-if="r.spikes" class="tiny spike">하루 8만 걸음을 넘은 {{ r.spikes }}일은 합계와 평균에서 뺐어요.</p>

      <h3 class="leaf__sub">
        내 펫들 <small v-if="petList.length" class="pets__n">{{ ownedCount }} / {{ petList.length }}</small>
        <small v-if="ownedCount > 1" class="pets__hint">누르면 일기 주인공이 바뀌어요</small>
      </h3>
      <p v-if="petsState === 'loading'" class="tiny">앱에서 펫 정보를 불러오는 중이에요…</p>
      <p v-else-if="petsState === 'off'" class="tiny">내 계정으로 로그인하면 앱의 내 펫들이 나와요.</p>
      <p v-else-if="petsState === 'error'" class="tiny">앱 펫 정보를 불러오지 못했어요. 일기는 모찌가 안내할게요.</p>
      <p v-else-if="!petList.length" class="tiny">아직 앱에서 데려온 펫이 없어요. 일기는 모찌가 안내할게요.</p>
      <ul v-else class="pets">
        <li v-for="p in petList" :key="p.id" class="pets__i">
          <component
            :is="p.owned ? 'button' : 'div'"
            :type="p.owned ? 'button' : undefined"
            class="pet"
            :class="{ 'pet--none': !p.owned, 'pet--btn': p.owned, 'pet--on': p.owned && p.id === hero.id }"
            :aria-pressed="p.owned ? String(p.id === hero.id) : undefined"
            :aria-label="p.owned ? `일기 주인공: ${p.name}` : '아직 없는 펫'"
            @click="p.owned && emit('update:chosenPet', p.id)"
          >
            <span class="pet__pic">
              <img :src="p.portrait" width="64" height="64" alt="" />
            </span>
            <b class="pet__name">{{ p.owned ? p.name : '???' }}</b>
            <small v-if="p.owned" class="pet__days">{{ r.petDays[p.id] ? `${r.petDays[p.id]}일 같이` : '-' }}</small>
            <span v-if="p.owned && p.id === hero.id" class="pet__check" aria-hidden="true">✓</span>
          </component>
        </li>
      </ul>
      <div class="grow">
        <h3 class="leaf__sub">{{ graph.name }} <small v-if="graph.note" class="pets__n">{{ graph.note }}</small></h3>
        <MonthLine v-if="graph.points.length > 1" :points="graph.points" :name="`${graph.name} 선 그래프`" />
        <p v-else class="muted">{{ graph.one }}<template v-if="graph.points.length"> {{ graph.points[0].label }}에 {{ graph.points[0].text }}!</template></p>
        <p v-if="fileMode && !useSteps" class="tiny">앱 걸음이 맞춰지면 걸음 수로 바뀌어요.</p>
      </div>
      <MixBar v-if="fileMode && r.appDays" class="mixrow" :days="days" :review="r" />
    </section>

    <section class="leaf leaf--plain leaf--fill">
      <p class="leaf__kicker">{{ hero.name }}의 한 해 정리</p>
      <DialogueBox :lines="lines" expression="happy" :name="hero.name" :portrait="hero.portrait" :compact="fileMode" />
      <p class="tiny hint">대화창을 누르면 다음 말이 나와요. 더 자세히 보려면 왼쪽 위 <b>상장</b>·<b>일상</b>·<b>달력</b>을 눌러 보세요.</p>

      <div class="board desk">
        <PixIcon class="stick stick--a" name="paw" :size="20" />
        <PixIcon class="stick stick--b" name="heart" :size="18" />
        <template v-if="fileMode">
          <h3 class="lab" :style="{ '--tp': 'var(--tape-2)' }">올해의 장면 <small>누르면 그날로 가요</small></h3>
          <div class="shots scenes">
            <div v-for="(s, i) in scenes" :key="s.d.date" :class="i ? 'shots__one' : 'shots__big'">
              <PolaCard
                class="scene"
                :size="i ? '' : 'big'"
                :index="i"
                :title="s.title"
                :caption="`${md(s.d.date)} · ${s.scene.label} · ${s.d.walkKm}km`"
                @click="emit('jump', s.d.date)"
              >
                <SceneArt :scene="s.scene" :seed="s.d.date" :portrait="s.d.pet.portrait" :track="s.d.track" :placement="placements[s.d.date] ?? null" />
                <template v-if="sceneCaption(s)" #after><span class="scene__c hand">“{{ sceneCaption(s) }}”</span></template>
              </PolaCard>
              <p v-if="!i" class="memo hand">{{ sceneMemo }}</p>
            </div>
          </div>
        </template>

        <h3 v-if="shownPrizes.length || !fileMode" class="lab" :style="{ '--tp': 'var(--tape-0)' }">
          {{ shownPrizes.length ? prizes.title : '올해 받은 상장' }} <small v-if="shownPrizes.length">{{ prizes.list.length }}장</small>
        </h3>
        <div v-if="shownPrizes.length && fileMode" class="shots shots--row">
          <PolaCard v-for="(a, i) in shownPrizes" :key="a.id" class="prize" size="small" :index="i + 3" :title="a.name" :caption="a.short" @click="emit('award', a.id)">
            <AwardArt :id="a.id" :icon="a.art" :portrait="a.pet?.portrait" />
          </PolaCard>
        </div>
        <div v-else-if="shownPrizes.length" class="shots" :class="{ 'shots--one': shownPrizes.length === 1 }">
          <div v-for="(a, i) in shownPrizes" :key="a.id" :class="i ? 'shots__one' : 'shots__big'">
            <PolaCard class="prize" :size="i ? '' : 'big'" :index="i" :title="a.name" :caption="a.short" :date="i ? null : a.at" @click="emit('award', a.id)">
              <AwardArt :id="a.id" :icon="a.art" :portrait="a.pet?.portrait" />
            </PolaCard>
            <p v-if="!i" class="memo hand">{{ awardNotes[a.id] || awardSay(a.id) }}</p>
          </div>
        </div>
        <p v-else-if="!fileMode" class="muted noprize">아직 붙인 상장이 없어요. 조금만 더 걸으면 첫 장을 붙일 수 있어요!</p>
      </div>

      <template v-if="fileMode">
        <!-- 아래: 가장 멀리 간 곳 도장(여행이 있으면), 없으면 펫의 한 해 편지 -->
        <button v-if="r.farthest" type="button" class="farcard" @click="emit('jump', r.farthest.date)">
          <span class="farcard__stamp hand" aria-hidden="true">{{ r.farthest.flying ? '✈' : '★' }}</span>
          <span class="farcard__body">
            <span class="farcard__k">가장 멀리 간 곳</span>
            <b class="farcard__v hand">{{ tripLabel(r.farthest) }}</b>
            <span class="tiny">{{ md(r.farthest.date) }} · 집에서 약 {{ num(r.farthest.awayKm) }}km · {{ r.farthest.walkKm }}km 걸음</span>
          </span>
        </button>
        <div v-else class="farcard farcard--letter">
          <HeroFace class="farcard__pet" />
          <p class="farcard__letter hand">
            {{ r.days }}일 동안 같이 걸어 줘서 고마워.
            <template v-if="r.bestDay?.walkMeters > 0">{{ md(r.bestDay.date) }}에 {{ r.bestDay.walkKm }}km 걸은 날이 제일 기억나!</template>
            <span class="farcard__sign">— {{ ga(hero.name) }}</span>
          </p>
        </div>
      </template>
      <div v-else-if="awards?.wait.length" class="nextup">
        <NextAward v-for="a in awards.wait.slice(0, shownPrizes.length ? 1 : 3)" :key="a.id" :award="a" />
      </div>
      <p v-else class="farcard farcard--letter farcard__letter hand">받을 수 있는 상장을 모두 모았어요. {{ rang(hero.name) }} 계속 걸어요!</p>
    </section>
  </template>

  <!-- 달력: 한 쪽에 한 달 -->
  <template v-else>
    <section class="leaf leaf--fill">
      <TierTabs class="tabs" :tier="tier" @update:tier="(t) => emit('update:tier', t)" />
      <MonthCalendar v-if="calLeft" :cal="calLeft" :special="special" :file-mode="fileMode" @jump="(d) => emit('jump', d, 'calendar')" />
      <p v-else class="muted">달력에 그릴 기록이 없어요.</p>
    </section>
    <section class="leaf leaf--plain leaf--fill">
      <MonthCalendar v-if="calRight" class="second" :cal="calRight" :special="special" :file-mode="fileMode" @jump="(d) => emit('jump', d, 'calendar')" />
      <div v-else class="grow">
        <p class="leaf__kicker">달 고르기</p>
        <ul class="mlist">
          <li v-for="(c, i) in calendars" :key="c.month">
            <button
              type="button"
              class="mlist__b"
              :class="{ 'mlist__b--on': Math.floor(i / 2) === calendarPage }"
              :disabled="!c.count"
              @click="emit('update:calendarPage', Math.floor(i / 2))"
            >
              <b>{{ c.label }}</b>
              <span>{{ c.count ? [`${c.count}일`, monthAmount(c)].filter(Boolean).join(' · ') : '기록 없음' }}</span>
            </button>
          </li>
        </ul>
        <p class="tiny legend">진할수록 많이 걸은 날{{ fileMode ? ' · 밑줄은 멀리 간 날' : '' }} · 칸을 누르면 그날 쪽으로 가요</p>
      </div>
    </section>
  </template>
</template>

<style scoped>
.toprow {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  margin-bottom: 16px;
}
.moodline {
  display: flex;
  flex-wrap: wrap; /* 좁은 화면에서 기분이 많으면 다음 줄로 */
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.moodline li {
  display: flex;
  flex: none;
  white-space: nowrap;
  align-items: flex-end;
  gap: 2px;
  font-size: 11px;
  color: var(--pen-2);
}
.moodline b {
  font-variant-numeric: tabular-nums;
}
.moodline__chip {
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--mood-bg, var(--paper-2));
  font-size: 11px;
  font-weight: 700;
  color: var(--pen);
}
.pets__n {
  margin-left: 4px;
  font-size: 12px;
  font-weight: 700;
  color: var(--pen-3);
}
.pets__hint {
  margin-left: 8px;
  font-size: 11px;
  font-weight: 600;
  color: var(--pen-3);
}
.pets {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.pets__i {
  display: flex;
}
.pet {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  width: 100%;
  padding: 6px 2px 8px;
  border: 0;
  border-radius: 14px;
  background: var(--paper-2);
  font: inherit;
  color: var(--pen);
}
.pet--btn {
  cursor: pointer;
  transition: transform 0.12s ease;
}
.pet--btn:hover {
  transform: translateY(-2px);
  background: var(--chip-hover);
}
@media (prefers-reduced-motion: reduce) {
  .pet--btn,
  .pet--btn:hover {
    transition: none;
    transform: none;
  }
}
.pet--btn:focus-visible {
  outline: 2px solid var(--coffee-700);
  outline-offset: 2px;
}
.pet--on {
  background: var(--hit);
}
.pet__pic {
  display: grid;
  place-items: center;
  width: 64px;
  height: 64px;
}
.pet__pic img {
  image-rendering: pixelated;
}
.pet--none .pet__pic {
  filter: brightness(0);
  opacity: 0.22;
}
.pet__name {
  font-size: 13px;
}
.pet--none .pet__name {
  color: var(--pen-3);
}
.pet__days {
  font-size: 11px;
  color: var(--pen-2);
}
.pet__check {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--coffee-700);
  color: var(--paper);
  font-size: 11px;
  font-weight: 900;
  line-height: 18px;
  text-align: center;
}
.big {
  font-size: 30px !important;
}
.period {
  margin: 4px 0 16px;
  font-size: 13px;
}
.bigs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.bigs__i {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 14px 16px;
  border: 0;
  border-radius: 16px;
  background: var(--paper-2);
  color: inherit;
  font: inherit;
  text-align: left;
}
.bigs__i--btn {
  cursor: pointer;
}
.bigs__i--btn:hover {
  background: var(--chip);
}
.bigs__k {
  font-size: 12px;
  color: var(--pen-2);
}
.bigs__v {
  font-size: 26px;
  font-weight: 900;
  font-variant-numeric: tabular-nums;
}
.bigs__v small {
  margin-left: 2px;
  font-size: 13px;
  font-weight: 700;
  color: var(--pen-2);
}
.bigs__v--none {
  font-size: 16px;
  color: var(--pen-3);
}
.hint {
  margin-top: 12px;
}
.legend {
  margin: 10px 0 0;
}

/* 달력: 달 고르기 */
.mlist {
  display: grid;
  gap: 6px;
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
}
.mlist__b {
  display: flex;
  justify-content: space-between;
  width: 100%;
  padding: 10px 14px;
  border: 0;
  border-radius: 12px;
  background: var(--paper-2);
  font: inherit;
  color: var(--pen);
  cursor: pointer;
}
.mlist__b span {
  color: var(--pen-2);
  font-size: 13px;
}
.mlist__b--on {
  outline: 2px solid var(--coffee-700);
}
.mlist__b:disabled {
  cursor: default;
  opacity: 0.55;
}
@media (max-width: 820px) {
  .big {
    font-size: 24px !important;
  }
}
@media (max-width: 520px) {
  .bigs {
    grid-template-columns: 1fr;
  }
}
/* 요약 오른쪽 아래: 가장 멀리 간 곳 도장 · 모찌 편지 */
.farcard {
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  margin-top: 14px;
  padding: 12px 16px;
  border: 0;
  border-radius: 14px;
  background: var(--paper-2);
  font: inherit;
  color: var(--pen);
  text-align: left;
  cursor: pointer;
}
.farcard--letter {
  cursor: default;
}
.farcard__stamp {
  display: grid;
  place-items: center;
  flex: none;
  width: 52px;
  height: 52px;
  background: var(--hit);
  border-radius: 50%;
  color: var(--stamp);
  font-size: 24px;
}
.farcard__body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.farcard__k {
  font-size: 12px;
  font-weight: 800;
  color: var(--pen-2);
}
.farcard__v {
  font-size: 18px;
  color: var(--ink);
}
.farcard__pet {
  margin: -8px 0;
}
.farcard__letter {
  margin: 0;
  font-size: 15px;
  line-height: 1.6;
}
.farcard__sign {
  display: block;
  text-align: right;
  color: var(--pen-2);
}
.tabs {
  margin-bottom: 16px;
}
/* 넓은 화면에서 오른쪽 달을 왼쪽 달과 같은 높이에서 시작한다(왼쪽 위에는 단계 단추가 있다) */
@media (min-width: 821px) {
  .second {
    padding-top: 54px;
  }
}
.spike {
  margin: 8px 2px 0;
}
.mixrow {
  margin-top: 16px;
}
.desk {
  margin-top: 14px;
}
.shots__one {
  min-width: 0;
}
.shots--one {
  grid-template-columns: minmax(0, 420px);
  justify-content: center;
}
.scene__c {
  font-size: 13px;
  color: var(--coffee-700);
}
.stick--a {
  top: 14px;
  right: 14px;
  transform: rotate(14deg);
}
.stick--b {
  top: 22px;
  right: 42px;
  transform: rotate(-10deg);
}
@media (max-width: 520px) {
  .stick {
    display: none; /* 좁으면 이름표를 가린다 */
  }
}
.noprize {
  margin: 0;
  word-break: keep-all;
}
.nextup {
  margin-top: auto;
  padding-top: 14px;
}
</style>
