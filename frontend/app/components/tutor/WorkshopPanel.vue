<template>
  <aside class="flex flex-col min-h-0 bg-default" data-testid="tutor-panel" @keydown.stop>
    <header class="shrink-0 flex items-center gap-2 pl-4 pr-1.5 h-11">
      <Icon name="i-ri-sparkling-2-line" class="size-4 shrink-0 text-primary" />
      <h2 class="font-bold text-sm">{{ $t('tutor.name') }}</h2>
      <TutorLeft class="ml-auto" />
      <DsButton v-if="messages.length" size="xs" variant="ghost" color="neutral" icon="i-ri-refresh-line" :aria-label="$t('tutor.restart')" :title="$t('tutor.restart')" @click="restart" />
      <DsButton size="xs" variant="ghost" color="neutral" icon="i-heroicons-x-mark-20-solid" :aria-label="$t('tutor.close')" @click="emit('close')" />
    </header>
    <div ref="list" class="flex-1 min-h-0 overflow-y-auto px-4 py-2">
      <div v-if="!messages.length" class="space-y-3 text-sm">
        <p class="text-muted">{{ $t('tutor.welcome') }}</p>
        <div class="flex flex-wrap gap-1.5">
          <DsButton v-for="starter in starters" :key="starter" size="xs" variant="soft" color="neutral" data-testid="tutor-starter" @click="ask(starter, { bench: bench() })">{{ starter }}</DsButton>
        </div>
      </div>
      <TutorThread
        v-else workshop @show="message => emit('show', message)" @apply="message => emit('apply', message)"
        @more="(message, level) => more(message, level, bench())" @retry="message => retry(message, bench())"
      />
    </div>
    <form class="shrink-0 p-3 space-y-1.5" @submit.prevent="submit">
      <DsInput v-model="text" pill class="w-full" :maxlength="1000" :placeholder="$t(messages.length ? 'tutor.keep_talking' : 'tutor.your_question')" :aria-label="$t('tutor.your_question')" data-testid="tutor-input">
        <template #trailing>
          <DsButton type="submit" size="xs" icon="i-ri-arrow-up-line" :disabled="busy || !text.trim()" :aria-label="$t('tutor.send')" />
        </template>
      </DsInput>
      <p class="px-2 text-[11px] text-muted">{{ $t('tutor.can_be_wrong') }}</p>
    </form>
  </aside>
</template>

<script setup lang="ts">
import type { TutorBench, TutorMessage } from '~/composables/useTutor';

/** The tutor beside the program, in the Arduino workshop. */
const props = defineProps<{
  /** What is on the workbench when a question is asked. */
  bench: () => TutorBench;
  /** The learner is stopped at an exercise. */
  exercise: boolean;
}>();
const emit = defineEmits<{ close: []; show: [message: TutorMessage]; apply: [message: TutorMessage] }>();

const { t } = useI18n();
const { messages, busy, ask, more, retry, restart } = useTutor();
const starters = computed(() => [...(props.exercise ? [t('tutor.help_step')] : []), t('tutor.why')]);

const text = ref('');
function submit() {
  if (busy.value || !text.value.trim()) return;
  ask(text.value, { bench: props.bench() });
  text.value = '';
}

const list = useTemplateRef<HTMLElement>('list');
watch(() => [messages.value.length, messages.value.at(-1)?.text.length, messages.value.at(-1)?.state], () => {
  if (list.value) list.value.scrollTop = list.value.scrollHeight;
}, { flush: 'post', immediate: true });
</script>
