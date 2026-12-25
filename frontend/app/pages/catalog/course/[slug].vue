<template>
  <CatalogCourseView v-if="course" :course="course" />
</template>

<script setup lang="ts">
import type { CourseDetail } from '#shared/types/school';

const route = useRoute();

const { data: course, error } = await useFetch<CourseDetail>(() => `/api/courses/slug/${route.params.slug}`, {
  key: () => `course-${route.params.slug}`,
});
if (error.value || !course.value) throw createError({ statusCode: 404, statusMessage: 'Not found', fatal: true });

useTrailTitle(() => course.value?.title);
useHead({
  title: () => course.value?.title ?? '',
  meta: [{ name: 'description', content: () => course.value?.description ?? '' }],
});
</script>
