<template>
  <!-- A small "i" button that opens a popover with an explanation. -->
  <DsPopover>
    <button
      type="button"
      class="inline-grid place-items-center size-5 shrink-0 rounded-full text-muted hover:text-default outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
      :aria-label="label ?? $t('ds.info')"
    >
      <Icon name="i-ri-information-line" class="size-4" />
    </button>
    <template #content>
      <p class="p-4 max-w-xs text-sm text-muted"><slot /></p>
    </template>
  </DsPopover>
</template>

<script setup lang="ts">
defineProps<{ label?: string }>();
</script>
