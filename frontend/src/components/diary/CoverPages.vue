<script setup>
// 일기장 첫 장(펼친 두 쪽). 왼쪽: 제목과 모찌(닉네임을 받았으면 일기의 주인). 오른쪽: 입구 두 개.
// 1) 파일 없이 바로 보기: 앱 기록만으로 일기를 만든다. 위치를 쓰지 않아서 동의 체크가 없다.
// 2) 파일 고르기: 구글 지도 타임라인 파일을 이 브라우저 안에서만 읽는다(동의 → 파일 고르기). 읽거나 받는 동안은 풀밭 달리기.
// 앱 기록만 쓰는 AI(aiTalk)는 늘 켜져 있어서, 일기를 열기 전에 무엇을 보내는지 여기에 적는다.
// 선택 동의(aiPlaces, 기본 꺼짐. 서버에 AI 도우미가 준비됐을 때만 묻는다): 켜면 도시 수준의 장소 · 여행 · 걸은 거리도 AI 도우미에 보낸다(장소 이름, 펫 자리, 장소 이야기).
import { ya } from '../../lib/diary.js'
import { MOCHI_PORTRAIT } from '../../lib/mochi.js'
import { STATIC_DEMO } from '../../lib/site.js'
import GrassLoader from './GrassLoader.vue'

defineProps({
  agreed: { type: Boolean, default: false },
  aiPlaces: { type: Boolean, default: false },
  aiReady: { type: Boolean, default: false },
  aiTalk: { type: Boolean, default: false }, // 묻기의 AI가 켜져 있는지
  reading: { type: String, default: '' }, // '' | app(앱 기록을 받는 중) | file(파일을 읽는 중)
  error: { type: String, default: '' }, // 파일 쪽 오류
  quick: { type: String, default: 'ready' }, // 바로 보기: ready | empty(앱 기록 없음) | error(못 불러옴)
  sample: { type: Boolean, default: false }, // 예시로 둘러보는 중인지(바로 보기가 예시 기록으로 열린다)
  nick: { type: String, default: null }, // 앱 닉네임(받기 전이거나 없으면 null)
})
const emit = defineEmits(['update:agreed', 'update:aiPlaces', 'file', 'quick'])
</script>

<template>
  <section class="leaf leaf--plain cover">
    <p class="leaf__kicker">WALK DIARY</p>
    <h2 class="cover__title hand">산책 일기</h2>
    <template v-if="nick">
      <p class="own"><span class="tape own__tape" aria-hidden="true" /><small>이 일기의 주인</small><b class="hand">{{ nick }}</b></p>
      <p class="own__hi hand">{{ ya(nick) }}, 기다렸어!</p>
    </template>
    <p v-else class="cover__sub">모찌와 함께 걸은 날을 한 장씩 넘겨 봐요</p>
    <div class="cover__pet">
      <img class="cover__mochi" :src="MOCHI_PORTRAIT" width="256" height="256" alt="모찌가 반겨요" />
      <span class="cover__shadow" aria-hidden="true" />
    </div>
    <ul class="cover__list">
      <li>특별한 날마다 그날의 펫이 다시 걸어요</li>
      <li>차곡차곡 모은 상장을 볼 수 있어요</li>
      <li>펫에게 일기에 대해 물어볼 수 있어요</li>
    </ul>
  </section>

  <section class="leaf leaf--plain">
    <GrassLoader v-if="reading === 'app'" label="모찌가 일기장을 펼치는 중이에요" hint="댕댕워커즈에 쌓인 걸음을 불러오고 있어요." />
    <GrassLoader v-else-if="reading" label="모찌가 일기장을 펼치는 중이에요" hint="파일이 크면 조금 걸려요. 이 브라우저 안에서만 읽어요." />
    <template v-else>
      <p class="leaf__kicker">시작하기</p>
      <h2 class="leaf__title hand">어떻게 볼까요?</h2>

      <div class="way way--main">
        <h3 class="way__t hand">파일 없이 바로 보기</h3>
        <p class="way__k"><span class="src src--app" aria-hidden="true" />댕댕워커즈 기록</p>
        <p class="way__d">앱에 쌓인 걸음, 걸은 시간, 같이 걸은 펫으로 일기를 만들어요.</p>
        <p v-if="quick === 'empty'" class="way__note" role="status">아직 앱 기록이 없어요</p>
        <p v-else-if="quick === 'error'" class="way__note way__note--err" role="alert">앱 기록을 불러오지 못했어요</p>
        <p v-else-if="sample" class="way__note" role="status">{{ STATIC_DEMO ? '체험판이라 예시 기록으로 열려요' : '지금은 예시 기록으로 열려요. 로그인하면 내 기록으로 볼 수 있어요' }}</p>
        <button type="button" class="cbtn way__go" @click="emit('quick')">{{ quick === 'error' ? '다시 불러오기' : '바로 보기' }}</button>
      </div>

      <div class="way">
        <h3 class="way__t hand">파일 고르기</h3>
        <p class="way__k"><span class="src src--both" aria-hidden="true" />댕댕워커즈 기록 + 구글 지도</p>
        <p class="way__d">걸은 길과 다녀온 곳이 더해져요. 파일에 없는 날은 앱 기록으로 채워요.</p>
        <ol class="how">
          <li>휴대폰 <b>구글 지도</b> → 프로필 → <b>내 타임라인</b></li>
          <li>⋯ → <b>타임라인 데이터 내보내기</b>로 JSON 파일 저장</li>
          <li>그 파일을 여기에서 고르기</li>
        </ol>
        <ul class="notes">
          <li>파일은 서버로 보내지 않고, 어디에도 저장하지 않아요. 새로고침하면 사라져요.</li>
          <li>지도 이미지도 받지 않아서 내 위치가 밖으로 나가지 않아요.</li>
          <li>앱 걸음은 내 계정의 날짜별 걸음 수만 불러와 이 화면에서 맞춰 봐요.</li>
        </ul>
        <label class="agree">
          <input :checked="agreed" type="checkbox" @change="emit('update:agreed', $event.target.checked)" />
          <span>위 내용을 확인했고, 내 위치 기록을 이 화면에서 보는 데 동의해요.</span>
        </label>
        <label v-if="aiReady" class="agree agree--opt">
          <input :checked="aiPlaces" type="checkbox" @change="emit('update:aiPlaces', $event.target.checked)" />
          <span>
            <b>(선택)</b> 도시 수준의 대략적 위치가 AI로 전송돼요.
            <small>켜면 표에 없는 곳의 이름 붙이기, 장면 속 펫 자리, 장소와 여행 이야기를 AI가 도와요. 약 10km 칸으로 뭉뚱그린 위치·도시 이름, 계절·낮밤, 걸은 거리와 들른 곳 수만 더 보내고, 정확한 좌표·날짜·가게 이름·계정 정보는 보내지 않아요. 보낸 내용은 저장하지 않아요. 꺼 두어도 일기는 그대로 볼 수 있어요.</small>
          </span>
        </label>
        <div class="pick">
          <label class="cbtn" :class="{ 'cbtn--off': !agreed }">
            파일 고르기
            <input class="pick__input" type="file" accept=".json,application/json" @change="emit('file', $event)" />
          </label>
        </div>
        <p v-if="error" class="err" role="alert">{{ error }}</p>
      </div>
      <p v-if="aiTalk" class="tiny ai">질문과 걸음 기록 요약을 AI로 보내요. 닉네임과 정확한 날짜는 보내지 않아요.</p>
    </template>
  </section>
