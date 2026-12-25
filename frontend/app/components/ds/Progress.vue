<template>
  <div class="w-full">
    <div class="h-2 w-full overflow-hidden rounded-pill bg-accented" role="progressbar" :aria-valuenow="modelValue" :aria-valuemin="0" :aria-valuemax="max">
      <div class="h-full rounded-pill transition-[width] duration-300" :class="FILL[color]" :style="{ width: `${share}%` }"/>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { DsColor } from '~/utils/ds';

const FILL: Record<DsColor, string> = {
  primary: 'bg-primary', neutral: 'bg-inverted', success: 'bg-success', warning: 'bg-warning', error: 'bg-error', info: 'bg-info',
};
const props = withDefaults(defineProps<{ modelValue: number; max?: number; color?: DsColor }>(), { max: 100, color: 'primary' });
const share = computed(() => Math.min(100, Math.max(0, (props.modelValue / props.max) * 100)));
</script>
