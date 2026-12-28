<template>
  <div class="flex flex-col gap-8">
    <DsAlert v-if="problem" color="error" :title="problem" />

    <section class="flex flex-col gap-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-lg font-medium">{{ $t('admin.catalog.courses') }}</h2>
        <DsButton size="sm" icon="i-ri-add-line" :to="localePath('/publish?type=course')">{{ $t('admin.catalog.newCourse') }}</DsButton>
      </div>
      <p v-if="courses && !courses.length" class="text-muted">{{ $t('admin.catalog.noCourses') }}</p>
      <div v-else class="flex flex-col divide-y divide-default border border-default rounded-lg">
        <div v-for="course in courses" :key="course.id" class="flex flex-wrap items-center gap-3 p-3">
          <div class="grow min-w-48">
            <p class="font-medium">{{ course.title }}</p>
            <p class="text-sm text-muted">{{ course.duration ? formatDuration(course.duration) : '-' }}</p>
            <p v-if="keptBy(course.id)" class="text-sm text-muted">{{ $t('admin.catalog.exclusiveTo', { path: keptBy(course.id)!.title }) }}</p>
          </div>
          <DsSelect :model-value="course.status" :items="statusItems" class="w-36" @update:model-value="(v: string) => act(() => admin.moveContent({ type: 'course', id: course.id }, v))" />
          <DsSelect :model-value="course.access" :items="accessItems" class="w-32" @update:model-value="(v: string) => act(() => admin.updateCourse(course.id, { access: v }))" />
          <DsSwitch
:model-value="course.featured" :label="$t('admin.catalog.featured')"
            @update:model-value="(v: boolean) => act(() => admin.feature('course', course.id, v))" />
          <DsButton size="sm" variant="outline" color="neutral" icon="i-ri-edit-line" :to="localePath(`/publish?id=${course.id}`)">{{ $t('community.dashboard.edit') }}</DsButton>
          <DsButton size="sm" variant="ghost" color="error" icon="i-ri-delete-bin-line" :aria-label="$t('community.delete')" @click="deleteCourse(course)" />
        </div>
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-lg font-medium">{{ $t('admin.catalog.paths') }}</h2>
        <DsButton size="sm" icon="i-ri-add-line" :to="localePath('/publish?type=official-path')">{{ $t('admin.catalog.newPath') }}</DsButton>
      </div>
      <p v-if="paths && !paths.length" class="text-muted">{{ $t('admin.catalog.noPaths') }}</p>
      <div class="flex flex-col divide-y divide-default border border-default rounded-lg" :class="{ hidden: !paths?.length }">
        <div v-for="path in paths" :key="path.id" class="flex flex-wrap items-center gap-3 p-3">
          <div class="grow">
            <p class="font-medium">{{ path.title }}</p>
            <p class="text-sm text-muted">{{ $t(path.kind === 'course' ? 'catalog.shelves.official' : 'catalog.shelves.community') }} · {{ $t('admin.catalog.courseCount', path.courseCount) }}<template v-if="path.author"> · @{{ path.author.username }}</template><template v-if="path.inOrder"> · {{ $t('catalog.paths.inOrder') }}</template></p>
          </div>
          <DsSelect :model-value="path.status" :items="statusItems" class="w-36" @update:model-value="(v: string) => act(() => admin.moveContent({ type: 'path', id: path.id }, v))" />
          <DsSwitch :model-value="path.featured" :label="$t('admin.catalog.featured')" @update:model-value="(v: boolean) => act(() => admin.feature('path', path.id, v))" />
          <DsButton size="sm" variant="outline" color="neutral" icon="i-ri-edit-line" :to="localePath(`/publish?type=path&id=${path.id}`)">{{ $t('community.dashboard.edit') }}</DsButton>
          <DsButton size="sm" variant="ghost" color="error" icon="i-ri-delete-bin-line" :aria-label="$t('community.delete')" @click="deletePath(path)" />
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import type { CourseCard } from '#shared/types/school';
import type { AdminPath } from '~/composables/useAdmin';
import { getApiErrorMessage } from '~/utils/api-error';

const { t } = useI18n();
const localePath = useLocalePath();
const admin = useAdmin();
const { data: courses, refresh: refreshCourses } = await useAsyncData('admin-catalog-courses', () => admin.courses('course'), { server: false });
const { data: paths, refresh: refreshPaths } = await useAsyncData('admin-catalog-paths', () => admin.paths(), { server: false });

const problem = ref('');

const statusItems = computed(() => (['draft', 'review', 'public', 'unlisted', 'archived', 'removed'] as const).map(s => ({ value: s, label: t(`community.status.${s}`) })));
const accessItems = computed(() => [{ value: 'free', label: t('community.publish.free') }, { value: 'premium', label: t('community.publish.premium') }]);

/** The path a course is exclusive to. */
const keptBy = (id: string) => paths.value?.find(path => path.exclusiveIds?.includes(id));

function formatDuration(ms: number) {
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

async function act(action: () => Promise<unknown>) {
  problem.value = '';
  try {
    await action();
    await Promise.all([refreshCourses(), refreshPaths()]);
  } catch (error) {
    problem.value = getApiErrorMessage(error, t('community.error'));
  }
}

const deletePath = (path: AdminPath) => act(() => usePaths().remove(path.id));
const deleteCourse = (course: CourseCard) => act(() => $fetch(`/api/courses/${course.id}`, { method: 'DELETE' }));
</script>
