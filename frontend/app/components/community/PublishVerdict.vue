<template>
  <UAlert
:color="color" variant="subtle" :icon="icon" :title="$t(`community.verdict.${result.verdict}.title`)"
    :description="$t(`community.verdict.${result.verdict}.text`)">
    <template v-if="result.reasons.length" #description>
      <p>{{ $t(`community.verdict.${result.verdict}.text`) }}</p>
      <ul class="list-disc pl-5 mt-2">
        <li v-for="reason in result.reasons" :key="reason">{{ reasonText(reason) }}</li>
      </ul>
    </template>
  </UAlert>
</template>

<script setup lang="ts">
import type { PreSortResponse } from '#shared/types/school';

/** The outcome of the pre-sort, in plain words. */
const props = defineProps<{ result: PreSortResponse }>();
const { t, te } = useI18n();

const color = computed(() => ({ publish: 'success', review: 'warning', refuse: 'error' } as const)[props.result.verdict]);
const icon = computed(() => ({
  publish: 'i-ri-checkbox-circle-line', review: 'i-ri-time-line', refuse: 'i-ri-close-circle-line',
})[props.result.verdict]);

// Reasons are stable codes; a note written by an administrator is shown as it is.
const reasonText = (code: string) => (te(`community.reasons.${code}`) ? t(`community.reasons.${code}`) : code);
</script>
