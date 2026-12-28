<template>
  <!-- Starts or resumes a course, or says that there is nothing to watch yet. -->
  <DsButton v-if="!course" size="lg" loading>{{ $t('catalog.course.watch') }}</DsButton>
  <DsButton v-else-if="watchUrl" size="lg" :icon="resuming ? 'i-ri-play-circle-line' : 'i-ri-play-line'" :to="watchUrl">{{ watchLabel }}</DsButton>
  <p v-else-if="course.locked" class="flex items-center gap-2 text-sm font-semibold text-ink/75" data-testid="course-locked">
    <Icon name="i-ri-lock-line" class="size-4 shrink-0" />
    <span>{{ $t('catalog.course.lockedBy') }} <NuxtLink :to="localePath(`/catalog/course/${course.locked.slug}`)" class="underline">{{ course.locked.title }}</NuxtLink></span>
  </p>
  <p v-else class="flex items-center gap-2 text-sm font-semibold text-ink/75">
    <Icon name="i-ri-information-line" class="size-4 shrink-0" /> {{ $t('catalog.course.noRecording') }}
  </p>
</template>

<script setup lang="ts">
import type { CourseDetail } from '#shared/types/school';

/** Null while the course is loading. */
const props = defineProps<{ course: CourseDetail | null }>();
const localePath = useLocalePath();
const { resuming, watchUrl, watchLabel } = useCourseWatch(() => props.course);
</script>
