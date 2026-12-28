<template>
  <!-- The end of a published course: completed, or the exercises that keep it from being so. -->
  <div
    v-if="!closed"
    class="absolute inset-x-2 top-2 lg:left-auto lg:right-3 lg:top-3 z-40 lg:w-96 max-h-[calc(100%-1.5rem)] overflow-y-auto rounded-card border bg-default shadow-pop text-xs"
    :class="done ? 'border-green-300 dark:border-green-800' : 'border-sky-300 dark:border-sky-800'"
    role="status"
    data-testid="course-end"
  >
    <div class="px-4 py-3 border-b border-gray-200 dark:border-gray-800 flex items-center gap-2">
      <Icon
        :name="done ? 'i-heroicons-check-circle' : 'i-heroicons-flag'"
        class="size-5 shrink-0" :class="done ? 'text-green-600' : 'text-sky-600'"
      />
      <h3 class="font-semibold text-sm flex-1">{{ done ? $t('courseEnd.done') : $t('courseEnd.reached') }}</h3>
      <DsButton size="xs" variant="ghost" color="neutral" icon="i-heroicons-x-mark" :aria-label="$t('courseEnd.close')" @click="closed = true" />
    </div>

    <div class="px-4 py-3 space-y-3">
      <p v-if="done" class="text-gray-700 dark:text-gray-300">{{ !end.signedIn ? $t('courseEnd.doneSignedOut') : end.path ? $t('courseEnd.doneTextPath') : $t('courseEnd.doneText') }}</p>
      <template v-else>
        <p class="text-gray-700 dark:text-gray-300">{{ $t('courseEnd.left', end.left.length) }}</p>
        <ul class="space-y-1.5">
          <li v-for="exercise in end.left" :key="exercise.id">
            <button
              type="button"
              class="w-full flex items-center gap-2 px-2 py-1.5 rounded border border-gray-200 dark:border-gray-700 text-left hover:bg-gray-50 dark:hover:bg-gray-800"
              data-testid="course-end-exercise"
              @click="emit('exercise', exercise.t)"
            >
              <span class="flex-1 font-medium">{{ exercise.title }}</span>
              <DsTag color="neutral">{{ exercise.state === 'skipped' ? $t('courseEnd.skipped') : $t('courseEnd.todo') }}</DsTag>
            </button>
          </li>
        </ul>
        <p v-if="watchOnly" class="text-gray-500">{{ $t('courseEnd.small') }}</p>
        <p v-if="!end.signedIn" class="text-gray-500">{{ $t('courseEnd.doneSignedOut') }}</p>
      </template>
    </div>

    <!-- What comes next: the following course of the path, or others of the same theme. -->
    <div class="px-4 py-3 border-t border-gray-200 dark:border-gray-800 space-y-3">
      <p v-if="end.next" class="text-gray-700 dark:text-gray-300">
        {{ $t('courseEnd.nextIs') }} <span class="font-semibold text-default" data-testid="course-end-next-title">{{ end.next.title }}</span>
        <span v-if="nextLocked" class="flex items-center gap-1.5 mt-1 text-gray-500" data-testid="course-end-locked">
          <Icon name="i-ri-lock-line" class="size-4 shrink-0" />{{ end.signedIn ? $t('courseEnd.nextLocked') : $t('courseEnd.nextSignIn') }}
        </span>
      </p>
      <div v-if="end.suggestions.length" class="space-y-1.5">
        <h4 class="font-semibold">{{ $t('courseEnd.goOn') }}</h4>
        <ul class="space-y-1.5">
          <li v-for="suggestion in end.suggestions" :key="suggestion.id">
            <button
              type="button"
              class="w-full flex items-center gap-2 px-2 py-1.5 rounded border border-gray-200 dark:border-gray-700 text-left hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-60"
              :disabled="!!launching"
              data-testid="course-end-suggestion"
              @click="launch(suggestion)"
            >
              <Icon :name="workshopIcon(suggestion.workshop)" class="size-4 shrink-0 text-muted" />
              <span class="flex-1 font-medium">{{ suggestion.title }}</span>
              <span v-if="suggestion.duration" class="text-muted">{{ formatDuration(suggestion.duration) }}</span>
              <Icon name="i-ri-play-line" class="size-4 shrink-0 text-primary" />
            </button>
          </li>
        </ul>
      </div>
      <div class="flex flex-wrap gap-2">
        <DsButton v-if="end.next && !nextLocked" size="xs" icon="i-ri-play-line" :loading="launching === end.next.id" data-testid="course-end-next" @click="launch(end.next)">
          {{ $t('courseEnd.next') }}
        </DsButton>
        <DsButton
          v-if="end.path" size="xs" icon="i-ri-route-line" :variant="end.next && !nextLocked ? 'soft' : 'solid'" :color="end.next && !nextLocked ? 'neutral' : 'primary'"
          :to="localePath(`/catalog/path/${end.path.slug}`)" data-testid="course-end-path">
          {{ $t('courseEnd.path') }}
        </DsButton>
        <DsButton v-else size="xs" icon="i-ri-book-open-line" :to="localePath('/catalog')" data-testid="course-end-catalog">{{ $t('courseEnd.catalog') }}</DsButton>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { CourseLink, CourseSuggestion, NextCourse } from '#shared/types/school';

const props = defineProps<{
  end: {
    /** Exercises not passed yet. */
    left: { id: string; t: number; title: string; state: 'open' | 'passed' | 'skipped' }[];
    path: { slug: string; title: string } | null;
    /** The course that follows in the path, when there is one. */
    next: NextCourse | null;
    /** Without a path: courses of the same theme. */
    suggestions: CourseSuggestion[];
    signedIn: boolean;
  };
  /** Small screen: the exercises cannot be done here. */
  watchOnly: boolean;
}>();
const emit = defineEmits<{ exercise: [t: number] }>();

const localePath = useLocalePath();
const closed = ref(false);
const { ask, launching } = useCourseLaunch();
async function launch(course: CourseLink) {
  ask(course.id);
  // In place of the finished course: going back leads to where one came from.
  await navigateTo(localePath({ path: workshopPath(course.workshop), query: { course: course.id } }), { replace: true });
}
const done = computed(() => props.end.left.length === 0);
/** Step by step, the next course opens once this one is marked as completed on the account. */
const nextLocked = computed(() => !!props.end.next?.waits && !(done.value && props.end.signedIn));
</script>
