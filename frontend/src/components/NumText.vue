<script setup>
// 문장 속 걸음 수·퍼센트를 굵게 그린다(v-html 없이 조각으로).
import { computed } from 'vue'
import { splitNumbers } from '../lib/numbers.js'

const props = defineProps({ text: { type: String, default: '' } })
const parts = computed(() => splitNumbers(props.text))
</script>

<template>
  <template v-for="(p, i) in parts" :key="i"><strong v-if="p.strong" class="num">{{ p.text }}</strong><template v-else>{{ p.text }}</template></template>
</template>
