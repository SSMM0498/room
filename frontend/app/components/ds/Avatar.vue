<template>
  <span :class="cn('inline-grid place-items-center shrink-0 overflow-hidden rounded-full bg-elevated text-muted font-semibold uppercase select-none', SIZE[size], props.class)">
    <img v-if="src && !broken" :src="src" :alt="alt" class="size-full object-cover" @error="broken = true">
    <span v-else :aria-label="alt" role="img">{{ alt?.charAt(0) }}</span>
  </span>
</template>

<script setup lang="ts">
import type { DsClass } from '~/utils/ds';

const SIZE = { '3xs': 'size-4 text-[8px]', 'sm': 'size-7 text-xs', 'md': 'size-8 text-sm', '3xl': 'size-12 text-xl' };
const props = withDefaults(defineProps<{ src?: string; alt?: string; size?: keyof typeof SIZE; class?: DsClass }>(), {
  src: undefined, alt: undefined, size: 'md', class: undefined,
});

// The initial takes over when the picture cannot be loaded.
const broken = ref(false);
watch(() => props.src, () => { broken.value = false; });
</script>
