<template>
  <!-- The whole card is the link (stretched from the title), so that the slot may hold buttons of its own. -->
  <div class="group relative flex flex-col rounded-lg border border-default bg-default overflow-hidden hover:ring-2 hover:ring-primary transition">
    <div class="relative aspect-video bg-gradient-to-br from-blue-100 to-blue-300 dark:from-gray-900 dark:to-blue-950 flex items-center justify-center">
      <img v-if="course.thumbnail" :src="course.thumbnail" :alt="course.title" class="absolute inset-0 w-full h-full object-cover" loading="lazy">
      <UIcon v-else name="i-ri-cpu-line" class="size-12 text-blue-500/60" />
      <UBadge class="absolute top-2 left-2" :color="course.kind === 'course' ? 'primary' : 'neutral'" variant="solid" size="sm">
        {{ course.kind === 'course' ? $t('catalog.shelves.official') : $t('catalog.shelves.community') }}
      </UBadge>
      <UBadge v-if="course.access === 'premium'" class="absolute top-2 right-2" color="warning" variant="solid" size="sm" icon="i-ri-vip-crown-line">
        {{ $t('catalog.access.premium') }}
      </UBadge>
      <span v-if="course.duration" class="absolute bottom-2 right-2 rounded bg-black/70 text-white text-xs px-1.5 py-0.5">
        {{ formatDuration(course.duration) }}
      </span>
    </div>
    <div class="flex flex-col gap-2 p-3 grow">
      <h3 class="font-medium text-lg leading-tight group-hover:underline">
        <NuxtLink :to="localePath(`/catalog/course/${course.slug}`)" class="after:absolute after:inset-0">{{ course.title }}</NuxtLink>
      </h3>
      <p v-if="course.description" class="text-sm text-muted line-clamp-2">{{ course.description }}</p>
      <div class="flex flex-wrap gap-1">
        <UBadge v-if="course.level" color="neutral" variant="subtle" size="sm">{{ $t(`catalog.level.${course.level}`) }}</UBadge>
        <UBadge v-for="theme in course.themes" :key="theme.id" color="primary" variant="subtle" size="sm">
          {{ themeName(theme, locale) }}
        </UBadge>
      </div>
      <div class="mt-auto flex items-center gap-2 pt-1 text-sm text-muted">
        <UAvatar :src="course.author.avatar ?? undefined" :alt="course.author.username" size="3xs" />
        <span class="truncate">{{ course.author.name || course.author.username }}</span>
        <span v-if="course.stats.useful" class="ml-auto flex items-center gap-1">
          <UIcon name="i-ri-thumb-up-line" /> {{ course.stats.useful }}
        </span>
      </div>
      <div v-if="$slots.default" class="relative z-10 flex flex-col gap-2"><slot /></div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { CourseCard } from '#shared/types/school';

defineProps<{ course: CourseCard }>();
const { locale } = useI18n();
const localePath = useLocalePath();
</script>
