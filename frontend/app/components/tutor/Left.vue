<template>
  <span class="flex items-center gap-1.5 text-xs text-muted whitespace-nowrap">
    <DsTag v-if="status?.demo" color="warning" :title="$t('tutor.demo_hint')" data-testid="tutor-demo">{{ $t('tutor.demo') }}</DsTag>
    <span v-if="status && status.remaining !== null">{{ $t('tutor.left', { count: status.remaining, total: TUTOR_DAILY_QUESTIONS }) }}</span>
  </span>
</template>

<script setup lang="ts">
import { TUTOR_DAILY_QUESTIONS } from '#shared/types/tutor';

/** The questions left today, and whether the tutor is the one of the demonstrations. */
const { status } = useTutor();
</script>
