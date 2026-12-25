<template>
  <span class="pointer-events-none absolute top-0 right-0 grid place-items-center min-w-[18px] h-[18px] px-1 rounded-full bg-primary text-white text-[11px] font-bold leading-none ring-2 ring-default" aria-hidden="true">{{ count > 99 ? '99+' : count }}</span>
</template>

<script setup lang="ts">
/** The number on a button of the header, which must be `relative`. */
defineProps<{ count: number }>();
</script>
