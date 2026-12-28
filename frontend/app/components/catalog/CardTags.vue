<template>
  <!-- The tags of a closed card (course or path), always on two rows so that the cards line up:
       origin and level, then access and themes (the first one, and how many more). -->
  <div class="flex flex-col gap-2">
    <div class="flex gap-2">
      <CatalogKindTag :kind="course.kind" />
      <DsTag v-if="course.level" variant="outline" class="text-ink">{{ $t(`catalog.level.${course.level}`) }}</DsTag>
    </div>
    <div class="flex gap-2">
      <DsTag variant="outline" class="text-ink">{{ $t(`catalog.access.${course.access}`) }}</DsTag>
      <DsTag v-if="names[0]" variant="outline" class="text-ink shrink min-w-0" :title="names[0]"><span class="truncate">{{ names[0] }}</span></DsTag>
      <DsTag v-if="names.length > 1" variant="outline" class="text-ink" :title="names.slice(1).join(', ')">+{{ names.length - 1 }}</DsTag>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { CourseCard } from '#shared/types/school';

const props = defineProps<{ course: Pick<CourseCard, 'level' | 'access' | 'themes'> & { kind: CourseCard['kind'] } }>();
const { locale } = useI18n();
const names = computed(() => props.course.themes.map(theme => themeName(theme, locale.value)));
</script>
