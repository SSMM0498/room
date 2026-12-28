<template>
  <div class="w-full">
    <CatalogLiveStrip />
    <div class="w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 pb-16 flex flex-col gap-10">
      <DsHeading :title="$t('header.menu.learning')" :subtitle="$t('catalog.learning.subtitle')" />

      <p v-if="error" class="text-error">{{ $t('catalog.error') }}</p>
      <DsSkeleton v-else-if="!data" class="h-72" />
      <template v-else>
        <section class="flex flex-col gap-4">
          <DsHeading :level="2" :title="$t('catalog.learning.started')" />
          <CatalogIdeas v-if="!data.started.length" about="courses" icon="i-ri-play-circle-line" :text="$t('catalog.learning.noneStarted')">
            <DsButton :to="localePath('/catalog')">{{ $t('catalog.learning.browse') }}</DsButton>
          </CatalogIdeas>
          <div v-else :class="GRID">
            <CatalogCourseCardDS v-for="course in data.started" :key="course.id" :course="course">
              <DsProgress :model-value="share(course)" :max="100" />
              <DsButton block icon="i-ri-play-circle-line" :to="resumeUrl(course)">{{ $t('catalog.course.resume') }}</DsButton>
            </CatalogCourseCardDS>
          </div>
        </section>

        <section v-if="data.paths?.length" class="flex flex-col gap-4" data-testid="learning-paths">
          <DsHeading :level="2" :title="$t('catalog.learning.paths')" />
          <div :class="GRID">
            <div v-for="path in data.paths" :key="path.id" class="flex flex-col gap-3">
              <CatalogPathCard :path="path" />
              <DsProgress :model-value="path.done" :max="path.total || 1" />
              <p class="text-sm text-muted">{{ $t('catalog.paths.progress', { done: path.done, total: path.total }) }}</p>
            </div>
          </div>
        </section>
      </template>

      <section class="flex flex-col gap-4" data-testid="learning-authors">
        <DsHeading :level="2" :title="$t('catalog.learning.authors')" />
        <DsSkeleton v-if="!authors" class="h-20" />
        <CatalogIdeas v-else-if="!authors.length" about="authors" icon="i-ri-user-follow-line" :text="$t('catalog.learning.noAuthors')" />
        <ul v-else class="grid gap-3 grid-cols-[repeat(auto-fill,minmax(240px,1fr))]">
          <li v-for="author in authors" :key="author.id" class="relative flex items-center gap-3 rounded-card bg-default dark:bg-elevated shadow-card hover:shadow-card-hover transition p-4">
            <DsAvatar :face="author.face" :alt="author.username" size="md" />
            <span class="min-w-0">
              <NuxtLink :to="localePath(`/profile/${author.username}`)" class="block font-bold truncate after:absolute after:inset-0">{{ author.name || author.username }}</NuxtLink>
              <span class="block text-sm text-muted truncate">@{{ author.username }}</span>
            </span>
          </li>
        </ul>
      </section>

      <section v-if="bookmarks.length" class="flex flex-col gap-4">
        <DsHeading :level="2" :title="$t('catalog.learning.saved')" />
        <div :class="GRID"><CatalogCourseCardDS v-for="course in bookmarks" :key="course.id" :course="course" /></div>
      </section>

      <section v-if="data?.completed.length" class="flex flex-col gap-4">
        <DsHeading :level="2" :title="$t('catalog.learning.completed')" />
        <div :class="GRID">
          <CatalogCourseCardDS v-for="course in data.completed" :key="course.id" :course="course">
            <DsTag color="success" icon="i-heroicons-check-20-solid" class="w-fit">{{ $t('catalog.course.completed') }}</DsTag>
          </CatalogCourseCardDS>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { CourseCard, CourseProgress, FollowedPath, PublicUser } from '#shared/types/school';

type Started = CourseCard & { progress: CourseProgress };
const GRID = 'grid gap-5 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]';

const { t } = useI18n();
const localePath = useLocalePath();
definePageMeta({ middleware: 'auth' });
useHead({ title: () => t('header.menu.learning') });

const { data, error } = await useFetch<{ started: Started[]; completed: Started[]; paths?: FollowedPath[] }>('/api/me/courses', { server: false });
const { data: authors } = await useFetch<PublicUser[]>('/api/me/following', { server: false });

const { courses: bookmarks, load: loadBookmarks } = useBookmarks();
onMounted(() => { void loadBookmarks(); });

const share = (c: Started) => (c.duration ? Math.min(100, Math.round((c.progress.furthest / c.duration) * 100)) : 0);
const resumeUrl = (c: Started) =>
  localePath({ path: workshopPath(c.workshop), query: { course: c.id, ...(c.progress.position > 0 ? { t: c.progress.position } : {}) } });
</script>
