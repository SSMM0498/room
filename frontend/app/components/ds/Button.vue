<template>
  <component
    :is="isLink ? NuxtLink : 'button'"
    v-bind="isLink ? { to, external, download, target } : { type, disabled: disabled || loading }"
    :class="classes"
    :aria-busy="loading || undefined"
  >
    <Icon v-if="loading" name="i-ri-loader-4-line" class="shrink-0 animate-spin" :class="ICON[size]" />
    <Icon v-else-if="icon" :name="icon" class="shrink-0" :class="ICON[size]" />
    <slot>{{ label }}</slot>
    <Icon v-if="trailingIcon" :name="trailingIcon" class="shrink-0" :class="ICON[size]" />
  </component>
</template>

<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router';
import type { DsClass, DsColor, DsSize } from '~/utils/ds';
import { NuxtLink } from '#components';

/** A pill button, or a link that looks like one as soon as `to` is given. */
const props = withDefaults(defineProps<{
  label?: string;
  color?: DsColor;
  variant?: 'solid' | 'soft' | 'outline' | 'ghost' | 'link';
  size?: DsSize;
  icon?: string;
  trailingIcon?: string;
  loading?: boolean;
  disabled?: boolean;
  /** Takes the full width. */
  block?: boolean;
  type?: 'button' | 'submit' | 'reset';
  to?: RouteLocationRaw;
  external?: boolean;
  download?: boolean;
  target?: string;
  class?: DsClass;
}>(), {
  label: undefined, color: 'primary', variant: 'solid', size: 'md', icon: undefined, trailingIcon: undefined,
  type: 'button', to: undefined, download: undefined, target: undefined, class: undefined,
});
const slots = useSlots();

// A disabled link does not exist in HTML: it falls back to a disabled button.
const isLink = computed(() => props.to !== undefined && !props.disabled && !props.loading);
const iconOnly = computed(() => !slots.default && !props.label);

const SIZE: Record<DsSize, string> = {
  xs: 'h-7 px-2.5 gap-1 text-xs',
  sm: 'h-8 px-3.5 gap-1.5 text-sm',
  md: 'h-10 px-5 gap-2 text-sm',
  lg: 'h-11 px-6 gap-2 text-base',
  xl: 'h-12 px-7 gap-2.5 text-base',
};
const SQUARE: Record<DsSize, string> = { xs: 'w-7 px-0', sm: 'w-8 px-0', md: 'w-10 px-0', lg: 'w-11 px-0', xl: 'w-12 px-0' };
const ICON: Record<DsSize, string> = { xs: 'size-4', sm: 'size-4', md: 'size-[18px]', lg: 'size-5', xl: 'size-5' };

const SOLID_HOVER = 'hover:brightness-110 active:brightness-95';
const SOFT: Record<DsColor, string> = {
  primary: 'hover:bg-primary/20',
  neutral: 'hover:bg-accented',
  success: 'hover:bg-success/20',
  warning: 'hover:bg-warning/25',
  error: 'hover:bg-error/20',
  info: 'hover:bg-info/20',
};
const TEXT: Record<DsColor, string> = {
  primary: 'text-primary-ink', neutral: 'text-default', success: 'text-success-ink',
  warning: 'text-warning-ink', error: 'text-error-ink', info: 'text-info-ink',
};
const GHOST: Record<DsColor, string> = {
  primary: 'hover:bg-primary/10', neutral: 'hover:bg-elevated', success: 'hover:bg-success/10',
  warning: 'hover:bg-warning/10', error: 'hover:bg-error/10', info: 'hover:bg-info/10',
};
const OUTLINE: Record<DsColor, string> = {
  primary: 'border-primary/40', neutral: 'border-field', success: 'border-success/40',
  warning: 'border-warning/40', error: 'border-error/40', info: 'border-info/40',
};

const look = computed(() => {
  const c = props.color;
  switch (props.variant) {
    case 'soft': return [DS_SOFT[c], SOFT[c]];
    case 'outline': return ['border', OUTLINE[c], TEXT[c], GHOST[c]];
    case 'ghost': return [TEXT[c], GHOST[c]];
    case 'link': return [TEXT[c], 'px-1 hover:underline underline-offset-4'];
    default: return [DS_SOLID[c], SOLID_HOVER];
  }
});

const classes = computed(() => cn(
  'inline-flex items-center justify-center shrink-0 rounded-pill font-semibold whitespace-nowrap cursor-pointer select-none transition',
  'outline-none focus-visible:ring-3 focus-visible:ring-primary/35',
  'disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none',
  SIZE[props.size],
  look.value,
  iconOnly.value && SQUARE[props.size],
  props.block && 'w-full',
  props.class,
));
</script>
