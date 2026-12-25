<template>
  <div class="w-full max-w-6xl mx-auto p-6 flex flex-col gap-8">
    <h1 class="text-3xl font-semibold">{{ $t('catalog.myCourses.title') }}</h1>
    <p v-if="error" class="text-error">{{ $t('catalog.error') }}</p>
    <DsSkeleton v-else-if="!data" class="h-72" />
    <template v-else>
      <section class="flex flex-col gap-3">
        <h2 class="text-xl font-medium">{{ $t('catalog.myCourses.started') }}</h2>
        <div v-if="!data.started.length" class="text-muted">
          {{ $t('catalog.myCourses.noneStarted') }}
          <NuxtLink :to="localePath('/catalog')" class="underline">{{ $t('catalog.myCourses.browse') }}</NuxtLink>
        </div>
        <div v-else class="grid gap-4 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
          <CatalogCourseCard v-for="course in data.started" :key="course.id" :course="course">
            <DsProgress :model-value="share(course)" :max="100" />
            <DsButton size="sm" icon="i-ri-play-circle-line" :to="resumeUrl(course)">
              {{ $t('catalog.course.resume') }}
            </DsButton>
          </CatalogCourseCard>
        </div>
      </section>

      <section v-if="data.completed.length" class="flex flex-col gap-3">
        <h2 class="text-xl font-medium">{{ $t('catalog.myCourses.completed') }}</h2>
        <div class="grid gap-4 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
          <CatalogCourseCard v-for="course in data.completed" :key="course.id" :course="course">
            <DsTag color="success" icon="i-heroicons-check-20-solid" class="w-fit">{{ $t('catalog.course.completed') }}</DsTag>
          </CatalogCourseCard>
        </div>
      </section>
    </template>

    <section v-if="bookmarks.length" class="flex flex-col gap-3">
      <h2 class="text-xl font-medium">{{ $t('catalog.myCourses.saved') }}</h2>
      <div class="grid gap-4 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
        <CatalogCourseCardDS v-for="course in bookmarks" :key="course.id" :course="course" />
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import type { CourseCard, CourseProgress } from '#shared/types/school';

type Started = CourseCard & { progress: CourseProgress };

const { t } = useI18n();
const localePath = useLocalePath();
definePageMeta({ middleware: 'auth' });
useHead({ title: () => t('catalog.myCourses.title') });

const { data, error } = await useFetch<{ started: Started[]; completed: Started[] }>('/api/me/courses', { server: false });

const { courses: bookmarks, load: loadBookmarks } = useBookmarks();
onMounted(() => { void loadBookmarks(); });

const share = (c: Started) => (c.duration ? Math.min(100, Math.round((c.progress.furthest / c.duration) * 100)) : 0);
const resumeUrl = (c: Started) =>
  `/arduino?course=${c.id}${c.progress.position > 0 ? `&t=${c.progress.position}` : ''}`;
</script>
