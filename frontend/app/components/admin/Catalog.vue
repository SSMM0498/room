<template>
  <div class="flex flex-col gap-8">
    <UAlert v-if="problem" color="error" variant="subtle" :title="problem" />

    <section class="flex flex-col gap-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-lg font-medium">{{ $t('admin.catalog.courses') }}</h2>
        <UButton size="sm" icon="i-ri-add-line" :to="localePath('/publish')">{{ $t('admin.catalog.newCourse') }}</UButton>
      </div>
      <p v-if="courses && !courses.length" class="text-muted">{{ $t('admin.catalog.noCourses') }}</p>
      <div v-else class="flex flex-col divide-y divide-default border border-default rounded-lg">
        <div v-for="course in courses" :key="course.id" class="flex flex-wrap items-center gap-3 p-3">
          <div class="grow min-w-48">
            <p class="font-medium">{{ course.title }}</p>
            <p class="text-sm text-muted">{{ course.duration ? formatDuration(course.duration) : '-' }}</p>
          </div>
          <USelect :model-value="course.status" :items="statusItems" class="w-36" @update:model-value="(v: string) => act(() => admin.moveContent({ type: 'course', id: course.id }, v))" />
          <USelect :model-value="course.access" :items="accessItems" class="w-32" @update:model-value="(v: string) => act(() => admin.updateCourse(course.id, { access: v }))" />
          <USwitch
:model-value="course.featured" :label="$t('admin.catalog.featured')"
            @update:model-value="(v: boolean) => act(() => admin.feature('course', course.id, v))" />
          <UButton size="sm" variant="outline" color="neutral" icon="i-ri-edit-line" :to="localePath(`/publish?id=${course.id}`)">{{ $t('community.dashboard.edit') }}</UButton>
          <UButton size="sm" variant="ghost" color="error" icon="i-ri-delete-bin-line" :aria-label="$t('community.delete')" @click="deleteCourse(course)" />
        </div>
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-lg font-medium">{{ $t('admin.catalog.paths') }}</h2>
        <UButton size="sm" icon="i-ri-add-line" @click="edit(null)">{{ $t('admin.catalog.newPath') }}</UButton>
      </div>
      <p v-if="paths && !paths.length && !editing" class="text-muted">{{ $t('admin.catalog.noPaths') }}</p>
      <div class="flex flex-col divide-y divide-default border border-default rounded-lg" :class="{ hidden: !paths?.length }">
        <div v-for="path in paths" :key="path.id" class="flex flex-wrap items-center gap-3 p-3">
          <div class="grow">
            <p class="font-medium">{{ path.title }}</p>
            <p class="text-sm text-muted">{{ $t(`admin.catalog.pathStatus.${path.status}`) }} · {{ $t('admin.catalog.courseCount', path.courseCount) }}</p>
          </div>
          <USwitch :model-value="path.featured" :label="$t('admin.catalog.featured')" @update:model-value="(v: boolean) => act(() => admin.feature('path', path.id, v))" />
          <UButton size="sm" variant="outline" color="neutral" icon="i-ri-edit-line" @click="edit(path)">{{ $t('community.dashboard.edit') }}</UButton>
          <UButton size="sm" variant="ghost" color="error" icon="i-ri-delete-bin-line" :aria-label="$t('community.delete')" @click="deletePath(path)" />
        </div>
      </div>

      <form v-if="editing" class="flex flex-col gap-4 border border-default rounded-lg p-4" @submit.prevent="savePath">
        <h3 class="font-medium">{{ editing.id ? $t('admin.catalog.editPath') : $t('admin.catalog.newPath') }}</h3>
        <UFormField :label="$t('community.fields.title')" required><UInput v-model="editing.title" :maxlength="120" class="w-full" /></UFormField>
        <UFormField :label="$t('community.fields.description')"><UTextarea v-model="editing.description" :rows="3" class="w-full" /></UFormField>
        <div class="grid gap-4 sm:grid-cols-4">
          <UFormField :label="$t('community.fields.level')"><USelect v-model="editing.level" :items="levelItems" class="w-full" /></UFormField>
          <UFormField :label="$t('community.publish.access')"><USelect v-model="editing.access" :items="accessItems" class="w-full" /></UFormField>
          <UFormField :label="$t('admin.catalog.status')"><USelect v-model="editing.status" :items="pathStatusItems" class="w-full" /></UFormField>
          <UFormField :label="$t('admin.themes.order')"><UInput v-model.number="editing.order" type="number" class="w-full" /></UFormField>
        </div>
        <UFormField :label="$t('community.fields.themes')"><CommunityThemePicker v-model="editing.themes" /></UFormField>

        <UFormField :label="$t('admin.catalog.pathCourses')" :hint="$t('admin.catalog.pathCoursesHint')">
          <ol class="flex flex-col gap-2">
            <li v-for="(id, i) in editing.courses" :key="id" class="flex items-center gap-2">
              <span class="w-6 text-muted">{{ i + 1 }}.</span>
              <span class="grow">{{ titleOf(id) }}</span>
              <UButton size="xs" variant="ghost" color="neutral" icon="i-ri-arrow-up-line" :disabled="i === 0" :aria-label="$t('admin.catalog.up')" @click="move(i, -1)" />
              <UButton size="xs" variant="ghost" color="neutral" icon="i-ri-arrow-down-line" :disabled="i === editing.courses.length - 1" :aria-label="$t('admin.catalog.down')" @click="move(i, 1)" />
              <UButton size="xs" variant="ghost" color="error" icon="i-ri-close-line" :aria-label="$t('admin.catalog.removeFromPath')" @click="editing.courses.splice(i, 1)" />
            </li>
          </ol>
          <USelect
