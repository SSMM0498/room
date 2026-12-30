<template>
  <!-- The end of the door "Learn": the path to begin with, and the way into its first course. -->
  <section class="grid gap-8 md:grid-cols-2 md:gap-12 items-center">
    <div class="flex flex-col gap-6">
      <div class="flex flex-col gap-2">
        <h1 ref="heading" tabindex="-1" class="font-semibold text-muted outline-none">{{ $t(status === 'success' && !advice ? 'welcome.advice.none_title' : 'welcome.advice.title') }}</h1>
        <h2 v-if="advice" class="text-3xl md:text-4xl font-extrabold tracking-tight leading-tight text-balance" data-testid="welcome-path">{{ advice.path.title }}</h2>
      </div>

      <DsAlert v-if="status === 'error'" color="warning" icon="i-ri-error-warning-line" :title="$t('welcome.advice.failed')">
        <template #description><DsButton size="sm" variant="outline" color="neutral" class="mt-2" @click="refresh()">{{ $t('welcome.advice.retry') }}</DsButton></template>
      </DsAlert>
      <DsSkeleton v-else-if="status !== 'success'" class="h-56" />

      <template v-else-if="advice">
        <div class="flex flex-col gap-1">
          <p class="text-lg" data-testid="welcome-reason">{{ $t(`welcome.advice.${advice.reason}`, { title: advice.then?.title ?? '' }) }}</p>
          <p v-if="otherLanguage" class="text-sm text-muted">{{ $t(`welcome.advice.language.${otherLanguage}`) }}</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <DsTag color="neutral">{{ $t('catalog.paths.count', advice.path.courseCount) }}</DsTag>
          <DsTag v-if="advice.path.level" color="neutral">{{ $t(`catalog.level.${advice.path.level}`) }}</DsTag>
          <DsTag color="neutral">{{ $t(`catalog.access.${advice.path.access}`) }}</DsTag>
          <DsTag v-if="advice.path.inOrder" color="neutral">{{ $t('catalog.paths.inOrder') }}</DsTag>
        </div>
        <div class="flex flex-wrap gap-3">
          <DsButton v-if="firstCourse" size="lg" :to="firstCourse" data-testid="welcome-start">{{ $t('welcome.advice.start_course') }}</DsButton>
          <DsButton size="lg" :variant="firstCourse ? 'outline' : 'solid'" :color="firstCourse ? 'neutral' : 'primary'" :to="localePath(`/catalog/path/${advice.path.slug}`)">{{ $t('welcome.advice.see_path') }}</DsButton>
        </div>
        <NuxtLink
          v-if="advice.then" :to="localePath(`/catalog/path/${advice.then.slug}`)" data-testid="welcome-then"
          class="flex flex-col rounded-2xl bg-elevated px-5 py-3.5 transition hover:bg-accented outline-none focus-visible:ring-3 focus-visible:ring-primary/35"
        >
          <span class="text-sm font-semibold text-muted">{{ $t('welcome.advice.then') }}</span><span class="font-bold">{{ advice.then.title }}</span>
        </NuxtLink>
      </template>

      <template v-else>
        <p class="text-lg">{{ $t('welcome.advice.none') }}</p>
        <DsButton size="lg" class="self-start" :to="localePath('/catalog')">{{ $t('welcome.advice.catalog') }}</DsButton>
      </template>
    </div>
    <WelcomeArt scene="advice" :face="face" :stages="advice?.path.courseCount" class="w-full rounded-card" />
  </section>
</template>

<script setup lang="ts">
import type { Face, PathCard, PathDetail } from '#shared/types/school';
import type { WelcomeLevel, WelcomeSubject } from '~/utils/welcome';

const { subject, level } = defineProps<{ subject: WelcomeSubject; level: WelcomeLevel; face: Face }>();
const { locale } = useI18n();
const localePath = useLocalePath();

const { data, status, refresh } = useAsyncData(`welcome-${subject}-${level}`, async () => {
  const advice = advisePath(await $fetch<PathCard[]>('/api/paths'), subject, level);
  // Without its details the path is still advised: only the way straight into the first course is missing.
  const detail = advice && await $fetch<PathDetail>(`/api/paths/${advice.path.slug}`).catch(() => null);
  return { advice, courses: detail?.courses ?? [] };
}, { lazy: true });

const advice = computed(() => data.value?.advice ?? null);
const course = computed(() => data.value?.courses.find(one => !one.completed && !one.lockedBy) ?? null);
const firstCourse = computed(() => (course.value?.duration ? localePath({ path: workshopPath(course.value.workshop), query: { course: course.value.id } }) : null));
/** Said only when the courses are not in the language of the site. */
const otherLanguage = computed(() => (course.value?.language && course.value.language !== locale.value ? course.value.language : null));

const heading = useTemplateRef<HTMLElement>('heading');
onMounted(() => heading.value?.focus());
</script>
