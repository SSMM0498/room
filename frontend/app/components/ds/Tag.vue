<template>
  <span :class="classes">
    <Icon v-if="icon" :name="icon" class="shrink-0 size-[1.15em]" />
    <slot>{{ label }}</slot>
  </span>
</template>

<script setup lang="ts">
import type { DsClass, DsColor } from '~/utils/ds';

/** A small pill that states something: a level, a status, a price. */
const props = withDefaults(defineProps<{
  label?: string;
  color?: DsColor;
  variant?: 'solid' | 'soft' | 'outline';
  size?: 'sm' | 'md';
  icon?: string;
  class?: DsClass;
}>(), { label: undefined, color: 'primary', variant: 'soft', size: 'sm', icon: undefined, class: undefined });

const classes = computed(() => cn(
  'inline-flex items-center gap-1 w-fit shrink-0 rounded-pill font-semibold whitespace-nowrap',
  props.size === 'md' ? 'px-3.5 py-1.5 text-sm' : 'px-2.5 py-1 text-xs',
  // Outline keeps the text colour around it, so it also reads on a pastel card.
  props.variant === 'outline' ? 'border border-current/25 font-medium' : props.variant === 'solid' ? DS_SOLID[props.color] : DS_SOFT[props.color],
  props.class,
));
</script>