v-if="available.length" :model-value="undefined" :items="available" :placeholder="$t('admin.catalog.addCourse')" class="mt-2 w-full"
            @update:model-value="(v: string) => editing && editing.courses.push(v)" />
        </UFormField>
        <UFormField :label="$t('admin.catalog.finalProject')" :hint="$t('admin.catalog.finalProjectHint')">
          <USelect v-model="editing.final_project" :items="finalItems" class="w-full" />
        </UFormField>

        <div class="flex justify-end gap-2">
          <UButton variant="ghost" color="neutral" @click="editing = null">{{ $t('community.cancel') }}</UButton>
          <UButton type="submit" :disabled="!editing.title.trim()">{{ $t('community.save') }}</UButton>
        </div>
      </form>
    </section>
  </div>
</template>

<script setup lang="ts">
import type { CourseCard } from '#shared/types/school';
import type { AdminPath } from '~/composables/useAdmin';
import { getApiErrorMessage } from '~/utils/api-error';

interface PathForm {
  id: string;
  title: string;
  description: string;
  level: string;
  access: string;
  status: 'draft' | 'public' | 'archived';
  order: number;
  themes: string[];
  courses: string[];
  final_project: string;
}

const { t } = useI18n();
const localePath = useLocalePath();
const admin = useAdmin();
const { data: courses, refresh: refreshCourses } = await useAsyncData('admin-catalog-courses', () => admin.courses('course'), { server: false });
const { data: paths, refresh: refreshPaths } = await useAsyncData('admin-catalog-paths', () => admin.paths(), { server: false });

const problem = ref('');
const editing = ref<PathForm | null>(null);

const statusItems = computed(() => (['draft', 'review', 'public', 'unlisted', 'archived', 'removed'] as const).map(s => ({ value: s, label: t(`community.status.${s}`) })));
const accessItems = computed(() => [{ value: 'free', label: t('community.publish.free') }, { value: 'premium', label: t('community.publish.premium') }]);
const pathStatusItems = computed(() => (['draft', 'public', 'archived'] as const).map(s => ({ value: s, label: t(`admin.catalog.pathStatus.${s}`) })));
const levelItems = computed(() => [{ value: 'none', label: '-' }, ...(['beginner', 'intermediate', 'advanced'] as const).map(l => ({ value: l, label: t(`community.levels.${l}`) }))]);

const allCourses = computed<CourseCard[]>(() => courses.value ?? []);
const titleOf = (id: string) => allCourses.value.find(c => c.id === id)?.title ?? id;
const available = computed(() => allCourses.value
  .filter(c => !editing.value?.courses.includes(c.id))
  .map(c => ({ value: c.id, label: c.title })));
const finalItems = computed(() => [{ value: 'none', label: '-' }, ...allCourses.value.map(c => ({ value: c.id, label: c.title }))]);

function edit(path: AdminPath | null) {
  editing.value = {
    id: path?.id ?? '',
    title: path?.title ?? '',
    description: path?.description ?? '',
    level: path?.level ?? 'none',
    access: path?.access ?? 'free',
    status: (path?.status ?? 'draft') as PathForm['status'],
    order: path?.order ?? 0,
    themes: path?.themes.map(th => th.id) ?? [],
    courses: [...(path?.courseIds ?? [])],
    final_project: path?.finalProjectId ?? 'none',
  };
}

function move(i: number, delta: number) {
  const list = editing.value?.courses;
  if (!list) return;
  const [item] = list.splice(i, 1);
  list.splice(i + delta, 0, item!);
}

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

const savePath = () => act(async () => {
  const form = editing.value!;
  const body = {
    title: form.title, description: form.description, level: form.level === 'none' ? '' : form.level, access: form.access,
    status: form.status, order: form.order, themes: form.themes, courses: form.courses,
    final_project: form.final_project === 'none' ? '' : form.final_project,
  };
  if (form.id) await admin.updatePath(form.id, body);
  else await admin.createPath(body);
  editing.value = null;
});

const deletePath = (path: AdminPath) => act(() => admin.deletePath(path.id));
const deleteCourse = (course: CourseCard) => act(() => $fetch(`/api/courses/${course.id}`, { method: 'DELETE' }));
</script>
