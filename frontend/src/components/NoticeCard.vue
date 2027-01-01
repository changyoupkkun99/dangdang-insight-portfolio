<script setup>
import logoUrl from '../assets/brand/insight-logo.png'

// 화면 전체를 대신하는 차분한 안내 카드(동기화 멈춤, 기록 없음 등). 붉은 경고를 쓰지 않는다.
defineProps({
  title: { type: String, required: true },
  text: { type: String, default: '' },
  detail: { type: String, default: '' },
})
</script>

<template>
  <section class="notice-card" role="status">
    <img class="notice-card__img" :src="logoUrl" alt="" width="128" height="128" />
    <h2 class="notice-card__title">{{ title }}</h2>
    <p v-if="text" class="notice-card__text">{{ text }}</p>
    <p v-if="detail" class="notice-card__detail">{{ detail }}</p>
    <div v-if="$slots.default" class="notice-card__actions">
      <slot />
    </div>
  </section>
</template>

<style scoped>
.notice-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 48px 32px 52px;
  border-radius: var(--radius-card);
  background: var(--card);
  text-align: center;
}
.notice-card__img {
  display: block;
  width: 128px;
  height: 128px;
}
.notice-card__title {
  margin: 0;
  font-size: 26px;
  font-weight: 800;
}
.notice-card__text {
  margin: 0;
  color: var(--ink-2);
  font-size: 17px;
  max-width: 34em;
  text-wrap: balance;
}
.notice-card__detail {
  margin: 0;
  font-size: 14px;
  color: var(--ink-3);
  font-variant-numeric: tabular-nums;
}
.notice-card__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-top: 14px;
}
@media (max-width: 768px) {
  .notice-card {
    padding: 32px 20px 36px;
    border-radius: 24px;
  }
  .notice-card__title {
    font-size: 22px;
  }
  .notice-card__text {
    font-size: 16px;
  }
}
</style>
