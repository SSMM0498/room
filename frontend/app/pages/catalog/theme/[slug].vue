<template>
  <div class="w-full max-w-7xl mx-auto p-6 flex flex-col gap-4">
    <NuxtLink :to="localePath('/catalog')" class="text-sm text-muted hover:underline flex items-center gap-1">
      <UIcon name="i-heroicons-arrow-left-20-solid" /> {{ $t('catalog.title') }}
    </NuxtLink>
    <h1 class="text-3xl font-semibold">{{ title }}</h1>
    <CatalogCourseList :fixed-theme="slug" />
  </div>
</template>

<script setup lang="ts">
import type { Theme } from '#shared/types/school';

const { locale } = useI18n();
const localePath = useLocalePath();
const slug = computed(() => useRoute().params.slug as string);

const { data: themes } = await useFetch<Theme[]>('/api/themes', { key: 'catalog-themes' });
const theme = computed(() => themes.value?.find(t => t.slug === slug.value));
if (!theme.value) throw createError({ statusCode: 404, statusMessage: 'Not found', fatal: true });

const title = computed(() => (theme.value ? themeName(theme.value, locale.value) : ''));
useHead({ title });
</script>
