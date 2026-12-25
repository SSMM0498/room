<template>
  <!-- What the instructor just did, when the change alone does not tell: its name and its shortcut. -->
  <div
    v-if="shown"
    class="absolute top-16 left-1/2 -translate-x-1/2 z-40 pointer-events-none flex items-center gap-2 rounded-lg bg-inverted text-inverted px-3 py-2 text-sm font-semibold shadow-pop whitespace-nowrap"
    data-testid="course-intent"
  >
    <span>{{ shown.label }}</span>
    <span v-if="shown.keys.length" class="flex items-center gap-1">
      <kbd v-for="key in shown.keys" :key="key" class="min-w-6 rounded border border-current/40 px-1.5 py-0.5 text-center text-xs font-sans">{{ key }}</kbd>
    </span>
  </div>
</template>

<script setup lang="ts">
import { describeIntent } from '~/lib/arduino/course/intents';

const props = defineProps<{ intent: string | null; locale: 'fr' | 'en' }>();

const mac = /mac|iphone|ipad/i.test(navigator.platform);
const shown = computed(() => (props.intent ? describeIntent(props.intent, props.locale, mac) : null));
</script>
