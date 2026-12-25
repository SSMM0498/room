<template>
  <div role="alert" :class="cn('flex gap-3 w-full rounded-2xl p-4 text-sm', DS_SOFT[color], props.class)">
    <Icon v-if="icon" :name="icon" class="size-5 shrink-0" />
    <div class="flex flex-col gap-1 min-w-0">
      <p v-if="title" class="font-semibold">{{ title }}</p>
      <div v-if="description || $slots.description"><slot name="description">{{ description }}</slot></div>
      <div v-if="actions?.length" class="flex flex-wrap gap-2 mt-2">
        <DsButton v-for="action in actions" :key="action.label" size="sm" v-bind="action" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router';
import type { DsClass, DsColor } from '~/utils/ds';

const props = withDefaults(defineProps<{
  color?: DsColor;
  title?: string;
  description?: string;
  icon?: string;
  actions?: { label: string; to: RouteLocationRaw; color?: DsColor }[];
  class?: DsClass;
}>(), { color: 'primary', title: undefined, description: undefined, icon: undefined, actions: undefined, class: undefined });
</script>
