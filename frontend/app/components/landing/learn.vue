<template>
  <section id="learn" class="flex w-full items-center justify-center overflow-hidden">
    <div class="relative w-full text-center flex items-center justify-center p-10">
      <div class="flex flex-wrap justify-center items-center gap-3 w-full">
        <NuxtLink
v-for="(theme, i) in repeatedThemes" :key="`${theme.id}-${i}`" :to="localePath(`/catalog/theme/${theme.slug}`)"
          class="inline-flex items-center rounded-full border border-gray-300 dark:border-gray-700 px-5 py-2.5 text-base font-medium text-gray-900 dark:text-white hover:border-primary hover:text-primary transition">
          {{ themeName(theme, locale) }}
        </NuxtLink>
      </div>
      <div
        class="absolute flex flex-col items-end justify-center before:content-[''] before:absolute before:inset-0 before:bg-white/95 dark:before:bg-gray-900/95 before:transition hover:before:translate-x-[100%] top-0 bottom-0 left-0 before:translate-x-[50%] right-0 before:w-full before:h-full hover:backdrop-blur-none transition-5">
        <h2 class="text-gray-950 dark:text-white text-4xl lg:text-5xl font-bold tracking-tighter z-10 bg-white dark:bg-gray-900 text-right py-2 pr-10">{{ $t('learn.title') }}</h2>
        <p class="text-gray-950 dark:text-white text-lg max-w-2xl pr-10 text-right z-10 bg-white dark:bg-gray-900 py-5">{{ $t('learn.subtitle') }}</p>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import type { Theme } from '#shared/types/school';
import { themeName } from '~/utils/course-duration';

const localePath = useLocalePath();
const { locale } = useI18n();

const { data: themes } = await useFetch<Theme[]>('/api/themes', {
  key: 'home-themes',
  default: () => [],
});

// Each theme is shown three times, to give the section more height.
const repeatedThemes = computed(() => [...themes.value, ...themes.value, ...themes.value]);
</script>
