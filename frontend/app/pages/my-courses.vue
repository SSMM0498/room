<template>
  <div class="w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-10">
    <DsHeading :title="$t('catalog.myCourses.title')" />
    <p v-if="error" class="text-error">{{ $t('catalog.error') }}</p>
    <DsSkeleton v-else-if="!data" class="h-72" />
    <template v-else>
      <section class="flex flex-col gap-4">
        <DsHeading :level="2" :title="$t('catalog.myCourses.started')" />
        <DsEmpty v-if="!data.started.length" icon="i-ri-play-circle-line" :text="$t('catalog.myCourses.noneStarted')">
          <DsButton :to="localePath('/catalog')">{{ $t('catalog.myCourses.browse') }}</DsButton>
        </DsEmpty>
        <div v-else class="grid gap-5 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
          <CatalogCourseCardDS v-for="course in data.started" :key="course.id" :course="course">
            <DsProgress :model-value="share(course)" :max="100" />
            <DsButton block icon="i-ri-play-circle-line" :to="resumeUrl(course)">
              {{ $t('catalog.course.resume') }}
            </DsButton>
          </CatalogCourseCardDS>
        </div>
      </section>

      <section v-if="data.completed.length" class="flex flex-col gap-4">
        <DsHeading :level="2" :title="$t('catalog.myCourses.completed')" />
        <div class="grid gap-5 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
          <CatalogCourseCardDS v-for="course in data.completed" :key="course.id" :course="course">
            <DsTag color="success" icon="i-heroicons-check-20-solid" class="w-fit">{{ $t('catalog.course.completed') }}</DsTag>
          </CatalogCourseCardDS>
        </div>
      </section>
    </template>

    <section v-if="bookmarks.length" class="flex flex-col gap-4">
      <DsHeading :level="2" :title="$t('catalog.myCourses.saved')" />
      <div class="grid gap-5 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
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
  localePath({ path: workshopPath(c.workshop), query: { course: c.id, ...(c.progress.position > 0 ? { t: c.progress.position } : {}) } });
</script>
