<template>
  <!-- The look of a course card for the other things of the catalog (paths,
       montages). The whole card is the link. -->
  <article class="relative shrink-0 flex flex-col rounded-card bg-default dark:bg-elevated shadow-card hover:shadow-card-hover transition overflow-hidden">
    <div class="grow p-5 flex flex-col gap-4" :style="{ backgroundColor: ts.bg }">
      <div class="flex items-center gap-2"><slot name="label" /></div>
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <p v-if="author" class="text-sm font-semibold" :style="{ color: ts.ink }">{{ author }}</p>
          <h3 class="text-2xl font-extrabold leading-tight text-ink line-clamp-2">
            <NuxtLink :to="to" class="after:absolute after:inset-0">{{ title }}</NuxtLink>
          </h3>
        </div>
        <span class="grid place-items-center size-12 rounded-full bg-white shrink-0">
          <Icon :name="icon" class="size-6" :style="{ color: ts.ink }" />
        </span>
      </div>
      <p v-if="description" class="text-sm text-ink/75 line-clamp-2">{{ description }}</p>
      <div v-if="$slots.tags" class="flex flex-wrap gap-2 mt-auto"><slot name="tags" /></div>
    </div>
    <!-- The progress sits on the seam between the header and the footer. -->
    <CatalogProgressSeam v-if="progress != null" :value="progress" :max="progressMax" />
    <div v-if="$slots.footer" class="p-5"><slot name="footer" /></div>
    <p v-else class="p-5 text-base font-extrabold">{{ footer }}</p>
  </article>
</template>

<script setup lang="ts">
import type { Theme } from '#shared/types/school';

const props = defineProps<{
  to: string;
  title: string;
  icon: string;
  footer: string;
  description?: string;
  author?: string;
  /** Its first theme gives the colour. */
  themes: Theme[];
  /** When set, a progress bar sits on the seam between the header and the footer. */
  progress?: number;
  progressMax?: number;
}>();

const ts = computed(() => themeStyle(props.themes[0] ?? props.title));
</script>
