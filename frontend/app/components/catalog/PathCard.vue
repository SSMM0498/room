<template>
  <CatalogLinkCard
    :to="localePath(`/catalog/path/${path.slug}`)" :title="path.title" :description="path.description" :themes="path.themes"
    icon="i-ri-route-line" :footer="$t('catalog.paths.count', path.courseCount)"
  >
    <template #label>
      <DsTag class="bg-white text-ink" icon="i-ri-route-line">{{ $t('catalog.paths.label') }}</DsTag>
    </template>
    <template #tags>
      <DsTag v-if="path.level" variant="outline" class="text-ink">{{ $t(`catalog.level.${path.level}`) }}</DsTag>
      <DsTag v-for="theme in path.themes" :key="theme.id" variant="outline" class="text-ink">{{ themeName(theme, locale) }}</DsTag>
      <DsTag variant="outline" class="text-ink">{{ $t(`catalog.access.${path.access}`) }}</DsTag>
    </template>
  </CatalogLinkCard>
</template>

<script setup lang="ts">
import type { PathCard } from '#shared/types/school';

defineProps<{ path: PathCard }>();
const { locale } = useI18n();
const localePath = useLocalePath();
</script>
