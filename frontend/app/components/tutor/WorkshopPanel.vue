<template>
  <workshop-island v-model:folded="folded" icon="i-ri-sparkling-2-line" :title="$t('tutor.name')" data-testid="tutor-panel" @keydown.stop>
    <template #actions>
      <TutorLeft />
      <DsButton v-if="messages.length" size="xs" variant="ghost" color="neutral" icon="i-ri-refresh-line" :aria-label="$t('tutor.restart')" :title="$t('tutor.restart')" @click="restart" />
    </template>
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
  </workshop-island>
</template>

<script setup lang="ts">
import type { TutorBench, TutorMessage } from '~/composables/useTutor';

/** The tutor under the program, in the Arduino workshop: a panel that folds like the others. */
const props = defineProps<{
  /** What is on the workbench when a question is asked. */
  bench: () => TutorBench;
  /** The learner is stopped at an exercise. */
  exercise: boolean;
}>();
const emit = defineEmits<{ show: [message: TutorMessage]; apply: [message: TutorMessage] }>();

const folded = defineModel<boolean>('folded', { required: true });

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
watch(() => [messages.value.length, messages.value.at(-1)?.text.length, messages.value.at(-1)?.state, folded.value], () => {
  if (list.value) list.value.scrollTop = list.value.scrollHeight;
}, { flush: 'post', immediate: true });
</script>
