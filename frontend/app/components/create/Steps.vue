<template>
  <!-- The steps of a creation: a tick when done, dark when open. On a small screen there is no room to line them up: they are picked in a list. -->
  <DsField class="lg:hidden" :label="$t('community.publish.steps')" :hint="`${position} / ${steps.length}`">
    <DsSelect :model-value="current" :items="items" size="lg" class="w-full font-semibold" data-testid="step-select" @update:model-value="id => emit('go', id)" />
  </DsField>
  <nav class="hidden lg:flex gap-2" :aria-label="$t('community.publish.steps')">
    <button
      v-for="(s, i) in steps" :key="s.id" type="button" :disabled="s.disabled" :aria-current="s.id === current ? 'step' : undefined"
      class="flex items-center gap-2.5 grow basis-0 rounded-2xl p-3 pr-4 text-left text-sm font-semibold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-primary/35"
      :class="s.id === current ? 'bg-inverted text-inverted disabled:opacity-100' : 'bg-elevated enabled:hover:bg-accented'" :data-testid="`step-${s.id}`"
      @click="emit('go', s.id)"
    >
      <span class="grid place-items-center size-7 shrink-0 rounded-full text-xs" :class="s.done ? 'bg-success text-white' : 'bg-default text-default'">
        <Icon v-if="s.done" name="i-ri-check-line" class="size-4" /><template v-else>{{ i + 1 }}</template>
      </span>
      {{ $t(`community.publish.step.${s.id}`) }}
    </button>
  </nav>
</template>

<script setup lang="ts" generic="T extends string">
const { steps, current } = defineProps<{ steps: { id: T; done?: boolean; disabled?: boolean }[]; current: T }>();
const emit = defineEmits<{ go: [id: T] }>();
const { t } = useI18n();

const position = computed(() => steps.findIndex(s => s.id === current) + 1);
const items = computed(() => steps.map((s, i) => ({
  value: s.id, label: `${i + 1}. ${t(`community.publish.step.${s.id}`)}`, disabled: s.disabled && s.id !== current,
  icon: s.done ? 'i-ri-checkbox-circle-fill' : 'i-ri-checkbox-blank-circle-line',
})));
</script>
