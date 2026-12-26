<template>
  <button
    type="button"
    class="size-[52px] shrink-0 grid place-items-center rounded-[20px] cursor-pointer select-none transition outline-none hover:brightness-95 focus-visible:ring-3 focus-visible:ring-primary/35 disabled:opacity-50 disabled:cursor-not-allowed"
    :title="title" :aria-label="title"
  >
    <slot />
  </button>
</template>

<script setup lang="ts">
/** A square button of the dock: its name is in the tooltip. */
defineProps<{ title: string }>();
</script>
