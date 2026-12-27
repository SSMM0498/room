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

    <div class="px-4 py-3 border-t border-gray-200 dark:border-gray-800">
      <DsButton v-if="end.path" size="xs" icon="i-ri-route-line" :to="localePath(`/catalog/path/${end.path.slug}`)" data-testid="course-end-path">
        {{ $t('courseEnd.path') }}
      </DsButton>
      <DsButton v-else size="xs" :to="localePath(`/catalog/course/${end.slug}`)">{{ $t('courseEnd.course') }}</DsButton>
    </div>
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{
  end: {
    /** Exercises not passed yet. */
    left: { id: string; t: number; title: string; state: 'open' | 'passed' | 'skipped' }[];
    path: { slug: string; title: string } | null;
    slug: string;
    signedIn: boolean;
  };
  /** Small screen: the exercises cannot be done here. */
  watchOnly: boolean;
}>();
const emit = defineEmits<{ exercise: [t: number] }>();

const localePath = useLocalePath();
const closed = ref(false);
const done = computed(() => props.end.left.length === 0);
</script>
