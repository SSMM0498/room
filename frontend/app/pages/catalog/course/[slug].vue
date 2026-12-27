<template>
  <CatalogCourseView v-if="course" :course="course" />
</template>

<script setup lang="ts">
import type { CourseDetail } from '#shared/types/school';

const route = useRoute();
const localePath = useLocalePath();

const { data: course, error } = await useFetch<CourseDetail>(() => `/api/courses/slug/${route.params.slug}`, {
  key: () => `course-${route.params.slug}`,
});
if (error.value || !course.value) throw createError({ statusCode: 404, statusMessage: 'Not found', fatal: true });

// A course kept for a path is reached from it.
useTrailTitle(() => course.value?.title, () => {
  const only = course.value?.path;
  return only ? { label: only.title, to: localePath(`/catalog/path/${only.slug}`) } : null;
});
useHead({
  title: () => course.value?.title ?? '',
  meta: [{ name: 'description', content: () => course.value?.description ?? '' }],
});
</script>
