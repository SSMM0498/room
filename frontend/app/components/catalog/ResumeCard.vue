<template>
  <!-- The course to go on with, in large: where the learner stopped, or the next one of their path. -->
  <article class="relative rounded-card shadow-card overflow-hidden" :style="{ backgroundColor: style.bg }" data-testid="resume-card">
    <div class="flex items-start justify-between gap-6 p-6 sm:p-8">
      <div class="flex flex-col items-start gap-3 min-w-0">
        <p class="text-sm font-semibold" :style="{ color: style.ink }">{{ $t(`catalog.learning.${course.progress ? 'last' : 'next'}`) }}</p>
        <h3 class="text-3xl sm:text-4xl font-extrabold leading-tight tracking-tight text-balance text-ink">{{ course.title }}</h3>
        <NuxtLink v-if="course.path" :to="localePath(`/catalog/path/${course.path.slug}`)" class="flex items-center gap-1.5 text-sm font-semibold hover:underline" :style="{ color: style.ink }">
          <Icon name="i-ri-route-line" class="size-4 shrink-0" />{{ $t('catalog.learning.inPath', { title: course.path.title }) }}
        </NuxtLink>
        <p class="text-ink" data-testid="resume-state">{{ state }}</p>
        <div class="flex flex-wrap gap-3 mt-2">
          <DsButton size="lg" icon="i-ri-play-circle-line" :to="resumeUrl(course)" data-testid="resume-go">{{ $t(course.progress ? 'catalog.course.resume' : 'catalog.learning.start') }}</DsButton>
          <DsButton size="lg" class="bg-white text-ink hover:bg-white/80" :to="localePath(`/catalog/course/${course.slug}`)">{{ $t('catalog.course.details') }}</DsButton>
        </div>
      </div>
      <span class="hidden sm:grid place-items-center size-20 rounded-full bg-white shrink-0">
        <Icon :name="style.icon" class="size-10" :style="{ color: style.ink }" />
      </span>
    </div>
    <CatalogProgressSeam v-if="course.progress" :value="course.progress.furthest" :max="course.duration" />
  </article>
</template>

<script setup lang="ts">
import type { ResumeItem } from '#shared/types/school';

const { course } = defineProps<{ course: ResumeItem }>();
const { t } = useI18n();
const localePath = useLocalePath();
const resumeUrl = useResumeUrl();

const style = computed(() => courseStyle(course));
const state = computed(() => {
  if (!course.progress) return t('catalog.learning.notStarted');
  if (course.watched) return t('catalog.paths.exercisesLeft', course.exercisesLeft);
  return t('catalog.course.resumeAt', { time: formatTimestamp(course.progress.position) });
});
</script>
