<template>
  <!-- With attempts of the viewer: one mark for both, and a menu to say which is wanted. -->
  <DsMenu v-if="attempts.length > 0" :items="items">
    <button v-bind="mark" @pointerdown.stop @click.stop>
      <span class="absolute -top-1.5 left-1/2 -translate-x-1/2 size-2 rounded-full bg-amber-500 ring-2 ring-white dark:ring-gray-900" data-testid="course-checkpoint-tried" />
    </button>
  </DsMenu>
  <button v-else v-bind="mark" @pointerdown.stop @click.stop="emit('seek', checkpoint.t)" />
</template>

<script setup lang="ts">
import type { DsMenuItem } from '~/utils/ds';
import type { StoredAttempt } from '~/lib/arduino/course/store';

/** A checkpoint on the line of a course, with the attempts made at it. */
const props = defineProps<{
  checkpoint: { id: string; t: number; title: string; state: 'open' | 'passed' | 'skipped' };
  /** The attempts made at this checkpoint. */
  attempts: Array<Pick<StoredAttempt, 'id' | 'savedAt'>>;
  /** Where it stands on the line. */
  left: string;
  locale: 'fr' | 'en';
}>();
const emit = defineEmits<{ 'seek': [time: number]; 'open-attempt': [id: string] }>();

const fr = computed(() => props.locale === 'fr');
const name = computed(() => {
  const n = props.attempts.length;
  const tried = n === 0 ? '' : fr.value ? ` · ${n} essai${n > 1 ? 's' : ''}` : ` · ${n} attempt${n > 1 ? 's' : ''}`;
  return `${fr.value ? 'Point de contrôle' : 'Checkpoint'} · ${props.checkpoint.title}${tried}`;
});
const mark = computed(() => ({
  'type': 'button' as const,
  'class': ['absolute top-1/2 -translate-1/2 size-3 rotate-45 rounded-[2px] ring-2 ring-white dark:ring-gray-900 hover:scale-125 transition-transform',
    props.checkpoint.state === 'passed' ? 'bg-green-500' : props.checkpoint.state === 'skipped' ? 'bg-gray-400' : 'bg-sky-500'],
  'style': { left: props.left },
  'title': name.value,
  'aria-label': name.value,
  'data-testid': `course-checkpoint-${props.checkpoint.id}`,
}));

const items = computed<DsMenuItem[][]>(() => {
  const latest = [...props.attempts].sort((a, b) => b.savedAt - a.savedAt);
  const when = (at: number) => new Date(at).toLocaleString(fr.value ? 'fr-FR' : 'en-US', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const again = props.checkpoint.state === 'passed'
    ? (fr.value ? 'Revoir l’exercice' : 'See the exercise again')
    : (fr.value ? 'Refaire l’exercice' : 'Do the exercise again');
  const open = fr.value ? 'Ouvrir mon essai' : 'Open my attempt';
  return [
    [
      { type: 'label', label: props.checkpoint.title },
      { label: again, icon: 'i-heroicons-flag', onSelect: () => emit('seek', props.checkpoint.t) },
    ],
    latest.map(attempt => ({
      label: latest.length > 1 ? `${open} · ${when(attempt.savedAt)}` : open,
      icon: 'i-heroicons-beaker',
      onSelect: () => emit('open-attempt', attempt.id),
    })),
  ];
});
</script>
