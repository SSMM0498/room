<template>
  <div :class="embedded ? 'w-full' : 'w-full max-w-6xl mx-auto px-6 pt-6 pb-16'">
    <NuxtLink v-if="!embedded" :to="localePath('/catalog')" class="text-sm text-muted hover:underline flex items-center gap-1 w-fit">
      <Icon name="i-heroicons-arrow-left-20-solid" /> {{ $t('catalog.title') }}
    </NuxtLink>

    <div class="grid gap-8" :class="embedded ? '' : 'lg:grid-cols-[1fr_340px] mt-4'">
      <!-- Main column -->
      <div class="flex flex-col gap-5 min-w-0">
        <!-- Header (preview, title, meta, author). Hidden when the catalog board
             already shows the card's own banner, title and author above it. -->
        <template v-if="!hideHeader">
        <!-- Video / preview -->
        <div class="relative aspect-video rounded-xl overflow-hidden bg-gradient-to-br from-blue-100 to-blue-300 dark:from-gray-900 dark:to-blue-950">
          <img v-if="course.thumbnail" :src="course.thumbnail" :alt="course.title" class="absolute inset-0 w-full h-full object-cover">
          <NuxtLink
            v-if="course.recording"
            :to="watchUrl"
            class="absolute inset-0 flex items-center justify-center group"
          >
            <span class="absolute inset-0 bg-black/10 group-hover:bg-black/30 transition-colors"></span>
            <Icon name="i-ri-play-circle-fill" class="relative size-16 text-white drop-shadow-lg transition-transform group-hover:scale-110" />
          </NuxtLink>
          <div v-else class="absolute inset-0 flex items-center justify-center text-sm text-gray-600 dark:text-gray-300">
            {{ $t('catalog.course.noRecording') }}
          </div>
        </div>

        <!-- Title -->
        <h1 class="text-3xl font-semibold leading-tight">{{ course.title }}</h1>

        <!-- Meta -->
        <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted">
          <span v-if="chaptersCount">{{ $t('catalog.meta.modules', chaptersCount) }}</span>
          <span v-if="chaptersCount && course.duration" class="opacity-50">·</span>
          <span v-if="course.duration">{{ formatDuration(course.duration) }}</span>
          <span class="opacity-50">·</span>
          <span>{{ $t('catalog.meta.students', course.stats.learners) }}</span>
          <DsTag v-if="course.type === 'live'" class="ml-2" color="error" variant="solid">{{ $t('catalog.type.live') }}</DsTag>
          <DsTag v-else-if="course.type === 'cursus'" class="ml-2" color="neutral" variant="solid" icon="i-ri-stack-line">{{ $t('catalog.type.cursus') }}</DsTag>
          <DsTag v-if="course.level" class="ml-auto" color="neutral">{{ $t(`catalog.level.${course.level}`) }}</DsTag>
        </div>

        <!-- Author row -->
        <div class="flex items-center justify-between gap-3 flex-wrap border-y border-default py-4">
          <div class="flex items-center gap-3">
            <NuxtLink :to="localePath(`/profile/${course.author.username}`)">
              <DsAvatar :src="course.author.avatar ?? undefined" :alt="course.author.username" size="md" />
            </NuxtLink>
            <NuxtLink :to="localePath(`/profile/${course.author.username}`)" class="font-medium hover:underline">
              {{ course.author.name || course.author.username }}
            </NuxtLink>
            <DsButton
              v-if="course.author.id !== user?.id"
              :variant="following ? 'soft' : 'outline'"
              color="neutral"
              size="sm"
              :loading="followBusy"
              @click="toggleFollow"
            >
              {{ following ? $t('catalog.profile.unfollow') : $t('catalog.profile.follow') }}
            </DsButton>
          </div>
          <div class="flex items-center gap-1.5">
            <Icon name="i-ri-star-fill" class="text-amber-400" />
            <span class="font-medium">{{ ratingLabel }}</span>
            <span class="text-muted text-sm">({{ $t('catalog.meta.reviews', reviewsTotal) }})</span>
          </div>
        </div>
        </template>

        <!-- Tabs (after the author row) -->
        <DsTabs :items="tabItems" variant="link" class="w-full">
          <template #about>
            <div class="flex flex-col gap-5 pt-4">
              <div class="flex flex-wrap gap-2">
                <CatalogKindTag :kind="course.kind" />
                <DsTag color="neutral" icon="i-ri-cpu-line">{{ $t('catalog.board.uno') }}</DsTag>
                <DsTag v-if="course.language" color="neutral" icon="i-ri-translate-2">{{ $t(`catalog.language.${course.language}`) }}</DsTag>
                <NuxtLink v-for="theme in course.themes" :key="theme.id" :to="localePath(`/catalog/theme/${theme.slug}`)">
                  <DsTag color="primary">{{ themeName(theme, locale) }}</DsTag>
                </NuxtLink>
              </div>
              <div>
                <h2 class="text-xl font-medium mb-2">{{ $t('catalog.tabs.about') }}</h2>
                <p v-if="course.description" class="whitespace-pre-line leading-7">{{ course.description }}</p>
              </div>
              <div v-if="course.prerequisites">
                <h2 class="text-xl font-medium mb-2">{{ $t('catalog.course.prerequisites') }}</h2>
                <p class="whitespace-pre-line leading-7">{{ course.prerequisites }}</p>
              </div>
            </div>
          </template>

          <template #assignment>
            <div class="pt-4">
              <ol v-if="course.checkpoints.length" class="flex flex-col divide-y divide-default rounded-lg border border-default">
                <li v-for="(cp, i) in course.checkpoints" :key="cp.id" class="flex items-center gap-3 px-3 py-2.5">
                  <span class="text-sm text-muted w-6">{{ i + 1 }}</span>
                  <span class="grow">{{ cp.title }}</span>
                  <span class="text-sm text-muted">{{ formatTimestamp(cp.at) }}</span>
                </li>
              </ol>
              <p v-else class="text-muted py-4">{{ $t('catalog.tabs.empty') }}</p>
            </div>
          </template>

          <template #tools>
            <div class="pt-4">
              <p class="text-sm text-muted mb-2">{{ $t('catalog.course.partsHint') }}</p>
              <ul v-if="course.parts.length" class="flex flex-col divide-y divide-default rounded-lg border border-default">
                <li v-for="part in course.parts" :key="part.type" class="flex items-center gap-3 px-3 py-2.5">
                  <span class="grow">{{ part.label }}</span>
                  <span class="text-muted">&times; {{ part.count }}</span>
                </li>
              </ul>
              <p v-else class="text-muted py-4">{{ $t('catalog.tabs.empty') }}</p>
            </div>
          </template>

          <template #review>
            <div class="flex flex-col gap-6 pt-4">
              <div v-if="course.author.id !== user?.id" class="flex flex-wrap items-center gap-3">
                <span class="font-medium">{{ $t('catalog.review.question') }}</span>
                <DsButton :variant="review === true ? 'solid' : 'outline'" color="neutral" icon="i-ri-thumb-up-line" :loading="reviewBusy" @click="setReview(true)">
                  {{ $t('catalog.review.useful') }} ({{ stats.useful }})
                </DsButton>
                <DsButton :variant="review === false ? 'solid' : 'outline'" color="neutral" icon="i-ri-thumb-down-line" :loading="reviewBusy" @click="setReview(false)">
                  {{ $t('catalog.review.notUseful') }} ({{ stats.notUseful }})
                </DsButton>
                <DsButton class="ml-auto" variant="ghost" color="neutral" icon="i-ri-flag-line" @click="startReport()">{{ $t('catalog.report.button') }}</DsButton>
              </div>
              <p v-if="reviewProblem" class="text-sm text-error">{{ reviewProblem }}</p>
              <CatalogComments :course-id="course.id" />
            </div>
          </template>
        </DsTabs>
      </div>

      <!-- Sidebar (hidden when embedded in the catalog board) -->
      <aside v-if="!embedded" class="lg:sticky lg:top-4 h-fit flex flex-col gap-4 rounded-xl border border-default bg-default p-5">
        <h2 class="text-lg font-semibold leading-snug">{{ course.title }}</h2>

        <div class="text-3xl font-bold" :class="course.access === 'premium' ? 'text-amber-500' : 'text-primary'">
          {{ course.access === 'premium' ? $t('catalog.access.premium') : $t('catalog.access.free') }}
        </div>

        <DsButton v-if="course.recording" size="lg" block :icon="resuming ? 'i-ri-play-circle-line' : 'i-ri-play-line'" :to="watchUrl">
          {{ watchLabel }}
        </DsButton>
        <p v-else class="text-sm text-muted">{{ $t('catalog.course.noRecording') }}</p>

        <DsButton v-if="course.canEdit" variant="soft" color="neutral" block icon="i-ri-edit-line" :to="localePath(`/publish?id=${course.id}`)">
          {{ $t('catalog.course.edit') }}
        </DsButton>

        <DsAlert
          v-if="course.previewUntil !== null"
          color="warning"
          icon="i-ri-vip-crown-line"
          :description="course.previewUntil > 0 ? $t('catalog.course.previewOnly', { time: formatTimestamp(course.previewUntil) }) : $t('catalog.course.premiumOnly')"
        />

        <div class="flex flex-col gap-1 text-sm text-muted border-t border-default pt-3">
          <span class="flex items-center gap-2"><Icon name="i-ri-infinity-line" /> {{ course.access === 'premium' ? $t('catalog.meta.lifetime') : $t('catalog.meta.freeAccess') }}</span>
          <span class="flex items-center gap-2"><Icon name="i-ri-group-line" /> {{ $t('catalog.meta.students', course.stats.learners) }}</span>
        </div>

        <div v-if="course.progress" class="flex flex-col gap-1 text-sm">
          <DsProgress :model-value="progressShare" :max="100" />
          <span v-if="resuming" class="text-muted">{{ $t('catalog.course.resumeAt', { time: formatTimestamp(course.progress.position) }) }}</span>
        </div>

        <!-- Modules -->
        <div v-if="chaptersCount" class="border-t border-default pt-3">
          <h3 class="font-semibold mb-2">{{ $t('catalog.course.chapters') }} <span class="text-muted font-normal">{{ modulesDone }}/{{ chaptersCount }}</span></h3>
          <ol class="flex flex-col gap-1">
            <li v-for="(chapter, i) in course.chapters" :key="i" class="flex items-center gap-3 py-1.5">
              <span class="flex items-center justify-center size-6 shrink-0 rounded-full border border-default text-xs text-muted">{{ i + 1 }}</span>
              <span class="grow text-sm leading-tight">{{ chapter.title }}</span>
              <Icon v-if="course.previewUntil !== null && chapter.at >= course.previewUntil" name="i-ri-lock-line" class="text-muted shrink-0" />
              <span class="text-xs text-muted shrink-0">{{ formatTimestamp(chapter.at) }}</span>
            </li>
          </ol>
        </div>

        <p v-if="course.moderation_note" class="text-sm text-warning border-t border-default pt-3">{{ $t('catalog.course.moderationNote') }} {{ course.moderation_note }}</p>
      </aside>
    </div>

    <CatalogReportModal v-model:open="reporting" target-type="course" :target-id="course.id" />
  </div>
