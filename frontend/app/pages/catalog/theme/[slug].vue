<template>
  <div class="w-full max-w-7xl mx-auto px-4 sm:px-6 pt-6 pb-16 flex flex-col gap-4">
    <CatalogBackLink />
    <DsHeading :title="title" />
    <CatalogCourseList :theme="slug" />
  </div>
</template>

<script setup lang="ts">
import type { Theme } from '#shared/types/school';

const { locale } = useI18n();
const slug = computed(() => useRoute().params.slug as string);

const { data: themes } = await useFetch<Theme[]>('/api/themes', { key: 'catalog-themes' });
const theme = computed(() => themes.value?.find(t => t.slug === slug.value));
if (!theme.value) throw createError({ statusCode: 404, statusMessage: 'Not found', fatal: true });

const title = computed(() => (theme.value ? themeName(theme.value, locale.value) : ''));
useHead({ title });
useTrailTitle(title);
</script>
