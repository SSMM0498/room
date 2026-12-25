<template>
  <!-- Compact: a tall image banner (play icon on hover, Free/Premium ribbon,
       author and date), then themes, title and description. Clicking the card
       opens it: the column widens to ~80% and the card shows the full course
       page (the same component the /catalog/course/:slug page renders). -->
  <article
    class="board-card relative w-full"
    :class="{ premium: course.access === 'premium', 'is-open': expanded, cursus: course.type === 'cursus', 'is-live': course.type === 'live' }"
  >
    <!-- Compact card -->
    <template v-if="!expanded">
      <div
        class="banner group"
        role="button"
        tabindex="0"
        :aria-label="course.title"
        @click="open(course.id, columnId)"
        @keydown.enter="open(course.id, columnId)"
        @keydown.space.prevent="open(course.id, columnId)"
      >
        <img v-if="course.thumbnail" :src="course.thumbnail" :alt="course.title" class="cover" loading="lazy" />
        <div class="cover-fade"></div>
        <UIcon name="i-ri-play-circle-line" class="play" />

        <UBadge
          class="absolute top-3 right-3 z-20"
          :color="course.kind === 'course' ? 'primary' : 'neutral'"
          variant="solid"
          size="sm"
        >
          {{ course.kind === 'course' ? $t('catalog.shelves.official') : $t('catalog.shelves.community') }}
        </UBadge>

        <UAvatar
          :src="course.author.avatar ?? undefined"
          :alt="course.author.username"
          size="sm"
          class="absolute left-3 bottom-3 z-20 ring-2 ring-white dark:ring-gray-900"
        />

        <UBadge v-if="course.type === 'live'" class="absolute top-3 left-3 z-20 live-badge" color="error" variant="solid" size="sm">
          <span class="live-dot"></span>{{ $t('catalog.type.live') }}
        </UBadge>
        <UBadge v-else-if="course.type === 'cursus'" class="absolute top-3 left-3 z-20" color="neutral" variant="solid" size="sm" icon="i-ri-stack-line">
          {{ $t('catalog.type.cursus') }}
        </UBadge>

        <div class="date">{{ dateLabel }}</div>
        <div class="ribbon">{{ course.access === 'premium' ? $t('catalog.access.premium') : $t('catalog.access.free') }}</div>
      </div>

      <div v-if="course.themes.length || course.level" class="tags">
        <UBadge v-if="course.level" class="tag" color="neutral" variant="subtle" size="sm">
          {{ $t(`catalog.level.${course.level}`) }}
        </UBadge>
        <UBadge v-for="theme in course.themes" :key="theme.id" class="tag" color="neutral" variant="subtle" size="sm">
          {{ themeName(theme, locale) }}
        </UBadge>
      </div>
      <button type="button" class="title" @click="open(course.id, columnId)">{{ course.title }}</button>
      <p v-if="course.description" class="desc">{{ course.description }}</p>
    </template>

    <!-- Expanded: the full course page -->
    <div v-else class="detail">
      <div class="flex justify-end mb-1">
        <UButton
          icon="i-heroicons-x-mark-20-solid"
          size="sm"
          color="neutral"
          variant="ghost"
          :aria-label="$t('catalog.close')"
          @click="close"
        />
      </div>
      <CatalogCourseView v-if="detail" :course="detail" embedded />
      <div v-else class="flex items-center justify-center py-24">
        <UIcon name="i-ri-loader-4-line" class="size-8 animate-spin text-muted" />
      </div>
    </div>
  </article>
</template>

<script setup lang="ts">
import type { CourseCard, CourseDetail } from '#shared/types/school';

const props = defineProps<{
  course: CourseCard;
  /** The id of the column this card lives in, so opening can widen it. */
  columnId?: string;
}>();

const { locale } = useI18n();
const { openCourseId, openColumnId, open, close } = useCatalogBoard();

// Scoped to this column: a course may also sit in Featured/Latest, and only the
// instance in the opened column should expand.
const expanded = computed(() =>
  openCourseId.value === props.course.id && (openColumnId.value ?? null) === (props.columnId ?? null));

// The board only carries the card summary; fetch the full detail when opened.
const detail = ref<CourseDetail | null>(null);
const detailLoading = ref(false);
watch(expanded, async (isOpen) => {
  if (!isOpen || detail.value || detailLoading.value) return;
  detailLoading.value = true;
  try {
    detail.value = await $fetch<CourseDetail>(`/api/courses/slug/${props.course.slug}`);
  } catch {
    // Leave detail null: the spinner stays until the user closes it.
  } finally {
    detailLoading.value = false;
  }
}, { immediate: true });

