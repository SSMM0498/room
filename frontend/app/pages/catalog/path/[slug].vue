<template>
  <div v-if="path" class="w-full max-w-4xl mx-auto p-6 flex flex-col gap-6">
    <NuxtLink :to="localePath('/catalog')" class="text-sm text-muted hover:underline flex items-center gap-1">
      <UIcon name="i-heroicons-arrow-left-20-solid" /> {{ $t('catalog.title') }}
    </NuxtLink>

    <header class="flex flex-col gap-3">
      <div class="flex flex-wrap items-center gap-2">
        <UBadge color="primary" variant="subtle" icon="i-ri-route-line">{{ $t('catalog.paths.label') }}</UBadge>
        <UBadge v-if="path.level" color="neutral" variant="subtle">{{ $t(`catalog.level.${path.level}`) }}</UBadge>
        <UBadge v-if="path.access === 'premium'" color="warning" variant="subtle" icon="i-ri-vip-crown-line">
          {{ $t('catalog.access.premium') }}
        </UBadge>
        <UBadge v-for="theme in path.themes" :key="theme.id" color="primary" variant="subtle">{{ themeName(theme, locale) }}</UBadge>
      </div>
      <h1 class="text-3xl font-semibold">{{ path.title }}</h1>
      <p v-if="path.description" class="text-muted whitespace-pre-line">{{ path.description }}</p>
      <div class="flex items-center gap-3">
        <UProgress :model-value="path.completedCount" :max="total || 1" class="max-w-xs" />
        <span class="text-sm text-muted">{{ $t('catalog.paths.progress', { done: path.completedCount, total }) }}</span>
      </div>
    </header>

    <ol class="flex flex-col gap-3">
      <li v-for="(course, i) in path.courses" :key="course.id">
        <NuxtLink
:to="localePath(`/catalog/course/${course.slug}`)"
          class="flex items-center gap-4 rounded-lg border border-default p-4 hover:ring-2 hover:ring-primary transition">
          <span
class="flex size-9 shrink-0 items-center justify-center rounded-full font-semibold"
            :class="course.completed ? 'bg-success text-white' : 'bg-elevated'">
            <UIcon v-if="course.completed" name="i-heroicons-check-20-solid" />
            <template v-else>{{ i + 1 }}</template>
          </span>
          <div class="flex flex-col grow">
            <span class="font-medium">{{ course.title }}</span>
            <span class="text-sm text-muted line-clamp-1">{{ course.description }}</span>
          </div>
          <span v-if="course.duration" class="text-sm text-muted shrink-0">{{ formatDuration(course.duration) }}</span>
        </NuxtLink>
      </li>
    </ol>

    <section v-if="path.finalProject" class="flex flex-col gap-2">
      <h2 class="text-xl font-medium">{{ $t('catalog.paths.finalProject') }}</h2>
      <NuxtLink
:to="localePath(`/catalog/course/${path.finalProject.slug}`)"
        class="flex items-center gap-4 rounded-lg border-2 border-primary p-4 hover:ring-2 hover:ring-primary transition">
        <UIcon
:name="path.finalProject.completed ? 'i-heroicons-check-circle-20-solid' : 'i-ri-flag-line'" class="size-7"
          :class="path.finalProject.completed ? 'text-success' : 'text-primary'" />
        <div class="flex flex-col grow">
          <span class="font-medium">{{ path.finalProject.title }}</span>
          <span class="text-sm text-muted line-clamp-1">{{ path.finalProject.description }}</span>
        </div>
      </NuxtLink>
    </section>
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
</script>
