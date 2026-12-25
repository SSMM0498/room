<template>
  <div class="flex items-center gap-3 text-sm text-muted" role="separator">
    <span class="grow h-px bg-accented"/>
    <template v-if="label">{{ label }}<span class="grow h-px bg-accented"/></template>
  </div>
</template>

<script setup lang="ts">
defineProps<{ label?: string }>();
</script>
