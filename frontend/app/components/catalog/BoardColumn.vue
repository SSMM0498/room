<template>
  <!-- One column of the catalog board: a sticky "#title" header with an optional
       "see all" link, then its course cards stacked, scrolling on their own.
       When one of its courses is open, the column widens and shows only that one. -->
  <section :id="id" class="board-col" :class="{ expanded, dimmed }">
    <div v-if="!expanded" class="col-head">
      <h1 class="col-title" :title="title">{{ title }}</h1>
      <DsButton v-if="to" variant="link" :to="to" size="sm" class="shrink-0">
        {{ $t('catalog.sections.seeAll') }}
      </DsButton>
    </div>

    <!-- The columns of paths and montages bring their own cards. -->
    <slot />

    <CatalogBoardCard
      v-for="course in courses"
      v-show="!expanded || course.id === openCourseId"
      :key="course.id"
      :course="course"
      :column-id="id"
    />

    <p v-if="!courses.length && !$slots.default" class="text-sm text-muted">{{ $t('catalog.empty') }}</p>
  </section>
</template>

<script setup lang="ts">
import type { CourseCard } from '#shared/types/school';

const props = withDefaults(defineProps<{
  title: string;
  courses?: CourseCard[];
  /** DOM id, so the header tags can scroll this column into view. */
  id?: string;
  /** Optional "see all" link (e.g. the theme page). */
  to?: string;
}>(), { courses: () => [], id: undefined, to: undefined });

const { openColumnId, openCourseId } = useCatalogBoard();
const expanded = computed(() => !!props.id && openColumnId.value === props.id);
// When a course is open elsewhere, the other columns dim behind an overlay.
const dimmed = computed(() => !!openColumnId.value && openColumnId.value !== props.id);
</script>

<style scoped lang="css">
@reference "tailwindcss";
@variant dark (&:where(.dark, .dark *));

.board-col {
  flex: none;
  position: relative;
  width: clamp(300px, 27.5vw, 440px);
  height: 100%;
  transition: width 0.4s ease;
  @apply flex flex-col items-stretch gap-5 px-4 pt-2 pb-10 border-r border-gray-200 dark:border-gray-800 overflow-y-auto overflow-x-hidden;
}
.board-col.expanded {
  width: 80vw;
}

/* The other columns dim behind a light dark overlay while one course is open. */
.board-col.dimmed::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 35;
  pointer-events: none;
  background: rgba(0, 0, 0, 0.45);
  transition: opacity 0.3s ease;
}

.col-head {
  @apply flex items-center justify-between gap-2 sticky -top-2 z-30 bg-white dark:bg-gray-900 py-3 -mx-4 px-4;
}

.col-title {
  @apply text-3xl font-semibold truncate;
}
.col-title::before {
  content: '#';
  @apply text-blue-600 font-bold mr-0.5;
}

/* Flashes the column for a moment right after the header tag scrolls to it. */
.board-col.highlight::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 40;
  pointer-events: none;
  background: #3b82f6;
  animation: col-blink 0.25s ease-in-out infinite alternate;
}
@keyframes col-blink {
  0% { opacity: 0; }
  50% { opacity: 0.22; }
  100% { opacity: 0; }
}
</style>
