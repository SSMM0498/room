<template>
  <!-- Design-system card used inside the board columns. A pastel header keyed to
       the course theme (date pill, author, title, theme glyph, tags) over a white
       footer with the duration and an action. Clicking it opens the card in place:
       the column widens and the same header is reused (the pill switches to the
       duration and the header starts the course) above the full course page. -->
  <article
    class="board-card group relative w-full shrink-0 rounded-card bg-default dark:bg-elevated shadow-card hover:shadow-card-hover transition overflow-hidden"
    :class="{ premium: course.access === 'premium', 'is-open': expanded, cursus: course.type === 'cursus', 'is-live': course.type === 'live' }"
  >
    <!-- Pastel header, shared by both variants. Compact: opens. Open: plays. -->
    <div
      class="banner"
      :style="{ backgroundColor: ts.bg }"
      role="button"
      tabindex="0"
      :aria-label="expanded ? $t('catalog.course.watch') : course.title"
      @click="onBanner"
      @keydown.enter="onBanner"
      @keydown.space.prevent="onBanner"
    >
      <div class="flex items-center justify-between">
        <DsTag v-if="pillLabel" class="bg-white text-ink" :icon="expanded ? 'i-ri-time-line' : undefined">{{ pillLabel }}</DsTag>

        <div class="flex items-center gap-2 ml-auto">
          <DsTag v-if="!expanded && course.type === 'live'" color="error" variant="solid"><span class="live-dot"></span>{{ $t('catalog.type.live') }}</DsTag>
          <DsTag v-else-if="!expanded && course.type === 'cursus'" variant="solid" class="bg-ink" icon="i-ri-stack-line">{{ $t('catalog.type.cursus') }}</DsTag>
          <CatalogBookmarkButton :course="course" />
          <DsButton
            v-if="expanded"
            icon="i-heroicons-x-mark-20-solid"
            color="neutral"
            variant="solid"
            class="size-9"
            :aria-label="$t('catalog.close')"
            @click.stop="close"
            @keydown.enter.stop
            @keydown.space.stop
          />
        </div>
      </div>

      <div class="flex items-start justify-between gap-3 mt-4">
        <div class="min-w-0">
          <p class="flex items-center gap-2 text-sm font-semibold" :style="{ color: ts.ink }">
            <DsAvatar :src="course.author.avatar ?? undefined" :alt="course.author.username" size="3xs" />
            {{ authorName }}
          </p>
          <component
            :is="expanded ? 'h2' : 'button'"
            type="button"
            class="title mt-1 block text-left text-2xl font-extrabold leading-tight text-ink"
            @click.stop="!expanded && open(course.id, columnId)"
          >{{ course.title }}</component>
        </div>
        <span class="grid place-items-center size-12 rounded-full bg-white shrink-0">
          <Icon :name="ts.icon" class="size-6" :style="{ color: ts.ink }" />
        </span>
      </div>

      <div v-if="!expanded" class="flex flex-wrap gap-2 mt-4">
        <CatalogKindTag :kind="course.kind" />
        <DsTag v-if="course.level" variant="outline" class="text-ink">
          {{ $t(`catalog.level.${course.level}`) }}
        </DsTag>
        <DsTag v-for="theme in course.themes" :key="theme.id" variant="outline" class="text-ink">
          {{ themeName(theme, locale) }}
        </DsTag>
        <DsTag variant="outline" class="text-ink">
          {{ course.access === 'premium' ? $t('catalog.access.premium') : $t('catalog.access.free') }}
        </DsTag>
      </div>
    </div>

    <!-- Compact footer: duration + action that opens the card. -->
    <div v-if="!expanded" class="flex items-center justify-between p-5">
      <div class="min-w-0">
        <p class="text-base font-extrabold">{{ formatDuration(course.duration) }}</p>
        <p class="text-sm text-muted truncate">{{ subtitle }}</p>
      </div>
      <DsButton color="neutral" variant="solid" @click="open(course.id, columnId)">
        {{ $t('catalog.course.details') }}
      </DsButton>
    </div>

    <!-- Open: the full course page, without its own duplicate header. -->
    <div v-else class="detail px-1 pb-2">
      <CatalogCourseView v-if="detail" :course="detail" embedded hide-header />
      <div v-else class="flex items-center justify-center py-24">
        <Icon name="i-ri-loader-4-line" class="size-8 animate-spin text-muted" />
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

const { t, locale } = useI18n();
const localePath = useLocalePath();
const { openCourseId, openColumnId, open, close } = useCatalogBoard();

const firstTheme = computed(() => props.course.themes[0] ?? null);
const ts = computed(() => themeStyle(firstTheme.value ?? props.course.title));
const authorName = computed(() => props.course.author.name || props.course.author.username);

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
  return new Date(iso).toLocaleDateString(locale.value, { day: 'numeric', month: 'short', year: 'numeric' });
});

// The header pill: the publication date when compact, the course duration when open.
const pillLabel = computed(() =>
  expanded.value ? (props.course.duration ? formatDuration(props.course.duration) : '') : dateLabel.value);

const subtitle = computed(() => {
  if (props.course.type === 'cursus') return t('catalog.type.cursus');
  if (props.course.type === 'live') return t('catalog.type.live');
  return t('catalog.meta.students', props.course.stats.learners);
});

// Where "watch" goes once the detail is loaded (resumes if there is progress).
const watchTo = computed(() => {
  const d = detail.value;
  if (!d?.recording) return null;
  const p = d.progress;
  const resumeAt = p && !p.completed && p.position > 0 ? p.position : null;
  return localePath({ path: '/arduino', query: { course: d.id, ...(resumeAt !== null ? { t: resumeAt } : {}) } });
});

// Compact: open the card. Open: start the course from its reused header.
function onBanner() {
  if (!expanded.value) return open(props.course.id, props.columnId);
  if (watchTo.value) return navigateTo(watchTo.value);
}
</script>

<style scoped lang="css">
@reference "tailwindcss";
@variant dark (&:where(.dark, .dark *));

.banner {
  @apply p-5 cursor-pointer;
}
.title {
  @apply hover:underline;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
}
article.is-open .title { @apply cursor-default no-underline hover:no-underline; }

/* Cursus: a stacked-paper look, hinting at a series. */
.board-card.cursus { @apply mr-2; }
.board-card.cursus::before,
.board-card.cursus::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  border-radius: inherit;
  background: inherit;
  box-shadow: var(--shadow-card);
}
.board-card.cursus::before { transform: translate(6px, 6px); opacity: 0.6; }
.board-card.cursus::after { transform: translate(12px, 12px); opacity: 0.35; }

/* Live: a soft red glow. */
.board-card.is-live { animation: live-glow 1.8s ease-in-out infinite alternate; }
@keyframes live-glow {
  from { box-shadow: var(--shadow-card); }
  to { box-shadow: 0 0 16px 2px rgb(239 68 68 / 0.4); }
}
.live-dot {
  @apply inline-block size-2 rounded-full bg-white;
  animation: live-pulse 1.2s ease-in-out infinite;
}
@keyframes live-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.3; }
}

.detail { animation: detail-in 0.35s ease both; }
@keyframes detail-in {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: translateY(0); }
}
</style>
