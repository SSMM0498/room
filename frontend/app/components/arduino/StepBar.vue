<template>
  <!-- A small screen only watches: the values take the place of the commands. -->
  <div v-if="bare" class="shrink-0 flex items-center gap-1.5 px-2 h-10 overflow-x-auto border-b border-default bg-elevated/60 text-xs whitespace-nowrap" data-testid="step-values" :data-line="trace.line">
    <span class="text-muted shrink-0">{{ place }}</span>
    <span v-for="one in values" :key="one.id" class="shrink-0 rounded-lg px-2 py-1 font-mono" :class="one.c ? 'bg-primary text-white font-bold' : 'bg-elevated'">
      {{ one.n }} = {{ one.text }}
    </span>
  </div>
  <div v-else class="shrink-0 flex items-center gap-1 px-2 h-10 border-b border-default bg-elevated/60 text-xs whitespace-nowrap" data-testid="step-bar" :data-line="trace.line" :data-held="trace.held" :data-mode="trace.mode">
    <DsButton size="xs" icon="i-ri-skip-forward-fill" :title="fr ? 'Ligne suivante (F10)' : 'Next line (F10)'" :disabled="disabled || (!trace.held && trace.mode !== 'free')" data-testid="step-next" @click="emit('step', trace.mode === 'free' ? 'hold' : 'next')">
      {{ trace.mode === 'free' ? (fr ? 'S’arrêter' : 'Stop here') : (fr ? 'Ligne suivante' : 'Next line') }}
    </DsButton>
    <DsButton
      size="xs" color="neutral" :variant="trace.mode === 'slow' ? 'soft' : 'ghost'" :icon="trace.mode === 'slow' ? 'i-ri-pause-fill' : 'i-ri-walk-line'" :disabled="disabled" data-testid="step-slow"
      :title="trace.mode === 'slow' ? (fr ? 'Arrêter la lecture lente' : 'Stop the slow reading') : (fr ? 'Une ligne par seconde' : 'One line a second')"
      @click="emit('step', trace.mode === 'slow' ? 'hold' : 'slow')"
    >
      {{ fr ? 'Lent' : 'Slow' }}
    </DsButton>
    <DsButton
      size="xs" color="neutral" :variant="trace.mode === 'free' ? 'soft' : 'ghost'" icon="i-ri-play-fill" :disabled="disabled || trace.mode === 'free'" data-testid="step-free"
      :title="fr ? 'Continuer à la vitesse normale' : 'Go on at normal speed'" @click="emit('step', 'free')"
    >
      {{ fr ? 'Continuer' : 'Continue' }}
    </DsButton>
    <span class="ml-auto min-w-0 truncate text-muted" data-testid="step-place">{{ place }}</span>
  </div>
</template>

<script setup lang="ts">
import type { SimTrace, TraceVar } from '~/types/arduino';
import type { StepCommand } from '~/lib/arduino/sim/runner';

/** The commands of a program run line by line, above it. */
const props = defineProps<{
  trace: SimTrace;
  locale: 'fr' | 'en';
  /** A course is watched, or the workshop is someone else's: the commands are only shown. */
  disabled?: boolean;
  /** Without the commands, with the values. */
  bare?: boolean;
  vars?: Record<string, TraceVar>;
}>();
const emit = defineEmits<{ step: [command: StepCommand] }>();

const fr = computed(() => props.locale === 'fr');
/** What has just changed first, then what the function in progress holds. */
const values = computed(() => Object.entries(props.vars ?? {}).map(([id, one]) => ({ id, ...one, text: Array.isArray(one.v) ? `{${one.v.join(', ')}}` : one.v }))
  .sort((a, b) => Number(!!b.c) - Number(!!a.c) || (b.s ?? 0) - (a.s ?? 0) || a.o - b.o));
const place = computed(() => {
  const { line, fn, mode } = props.trace;
  if (mode === 'free') return fr.value ? 'En marche' : 'Running';
  if (!line) return fr.value ? 'Départ…' : 'Starting…';
  // The routine of an interrupt has a name only the compiler knows.
  const where = fn.startsWith('__vector_') ? (fr.value ? 'interruption' : 'interrupt') : `${fn}()`;
  return `${where} · ${fr.value ? 'ligne' : 'line'} ${line}`;
});
</script>
