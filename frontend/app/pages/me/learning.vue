<template>
  <div class="w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 pb-16">
    <DsHeading class="mb-6" :title="$t('header.menu.learning')" :subtitle="$t('catalog.learning.subtitle')" />

    <div class="flex flex-col md:flex-row md:items-start gap-8">
      <DsTabs v-model="tab" :items="tabs" :content="false" orientation="vertical" class="hidden md:flex w-56 shrink-0" data-testid="learning-tabs" />
      <DsSelect v-model="tab" :items="tabs" class="md:hidden w-full" :aria-label="$t('header.menu.learning')" />

      <section class="flex-1 min-w-0 w-full flex flex-col gap-5" :data-testid="`learning-${tab}`">
        <DsHeading :level="2" :title="tabs.find(one => one.value === tab)!.label" :subtitle="tab === 'resume' ? $t('catalog.learning.resumeText') : undefined" />

        <template v-if="tab === 'authors'">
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
        </template>

        <template v-else-if="tab === 'saved'">
          <div v-if="bookmarks.length" :class="GRID"><CatalogCourseCardDS v-for="course in bookmarks" :key="course.id" :course="course" /></div>
          <CatalogIdeas v-else about="courses" icon="i-ri-bookmark-line" :text="$t('catalog.learning.noneSaved')">
            <DsButton :to="localePath('/catalog')">{{ $t('catalog.learning.browse') }}</DsButton>
          </CatalogIdeas>
        </template>

        <p v-else-if="error" class="text-error">{{ $t('catalog.error') }}</p>
        <DsSkeleton v-else-if="!data" class="h-72" />

        <template v-else-if="tab === 'resume'">
          <CatalogResumeCard v-if="last" :course="last" />
          <template v-if="lives.length">
            <h3 class="text-lg font-bold" :class="{ 'mt-3': last }">{{ $t('catalog.live.title') }}</h3>
            <div :class="GRID" data-testid="learning-lives"><CatalogLiveCard v-for="live in lives" :key="live.id" :live="live" /></div>
          </template>
          <CatalogIdeas v-if="!last" about="courses" icon="i-ri-play-circle-line" :text="$t('catalog.learning.noneStarted')">
            <DsButton :to="localePath('/catalog')">{{ $t('catalog.learning.browse') }}</DsButton>
          </CatalogIdeas>
          <template v-if="others.length">
            <h3 class="text-lg font-bold mt-3">{{ $t('catalog.learning.also') }}</h3>
            <div :class="GRID">
              <CatalogCourseCardDS v-for="course in others" :key="course.id" :course="course" :progress="course.progress?.furthest" :progress-max="course.duration">
                <DsButton block icon="i-ri-play-circle-line" :to="resumeUrl(course)">{{ $t(course.progress ? 'catalog.course.resume' : 'catalog.learning.start') }}</DsButton>
              </CatalogCourseCardDS>
            </div>
          </template>
        </template>

        <template v-else-if="tab === 'paths'">
          <div v-if="data.paths.length" :class="GRID">
            <div v-for="path in data.paths" :key="path.id" class="flex flex-col gap-3">
              <CatalogPathCard :path="path" :progress="path.done" :progress-max="path.total || 1" />
              <p class="text-sm text-muted">{{ $t('catalog.paths.progress', { done: path.done, total: path.total }) }}</p>
            </div>
          </div>
          <CatalogIdeas v-else about="courses" icon="i-ri-route-line" :text="$t('catalog.learning.nonePaths')">
            <DsButton :to="localePath('/catalog')">{{ $t('catalog.learning.browse') }}</DsButton>
          </CatalogIdeas>
        </template>

        <template v-else>
          <div v-if="data.completed.length" :class="GRID">
            <CatalogCourseCardDS v-for="course in data.completed" :key="course.id" :course="course">
              <DsTag color="success" icon="i-heroicons-check-20-solid" class="w-fit">{{ $t('catalog.course.completed') }}</DsTag>
            </CatalogCourseCardDS>
          </div>
          <CatalogIdeas v-else about="courses" icon="i-ri-checkbox-circle-line" :text="$t('catalog.learning.noneCompleted')">
            <DsButton :to="localePath('/catalog')">{{ $t('catalog.learning.browse') }}</DsButton>
          </CatalogIdeas>
        </template>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { Learning, PublicUser } from '#shared/types/school';

const GRID = 'grid gap-5 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]';

const { t } = useI18n();
const localePath = useLocalePath();
const route = useRoute();
const router = useRouter();
const resumeUrl = useResumeUrl();
definePageMeta({ middleware: 'auth' });
useHead({ title: () => t('header.menu.learning') });

const tabs = computed(() => [
  { value: 'resume', label: t('catalog.learning.resume'), icon: 'i-lucide-circle-play' },
  { value: 'paths', label: t('catalog.learning.paths'), icon: 'i-lucide-route' },
  { value: 'saved', label: t('catalog.learning.saved'), icon: 'i-lucide-bookmark' },
  { value: 'completed', label: t('catalog.learning.completed'), icon: 'i-lucide-circle-check' },
  { value: 'authors', label: t('catalog.learning.authors'), icon: 'i-lucide-users' },
]);
// The tab lives in the URL: coming back from a course lands on the same one.
const tab = computed({
  get: () => tabs.value.find(one => one.value === route.query.tab)?.value ?? 'resume',
  set: (value: string) => { void router.replace({ query: value === 'resume' ? {} : { tab: value } }); },
});

// Those in progress, then those announced by oneself and by the authors one follows.
const { lives } = useOpenLives();
const { data, error } = await useFetch<Learning>('/api/me/courses', { server: false });
const { data: authors } = await useFetch<PublicUser[]>('/api/me/following', { server: false });
const last = computed(() => data.value?.resume?.[0]);
const others = computed(() => data.value?.resume?.slice(1) ?? []);

const { courses: bookmarks, load: loadBookmarks } = useBookmarks();
onMounted(() => { void loadBookmarks(); });
</script>
