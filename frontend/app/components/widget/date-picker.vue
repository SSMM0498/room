<script setup lang="ts">
import type { CalendarDate } from '@internationalized/date';
import { parseDate } from '@internationalized/date';

const date = defineModel<CalendarDate | null>('date', { default: null });

const text = computed({
  get: () => date.value?.toString() ?? '',
  set: (value) => { date.value = value ? parseDate(value) : null; },
});
</script>

<template>
  <DsInput v-model="text" type="date" />
</template>
