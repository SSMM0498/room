<template>
  <component :is="to ? NuxtLink : 'button'" v-bind="to ? { to } : { 'type': 'button', 'aria-pressed': active }" :class="classes">
    <slot />
  </component>
</template>

<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router';
import type { DsClass } from '~/utils/ds';
import { NuxtLink } from '#components';

/** A choice in a row of filters: a button, or a link when `to` is given. */
const props = defineProps<{ active?: boolean; to?: RouteLocationRaw; class?: DsClass }>();

const classes = computed(() => cn(
  'inline-flex items-center gap-1.5 shrink-0 rounded-pill border px-4 py-1.5 text-sm font-medium whitespace-nowrap cursor-pointer transition',
  'outline-none focus-visible:ring-3 focus-visible:ring-primary/35',
  props.active ? 'border-transparent bg-inverted text-inverted' : 'border-field text-default hover:bg-elevated',
  props.class,
));
</script>