</template>

<script setup lang="ts">
import type { CourseDetail } from '#shared/types/school';

const props = defineProps<{ course: CourseDetail; embedded?: boolean; hideHeader?: boolean }>();

const { t, locale } = useI18n();
const localePath = useLocalePath();
const user = useAuthUser();

const tabItems = computed(() => [
  { label: t('catalog.tabs.about'), slot: 'about' as const },
  { label: t('catalog.tabs.assignment'), slot: 'assignment' as const },
  { label: t('catalog.tabs.tools'), slot: 'tools' as const },
  { label: t('catalog.tabs.review'), slot: 'review' as const },
]);

const chaptersCount = computed(() => props.course.chapters.length);

// --- Playback -----------------------------------------------------------------------

const resuming = computed(() => !!props.course.progress && !props.course.progress.completed && props.course.progress.position > 0);
const watchUrl = computed(() => {
  const base = `/arduino?course=${props.course.id}`;
  return resuming.value ? `${base}&t=${props.course.progress!.position}` : base;
});
const watchLabel = computed(() => {
  if (resuming.value) return t('catalog.course.resume');
  return props.course.progress?.completed ? t('catalog.course.watchAgain') : t('catalog.course.watch');
});

const passedCount = computed(() => props.course.checkpoints.filter(c => props.course.progress?.passed.includes(c.id)).length);
const progressShare = computed(() => {
  const c = props.course;
  if (c.progress?.completed) return 100;
  if (c.checkpoints.length) return Math.round((passedCount.value / c.checkpoints.length) * 100);
  return c.duration ? Math.min(100, Math.round((c.progress!.furthest / c.duration) * 100)) : 0;
});
const modulesDone = computed(() => (props.course.progress?.completed ? chaptersCount.value : 0));