const dateLabel = computed(() => {
  const iso = props.course.published_at ?? props.course.created;
  if (!iso) return '';
  return new Date(iso).toLocaleDateString(locale.value, { month: 'short', year: 'numeric' });
});
</script>

<style scoped lang="css">
@reference "tailwindcss";
@variant dark (&:where(.dark, .dark *));

.banner {
  @apply relative flex items-center justify-center w-full overflow-hidden rounded-[7.5px] shadow-lg shadow-blue-500/20 mb-5 cursor-pointer;
  height: clamp(300px, 22vw, 350px);
  transition: height 0.35s ease;
  @apply bg-gradient-to-br from-blue-100 to-blue-300 dark:from-gray-900 dark:to-blue-950;
}

.banner .cover {
  @apply absolute inset-0 w-full h-full object-cover z-0;
}

/* Darkens the banner on hover so the play button reads over any cover. */
.banner .cover-fade {
  @apply absolute inset-0 z-10 transition-colors duration-150 bg-transparent;
}
.banner:hover .cover-fade {
  @apply bg-black/40;
}

.banner .play {
  @apply absolute z-20 size-12 text-white opacity-0 transition-all duration-150;
  transform: scale(0.6);
}
.banner:hover .play {
  @apply opacity-100;
  transform: scale(1.2);
}

.banner:hover {
  @apply ring-2 ring-blue-400;
}

/* Cursus: a stacked-paper look behind the banner, hinting at a series. */
.board-card.cursus .banner {
  box-shadow: 8px 7px 0 -1px rgb(0 0 0 / 0.08), 16px 15px 0 -2px rgb(0 0 0 / 0.06);
}
.dark .board-card.cursus .banner {
  box-shadow: 8px 7px 0 -1px rgb(255 255 255 / 0.1), 16px 15px 0 -2px rgb(255 255 255 / 0.06);
}
.board-card.cursus {
  @apply pr-3;
}

/* Live: a soft red glow around the banner. */
.board-card.is-live .banner {
  animation: live-glow 1.6s ease-in-out infinite alternate;
}
@keyframes live-glow {
  from { box-shadow: 0 0 0 0 rgb(239 68 68 / 0); }
  to { box-shadow: 0 0 14px 2px rgb(239 68 68 / 0.45); }
}
.live-dot {
  @apply inline-block size-2 rounded-full bg-white mr-1;
  animation: live-pulse 1.2s ease-in-out infinite;
}
@keyframes live-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.3; }
}

.banner .date {
  @apply absolute z-20 right-3 bottom-3 text-[0.75rem] px-2 py-1 rounded-2xl bg-white text-gray-950 dark:bg-gray-900 dark:text-white;
}

/* The corner ribbon, hidden until the banner is hovered. */
.banner .ribbon {
  --f: 10px;
  --r: 10px;
  --t: 10px;
  position: absolute;
  z-index: 20;
  pointer-events: none;
  inset: var(--t) auto auto calc(-1 * var(--f));
  padding: 0 calc(10px + var(--r)) var(--f) 10px;
  clip-path: polygon(100% 0, 0 0, 0 calc(100% - var(--f)), var(--f) 100%, var(--f) calc(100% - var(--f)), 100% calc(100% - var(--f)), calc(100% - var(--r)) calc(50% - var(--f) / 2));
  box-shadow: 0 calc(-1 * var(--f)) 0 inset #2c2c2c55;
  @apply bg-blue-500 text-white font-semibold flex items-center justify-end text-sm;
  transform: translateY(-150%) rotate(-5deg);
  opacity: 0;
  transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.2s ease-out;
}
.board-card.premium .banner .ribbon {
  @apply bg-amber-500;
}
.banner:hover .ribbon {
  transform: translateY(0) translate(-2px) rotate(0);
  opacity: 1;
}

.tags {
  @apply flex flex-wrap gap-1 mb-2;
}

.title {
  @apply block text-left text-2xl font-medium mb-2 hover:underline cursor-pointer;
}

.desc {
  @apply text-base leading-6 text-gray-500 dark:text-gray-400 m-0;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
}

/* The detail panel fades in as the column widens. */
.detail {
  animation: detail-in 0.35s ease both;
}
@keyframes detail-in {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: translateY(0); }
}
</style>
