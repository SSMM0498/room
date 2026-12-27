<template>
  <div v-if="path" class="w-full">
      <CatalogBanner :title="path.title" :description="path.description" :themes="path.themes" icon="i-ri-route-line">
        <template #label><DsTag class="bg-white text-ink" icon="i-ri-route-line">{{ $t('catalog.paths.label') }}</DsTag></template>
        <template #tags>
          <DsTag v-if="path.level" variant="outline" class="text-ink">{{ $t(`catalog.level.${path.level}`) }}</DsTag>
          <DsTag v-for="theme in path.themes" :key="theme.id" variant="outline" class="text-ink">{{ themeName(theme, locale) }}</DsTag>
          <DsTag variant="outline" class="text-ink">{{ $t(`catalog.access.${path.access}`) }}</DsTag>
        </template>
      </CatalogBanner>
    <div class="w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 pb-16 flex flex-col gap-6">
      <div class="flex flex-wrap items-center gap-3">
        <DsProgress :model-value="path.completedCount" :max="total || 1" class="max-w-xs" />
        <span class="text-sm text-muted">{{ $t('catalog.paths.progress', { done: path.completedCount, total }) }}</span>
      </div>

    <ol class="flex flex-col gap-3">
      <li v-for="(course, i) in path.courses" :key="course.id">
        <NuxtLink
:to="localePath(`/catalog/course/${course.slug}`)"
          class="flex items-center gap-4 rounded-card bg-default dark:bg-elevated shadow-card hover:shadow-card-hover p-5 transition">
          <span
class="flex size-9 shrink-0 items-center justify-center rounded-full font-semibold"
            :class="course.completed ? 'bg-success text-white' : 'bg-elevated dark:bg-accented'">
            <Icon v-if="course.completed" name="i-heroicons-check-20-solid" />
            <template v-else>{{ i + 1 }}</template>
          </span>
          <div class="flex flex-col grow">
            <span class="font-bold">{{ course.title }}</span>
            <span class="text-sm text-muted line-clamp-1">{{ course.description }}</span>
          </div>
          <DsTag v-if="course.watched && !course.completed" color="info" class="shrink-0" data-testid="path-exercises-left">{{ $t('catalog.paths.exercisesLeft', course.exercisesLeft) }}</DsTag>
          <span v-if="course.duration" class="text-sm text-muted shrink-0">{{ formatDuration(course.duration) }}</span>
        </NuxtLink>
      </li>
    </ol>

    <section v-if="path.finalProject" class="flex flex-col gap-4">
      <DsHeading :level="2" :title="$t('catalog.paths.finalProject')" />
      <NuxtLink
:to="localePath(`/catalog/course/${path.finalProject.slug}`)"
        class="flex items-center gap-4 rounded-card bg-default dark:bg-elevated ring-2 ring-primary shadow-card hover:shadow-card-hover p-5 transition">
        <Icon
:name="path.finalProject.completed ? 'i-heroicons-check-circle-20-solid' : 'i-ri-flag-line'" class="size-7"
          :class="path.finalProject.completed ? 'text-success' : 'text-primary'" />
        <div class="flex flex-col grow">
          <span class="font-bold">{{ path.finalProject.title }}</span>
          <span class="text-sm text-muted line-clamp-1">{{ path.finalProject.description }}</span>
        </div>
        <DsTag v-if="path.finalProject.watched && !path.finalProject.completed" color="info" class="shrink-0">{{ $t('catalog.paths.exercisesLeft', path.finalProject.exercisesLeft) }}</DsTag>
      </NuxtLink>
    </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { PathDetail } from '#shared/types/school';

const { locale } = useI18n();
const localePath = useLocalePath();
const route = useRoute();

const { data: path, error } = await useFetch<PathDetail>(() => `/api/paths/${route.params.slug}`);
if (error.value || !path.value) throw createError({ statusCode: 404, statusMessage: 'Not found', fatal: true });

const total = computed(() => (path.value?.courses.length ?? 0) + (path.value?.finalProject ? 1 : 0));
useHead({ title: () => path.value?.title ?? '' });
useTrailTitle(() => path.value?.title);
</script>