// --- Reviews ------------------------------------------------------------------------

const review = ref<boolean | null>(props.course.myReview);
const stats = ref({ useful: props.course.stats.useful, notUseful: props.course.stats.notUseful });
const reviewBusy = ref(false);
const reviewProblem = ref('');

const reviewsTotal = computed(() => stats.value.useful + stats.value.notUseful);
const ratingLabel = computed(() =>
  reviewsTotal.value ? ((stats.value.useful / reviewsTotal.value) * 5).toFixed(1) : t('catalog.meta.new'));

async function setReview(value: boolean) {
  if (!user.value) return navigateTo(localePath('/login'));
  reviewBusy.value = true;
  reviewProblem.value = '';
  try {
    const result = await $fetch<{ myReview: boolean | null; useful: number; notUseful: number }>(
      `/api/courses/${props.course.id}/review`,
      { method: 'PUT', body: { useful: review.value === value ? null : value } },
    );
    review.value = result.myReview;
    stats.value = { useful: result.useful, notUseful: result.notUseful };
  } catch (e) {
    reviewProblem.value = getApiErrorMessage(e, t('catalog.review.failed'));
  } finally {
    reviewBusy.value = false;
  }
}

// --- Follow -------------------------------------------------------------------------

const following = ref(props.course.isFollowing);
const followBusy = ref(false);
async function toggleFollow() {
  if (!user.value) return navigateTo(localePath('/login'));
  followBusy.value = true;
  try {
    await $fetch(`/api/users/${props.course.author.username}/follow`, { method: following.value ? 'DELETE' : 'POST' });
    following.value = !following.value;
  } catch {
    // Ignore: the button simply keeps its state.
  } finally {
    followBusy.value = false;
  }
}

// --- Report -------------------------------------------------------------------------

const reporting = ref(false);
const startReport = () => {
  if (!user.value) return navigateTo(localePath('/login'));
  reporting.value = true;
};
</script>
