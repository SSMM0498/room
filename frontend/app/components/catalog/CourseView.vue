<template>
  <!-- In an open card of the catalog board (embedded) only the tabs: the card
       brings its own header. As a page: a banner over the whole width, then the rest. -->
  <div class="w-full">
    <article>
      <CatalogBanner v-if="!embedded" :title="course.title" :themes="course.themes" :color="course.color">
        <template #label>
          <DsTag v-if="course.duration" class="bg-white text-ink" icon="i-ri-time-line">{{ formatDuration(course.duration) }}</DsTag>
          <DsTag v-if="course.type === 'live'" class="bg-white text-ink" icon="i-ri-replay-line">{{ $t('catalog.type.live') }}</DsTag>
        </template>
        <template #actions><CatalogBookmarkButton :course="course" /></template>
        <template #author>
          <NuxtLink :to="localePath(`/profile/${course.author.username}`)" class="flex items-center gap-2 hover:underline">
            <DsAvatar :face="course.author.face" :alt="course.author.username" size="3xs" />
            {{ course.author.name || course.author.username }}
          </NuxtLink>
        </template>
        <template #tags>
          <CatalogKindTag :kind="course.kind" />
          <DsTag v-if="course.level" variant="outline" class="text-ink">{{ $t(`catalog.level.${course.level}`) }}</DsTag>
          <NuxtLink v-for="theme in course.themes" :key="theme.id" :to="localePath(`/catalog/theme/${theme.slug}`)">
            <DsTag variant="outline" class="text-ink">{{ themeName(theme, locale) }}</DsTag>
          </NuxtLink>
          <DsTag variant="outline" class="text-ink">{{ $t(`catalog.access.${course.access}`) }}</DsTag>
        </template>
        <CatalogWatchButton :course="course" />
      </CatalogBanner>

      <div :class="embedded ? '' : 'w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 pb-16 grid gap-10 lg:grid-cols-[1fr_300px]'">
      <!-- Main column -->
      <div class="flex flex-col gap-5 min-w-0">
        <div v-if="!embedded" class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <span class="flex items-center gap-1.5">
            <Icon name="i-ri-star-fill" class="text-amber-400" />
            <span class="font-semibold">{{ ratingLabel }}</span>
            <span class="text-muted">({{ $t('catalog.meta.reviews', reviewsTotal) }})</span>
          </span>
          <span class="flex items-center gap-1.5 text-muted"><Icon name="i-ri-group-line" /> {{ $t('catalog.meta.students', course.stats.learners) }}</span>
          <DsButton
            v-if="course.author.id !== user?.id" class="ml-auto" size="sm" color="neutral"
            :variant="following ? 'soft' : 'outline'" :loading="followBusy" @click="toggleFollow"
          >
            {{ following ? $t('catalog.profile.unfollow') : $t('catalog.profile.follow') }}
          </DsButton>
        </div>

        <!-- Tabs (after the author row) -->
        <DsTabs :items="tabItems" variant="link" class="w-full">
          <template #about>
            <div class="flex flex-col gap-5 pt-4">
              <div class="flex flex-wrap gap-2">
                <CatalogKindTag v-if="embedded" :kind="course.kind" />
                <DsTag color="neutral" icon="i-ri-cpu-line">{{ $t('catalog.board.uno') }}</DsTag>
                <DsTag v-if="course.language" color="neutral" icon="i-ri-translate-2">{{ $t(`catalog.language.${course.language}`) }}</DsTag>
                <template v-if="embedded">
                  <NuxtLink v-for="theme in course.themes" :key="theme.id" :to="localePath(`/catalog/theme/${theme.slug}`)">
                    <DsTag color="primary">{{ themeName(theme, locale) }}</DsTag>
                  </NuxtLink>
                </template>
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

          <template #tools>
            <!-- A 3D course is made of shapes: nothing to buy. -->
            <div v-if="course.workshop === 'design'" class="pt-4">
              <p class="text-sm text-muted mb-2">{{ $t('catalog.course.shapesHint') }}</p>
              <ul v-if="course.parts.length" class="flex flex-wrap gap-2">
                <li v-for="part in course.parts" :key="part.type"><DsTag color="neutral">{{ part.count }} × {{ $t(`community.shapes.${part.type}`) }}</DsTag></li>
              </ul>
              <p v-else class="text-muted py-4">{{ $t('catalog.tabs.empty') }}</p>
            </div>
            <div v-else class="pt-4">
              <p class="text-sm text-muted mb-2">{{ $t('catalog.course.partsHint') }}</p>
              <ShopCourseParts v-if="course.parts.length" :parts="course.parts" />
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

      <!-- Beside the tabs, on the page only -->
      <aside v-if="!embedded" class="flex flex-col gap-5 h-fit">
        <DsButton v-if="course.canEdit" variant="soft" color="neutral" block icon="i-ri-edit-line" :to="localePath(`/publish?id=${course.id}`)">
          {{ $t('catalog.course.edit') }}
        </DsButton>

        <DsAlert
          v-if="course.previewUntil !== null"
          color="warning"
          icon="i-ri-vip-crown-line"
          :description="course.previewUntil > 0 ? $t('catalog.course.previewOnly', { time: formatTimestamp(course.previewUntil) }) : $t('catalog.course.premiumOnly')"
        />

        <div v-if="course.progress" class="flex flex-col gap-2 text-sm">
          <DsProgress :model-value="progressShare" :max="100" />
          <span v-if="resuming" class="text-muted">{{ $t('catalog.course.resumeAt', { time: formatTimestamp(course.progress.position) }) }}</span>
        </div>

        <div v-if="chaptersCount">
          <h2 class="font-semibold mb-2">{{ $t('catalog.course.chapters') }} <span class="text-muted font-normal">{{ modulesDone }}/{{ chaptersCount }}</span></h2>
          <ol class="flex flex-col gap-1">
            <li v-for="(chapter, i) in course.chapters" :key="i" class="flex items-center gap-3 py-1.5">
              <span class="grid place-items-center size-7 shrink-0 rounded-full bg-elevated dark:bg-accented text-xs font-semibold">{{ i + 1 }}</span>
              <span class="grow text-sm leading-tight">{{ chapter.title }}</span>
              <Icon v-if="course.previewUntil !== null && chapter.at >= course.previewUntil" name="i-ri-lock-line" class="text-muted shrink-0" />
              <span class="text-xs text-muted shrink-0">{{ formatTimestamp(chapter.at) }}</span>
            </li>
          </ol>
        </div>

        <p class="flex items-center gap-2 text-sm text-muted">
          <Icon name="i-ri-infinity-line" /> {{ course.access === 'premium' ? $t('catalog.meta.lifetime') : $t('catalog.meta.freeAccess') }}
        </p>
        <p v-if="course.moderation_note" class="text-sm text-warning-ink">{{ $t('catalog.course.moderationNote') }} {{ course.moderation_note }}</p>
      </aside>
      </div>
    </article>

    <CatalogReportModal v-model:open="reporting" target-type="course" :target-id="course.id" />
  </div>
</template>

<script setup lang="ts">
import type { CourseDetail } from '#shared/types/school';

const props = defineProps<{ course: CourseDetail; embedded?: boolean }>();

const { t, locale } = useI18n();
const localePath = useLocalePath();
const user = useAuthUser();

const tabItems = computed(() => [
  { label: t('catalog.tabs.about'), slot: 'about' as const },
  { label: t('catalog.tabs.tools'), slot: 'tools' as const },
  { label: t('catalog.tabs.review'), slot: 'review' as const },
]);

const chaptersCount = computed(() => props.course.chapters.length);

// --- Playback -----------------------------------------------------------------------

const { resuming } = useCourseWatch(() => props.course);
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
