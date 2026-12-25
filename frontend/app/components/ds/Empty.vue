<template>
  <!-- Says that a list has nothing yet, with what to do about it (the slot). -->
  <div class="flex flex-col items-center gap-4 rounded-card bg-elevated/60 px-6 py-12 text-center">
    <span class="grid place-items-center size-14 rounded-full bg-default shadow-card"><Icon :name="icon" class="size-6 text-muted" /></span>
    <p class="text-muted max-w-md">{{ text }}</p>
    <slot />
  </div>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ text: string; icon?: string }>(), { icon: 'i-ri-inbox-line' });
</script>
