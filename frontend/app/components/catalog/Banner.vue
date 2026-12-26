<template>
  <!-- The top of a page about one thing (course, path, montage): the pastel of its
       theme over the whole width, with the way back, pills and actions, author,
       title and details (meta) beside the theme glyph, then the tags and what one can do (the slot). -->
  <header :style="{ backgroundColor: ts.bg }">
    <div class="w-full max-w-6xl mx-auto px-4 sm:px-6 pt-6 pb-8 sm:pb-10 flex flex-col gap-5">
    <CatalogBackLink ink />
    <div class="flex items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-2"><slot name="label" /></div>
      <div class="flex items-center gap-2 ml-auto"><slot name="actions" /></div>
    </div>
    <div class="flex items-start justify-between gap-4">
      <div class="min-w-0">
        <div v-if="$slots.author" class="flex flex-wrap items-center gap-2 text-sm font-semibold" :style="{ color: ts.ink }"><slot name="author" /></div>
        <h1 class="mt-1 text-3xl sm:text-4xl font-extrabold leading-tight text-ink break-words">{{ title }}</h1>
        <div v-if="$slots.meta" class="flex flex-wrap items-center gap-1.5 mt-2 font-semibold" :style="{ color: ts.ink }"><slot name="meta" /></div>
      </div>
      <span class="grid place-items-center size-12 sm:size-16 rounded-full bg-white shrink-0">
        <Icon :name="icon ?? ts.icon" class="size-6 sm:size-8" :style="{ color: ts.ink }" />
      </span>
    </div>
    <p v-if="description" class="max-w-3xl text-ink/75 whitespace-pre-line">{{ description }}</p>
    <div v-if="$slots.tags" class="flex flex-wrap gap-2"><slot name="tags" /></div>
    <div v-if="$slots.default" class="flex flex-wrap items-center gap-3"><slot /></div>
    </div>
  </header>
</template>

<script setup lang="ts">
import type { CourseColor, Theme } from '#shared/types/school';

const props = defineProps<{
  title: string;
  description?: string;
  /** Its first theme gives the colour and, without `icon`, the glyph. */
  themes: Theme[];
  icon?: string;
  /** The colour an author chose, instead of that of the theme. */
  color?: CourseColor | null;
}>();

const ts = computed(() => courseStyle({ color: props.color ?? null, themes: props.themes, title: props.title }));
</script>
