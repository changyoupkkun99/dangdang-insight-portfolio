<script setup>
// 카드 하나(제목 + 오른쪽 작은 동작 + 내용). 옅은 바탕 위 흰 둥근 카드, 테두리 없음.
defineProps({
  title: { type: String, default: '' },
  subtitle: { type: String, default: '' },
  tag: { type: String, default: 'section' },
})
</script>

<template>
  <component :is="tag" class="panel">
    <header v-if="title || $slots.actions" class="panel__head">
      <div class="panel__titles">
        <h2 v-if="title" class="panel__title">{{ title }}</h2>
        <p v-if="subtitle" class="panel__subtitle">{{ subtitle }}</p>
      </div>
      <div v-if="$slots.actions" class="panel__side">
        <slot name="actions" />
      </div>
    </header>
    <slot />
  </component>
</template>

<style scoped>
.panel {
  background: var(--card);
  border-radius: var(--radius-card);
  padding: 26px 28px;
  min-width: 0;
}
.panel__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
}
.panel__titles {
  flex: 1;
  min-width: 0;
}
.panel__title {
  margin: 0;
  font-size: 20px;
  font-weight: 800;
}
.panel__subtitle {
  margin: 4px 0 0;
  font-size: 15px;
  color: var(--ink-2);
}
.panel__side {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
@media (max-width: 768px) {
  .panel {
    padding: 20px 18px;
    border-radius: 24px;
  }
  .panel__title {
    font-size: 18px;
  }
  .panel__subtitle {
    font-size: 14px;
  }
}
</style>
