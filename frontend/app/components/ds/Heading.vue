<template>
  <!-- The title of a page (level 1) or of a section (level 2), with the "#" of the
       catalog columns, an optional line under it, and its actions on the right. -->
  <header class="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
    <div class="min-w-0">
      <component :is="`h${level}`" class="font-semibold leading-tight" :class="level === 1 ? 'text-3xl' : 'text-2xl'">
        <span class="text-primary font-bold mr-0.5" aria-hidden="true">#</span>{{ title }}
      </component>
      <p v-if="subtitle" class="text-muted mt-1">{{ subtitle }}</p>
    </div>
    <div v-if="$slots.default" class="flex flex-wrap gap-2"><slot /></div>
  </header>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ title: string; subtitle?: string; level?: 1 | 2 }>(), { subtitle: undefined, level: 1 });
</script>
