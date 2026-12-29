<template>
  <div class="flex-1 min-h-0 overflow-y-auto px-2 pb-2 text-xs" data-testid="variables">
    <div v-if="groups.length === 0" class="h-full flex items-center justify-center text-center text-muted px-6">
      {{ !stepping
        ? (fr ? 'Cliquez sur « Pas à pas » pour voir ce que contiennent les variables, ligne après ligne.' : 'Click “Step by step” to see what the variables hold, line after line.')
        : (fr ? 'Pas encore de variable ici.' : 'No variable here yet.') }}
    </div>
    <section v-for="group in groups" :key="group.id">
      <h3 class="sticky top-0 py-1 px-1.5 bg-default font-semibold text-muted">{{ group.title }}</h3>
      <dl class="grid grid-cols-[minmax(7rem,auto)_minmax(0,1fr)] items-start gap-x-3 gap-y-0.5">
        <template v-for="one in group.vars" :key="one.id">
          <dt class="py-1 px-1.5 min-w-0 truncate" :title="`${one.t} ${one.n}`">
            <span class="font-mono font-semibold">{{ one.n }}</span>
            <span class="ml-1.5 text-[11px] text-muted">{{ one.t }}</span>
          </dt>
          <dd class="min-w-0 flex flex-wrap gap-1 font-mono" :data-variable="one.n">
            <span
              v-for="(cell, index) in cellsOf(one)" :key="index" class="max-w-full rounded-lg px-2 py-1 break-all transition-colors"
              :class="one.c?.includes(index) ? 'bg-primary text-white font-bold' : Array.isArray(one.v) ? 'bg-elevated' : ''" :data-changed="one.c?.includes(index) || undefined"
            >
              <span v-if="Array.isArray(one.v)" class="mr-1 text-[10px] opacity-60">{{ one.f?.[index] ?? index }}</span>{{ cell }}
            </span>
          </dd>
        </template>
      </dl>
    </section>
  </div>
</template>

<script setup lang="ts">
import type { SimTrace, TraceVar } from '~/types/arduino';

/** What the variables of a program run line by line hold. What the last line changed stands out. */
const props = defineProps<{
  trace?: SimTrace;
  vars?: Record<string, TraceVar>;
  locale: 'fr' | 'en';
}>();

const fr = computed(() => props.locale === 'fr');
const stepping = computed(() => props.trace !== undefined);
const cellsOf = (one: TraceVar) => (Array.isArray(one.v) ? one.v : [one.v]);

const groups = computed(() => {
  const all = Object.entries(props.vars ?? {}).map(([id, one]) => ({ id, ...one })).sort((a, b) => a.o - b.o);
  const fn = props.trace?.fn ?? '';
  return [
    { id: 'local', title: fn.startsWith('__vector_') || !fn ? (fr.value ? 'Ici' : 'Here') : (fr.value ? `Dans ${fn}()` : `In ${fn}()`), vars: all.filter(one => one.s) },
    { id: 'global', title: fr.value ? 'Partout dans le programme' : 'Everywhere in the program', vars: all.filter(one => !one.s) },
  ].filter(group => group.vars.length > 0);
});
</script>
