<template>
  <!-- A full-bleed progress bar that sits on the line between a card's coloured
       header and its footer, becoming the seam itself. -->
  <div
    class="relative z-[1] h-1.5 w-full bg-black/10 dark:bg-white/15 pointer-events-none"
    role="progressbar" :aria-valuenow="Math.round(share)" :aria-valuemin="0" :aria-valuemax="100"
  >
    <div class="h-full bg-primary transition-[width] duration-300" :style="{ width: `${share}%` }" />
  </div>
</template>

<script setup lang="ts">
const props = withDefaults(defineProps<{ value: number; max?: number }>(), { max: 100 });
const share = computed(() => Math.min(100, Math.max(0, (props.value / (props.max || 1)) * 100)));
</script>