</template>

<style scoped>
.cover {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}
.cover__title {
  margin: 6px 0 0;
  font-size: 48px;
  font-weight: 700;
  color: var(--coffee-800);
}
.cover__sub {
  margin: 4px 0 0;
  color: var(--pen-2);
}
/* 이 일기의 주인: 테이프로 붙인 이름표 */
.own {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  max-width: 100%;
  margin: 22px 0 0;
  padding: 14px 26px 10px;
  background: #fffdf5;
  box-shadow: 0 3px 8px rgba(58, 46, 38, 0.16);
  transform: rotate(-1.5deg);
}
.own__tape {
  position: absolute;
  top: -10px;
  left: 50%;
  width: 74px;
  height: 20px;
  margin-left: -37px;
}
.own small {
  font-size: 13px;
  color: var(--pen-2);
}
.own b {
  max-width: 100%;
  font-size: 24px;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.own__hi {
  margin: 14px 0 -8px;
  font-size: 18px;
  font-weight: 700;
}
.cover__pet {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin: 26px 0 18px;
}
/* 4배 그림. 위아래 빈 12칸(48px)은 당겨서 발끝이 그림자에 닿게 한다 */
.cover__mochi {
  position: relative; /* 그림자보다 위에 */
  display: block;
  margin: -48px 0;
  image-rendering: pixelated;
}
.cover__shadow {
  width: 150px;
  height: 14px;
  margin-top: -7px;
  border-radius: 50%;
  background: rgba(32, 32, 32, 0.12);
}
.cover__list {
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 14px;
  line-height: 1.9;
  color: var(--pen-2);
}
/* 입구 하나 */
.way {
  margin-top: 14px;
  padding: 16px 18px 18px;
  border-radius: 20px;
  background: var(--inset);
}
.way--main {
  background: var(--hit);
}
.way__t {
  margin: 0;
  font-size: 19px;
  font-weight: 700;
}
.way__k {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 4px 0 0;
  font-size: 13px;
  font-weight: 700;
  color: var(--pen-2);
}
.way__d {
  margin: 6px 0 0;
  font-size: 14px;
  line-height: 1.6;
  word-break: keep-all;
}
.way__note {
  margin: 10px 0 0;
  font-size: 14px;
  font-weight: 700;
}
.way__note--err {
  color: var(--down);
}
.way__go {
  margin-top: 12px;
}
.how {
  margin: 12px 0 14px;
  padding-left: 20px;
  line-height: 1.9;
}
.notes {
  margin: 0 0 14px;
  padding: 12px 14px 12px 30px;
  border-radius: 14px;
  background: var(--card);
  font-size: 13px;
  line-height: 1.7;
  color: var(--pen-2);
}
.agree {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  margin-bottom: 14px;
  font-size: 14px;
  line-height: 1.5;
}
.agree--opt {
  padding: 10px 12px;
  border-radius: 14px;
  background: var(--card);
}
.agree--opt small {
  display: block;
  margin-top: 2px;
  font-size: 12px;
  color: var(--pen-2);
}
.agree input {
  margin-top: 3px;
  accent-color: var(--coffee-700);
}
.pick {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 8px;
}
.pick__input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}
.cbtn--off {
  opacity: 0.55;
}
.err {
  margin: 12px 0 0;
  color: var(--down);
  font-weight: 700;
}
</style>
