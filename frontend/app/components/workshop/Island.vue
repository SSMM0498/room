<template>
  <section :class="cn(WORKSHOP_ISLAND, 'flex flex-col min-h-0 min-w-0', folded && 'lg:flex-none lg:h-auto lg:self-end')">
    <header class="max-lg:hidden shrink-0 flex items-center gap-1 pl-4 pr-1.5 h-11 text-sm">
      <Icon v-if="icon" :name="icon" class="size-4 shrink-0 text-primary" />
      <h2 class="font-bold whitespace-nowrap">{{ title }}</h2>
      <span v-if="count !== undefined" class="text-xs font-semibold text-muted">{{ count }}</span>
      <div v-if="!folded" class="flex-1 min-w-0 flex items-center justify-end gap-1"><slot name="actions" /></div>
      <workshop-fold v-model="folded" :what="title" />
    </header>
    <!-- Kept while it is folded: a course goes on writing in the editor. -->
    <div v-show="!folded" class="flex-1 min-h-0 flex flex-col"><slot /></div>
  </section>
</template>

<script setup lang="ts">
/** A panel floating over the workbench, which folds into a pill. */
defineProps<{ title: string; count?: number; icon?: string }>();
const folded = defineModel<boolean>('folded', { default: false });
</script>
