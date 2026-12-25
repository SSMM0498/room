<template>
  <NuxtLink
:to="localePath(`/catalog/path/${path.slug}`)"
    class="flex flex-col gap-2 rounded-lg border border-default bg-default p-4 hover:ring-2 hover:ring-primary transition w-72 shrink-0">
    <div class="flex items-center gap-2 text-primary">
      <Icon name="i-ri-route-line" class="size-5" />
      <span class="text-sm font-medium">{{ $t('catalog.paths.count', path.courseCount) }}</span>
      <DsTag v-if="path.access === 'premium'" class="ml-auto" color="warning">
        {{ $t('catalog.access.premium') }}
      </DsTag>
    </div>
    <h3 class="font-medium text-lg leading-tight">{{ path.title }}</h3>
    <p v-if="path.description" class="text-sm text-muted line-clamp-3">{{ path.description }}</p>
    <div class="flex flex-wrap gap-1 mt-auto">
      <DsTag v-if="path.level" color="neutral">{{ $t(`catalog.level.${path.level}`) }}</DsTag>
      <DsTag v-for="theme in path.themes" :key="theme.id" color="primary">
        {{ themeName(theme, locale) }}
      </DsTag>
    </div>
  </NuxtLink>
</template>

<script setup lang="ts">
import type { PathCard } from '#shared/types/school';

defineProps<{ path: PathCard }>();
const { locale } = useI18n();
const localePath = useLocalePath();
</script>
