<template>
  <label class="inline-flex items-center gap-2 cursor-pointer text-sm has-disabled:opacity-50 has-disabled:cursor-not-allowed">
    <button
      type="button"
      role="switch"
      :aria-checked="!!model"
      :aria-label="label"
      :disabled="disabled"
      class="relative h-6 w-10 shrink-0 rounded-pill cursor-pointer transition-colors outline-none focus-visible:ring-3 focus-visible:ring-primary/35"
      :class="model ? 'bg-primary' : 'bg-accented'"
      @click="model = !model"
    >
      <span class="absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow transition-transform" :class="{ 'translate-x-4': model }"/>
    </button>
    <span v-if="label">{{ label }}</span>
  </label>
</template>

<script setup lang="ts">
defineProps<{ label?: string; disabled?: boolean }>();
const model = defineModel<boolean>({ required: true });
</script>
