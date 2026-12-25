<template>
  <label class="inline-flex items-center gap-2 cursor-pointer text-sm has-disabled:opacity-50 has-disabled:cursor-not-allowed">
    <span class="relative grid place-items-center size-5 shrink-0">
      <input
        v-model="model"
        type="checkbox"
        :disabled="disabled"
        class="peer appearance-none absolute inset-0 rounded-md border-2 border-field bg-default cursor-pointer transition checked:border-primary checked:bg-primary outline-none focus-visible:ring-3 focus-visible:ring-primary/35"
      >
      <Icon name="i-ri-check-line" class="relative size-3.5 text-white opacity-0 peer-checked:opacity-100 pointer-events-none" />
    </span>
    <span v-if="label || $slots.default"><slot>{{ label }}</slot></span>
  </label>
</template>

<script setup lang="ts">
defineProps<{ label?: string; disabled?: boolean }>();
const model = defineModel<boolean>({ required: true });
</script>
