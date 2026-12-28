<template>
  <CatalogAuthorLine :author="course.author" :subtitle="subtitle" :opened="opened" />
</template>

<script setup lang="ts">
import type { CourseCard } from '#shared/types/school';

const props = defineProps<{ course: CourseCard; opened?: boolean }>();
const { t } = useI18n();
// Opened, a replay has its own tag: the learners are said for every course.
const subtitle = computed(() => (props.course.type === 'live' && !props.opened
  ? t('catalog.type.live')
  : t('catalog.meta.students', props.course.stats.learners)));
</script>
