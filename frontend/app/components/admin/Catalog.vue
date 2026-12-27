<template>
  <div class="flex flex-col gap-8">
    <DsAlert v-if="problem" color="error" :title="problem" />

    <section class="flex flex-col gap-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-lg font-medium">{{ $t('admin.catalog.courses') }}</h2>
        <DsButton size="sm" icon="i-ri-add-line" :to="localePath({ path: '/publish', query: { kind: 'course' } })">{{ $t('admin.catalog.newCourse') }}</DsButton>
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
        <DsButton size="sm" icon="i-ri-add-line" @click="edit(null)">{{ $t('admin.catalog.newPath') }}</DsButton>
      </div>
      <p v-if="paths && !paths.length && !editing" class="text-muted">{{ $t('admin.catalog.noPaths') }}</p>
      <div class="flex flex-col divide-y divide-default border border-default rounded-lg" :class="{ hidden: !paths?.length }">
        <div v-for="path in paths" :key="path.id" class="flex flex-wrap items-center gap-3 p-3">
          <div class="grow">
            <p class="font-medium">{{ path.title }}</p>
            <p class="text-sm text-muted">{{ $t(`admin.catalog.pathStatus.${path.status}`) }} · {{ $t('admin.catalog.courseCount', path.courseCount) }}</p>
          </div>
          <DsSwitch :model-value="path.featured" :label="$t('admin.catalog.featured')" @update:model-value="(v: boolean) => act(() => admin.feature('path', path.id, v))" />
          <DsButton size="sm" variant="outline" color="neutral" icon="i-ri-edit-line" @click="edit(path)">{{ $t('community.dashboard.edit') }}</DsButton>
          <DsButton size="sm" variant="ghost" color="error" icon="i-ri-delete-bin-line" :aria-label="$t('community.delete')" @click="deletePath(path)" />
        </div>
      </div>

      <form v-if="editing" class="flex flex-col gap-4 border border-default rounded-lg p-4" @submit.prevent="savePath">
        <h3 class="font-medium">{{ editing.id ? $t('admin.catalog.editPath') : $t('admin.catalog.newPath') }}</h3>
        <DsField :label="$t('community.fields.title')" required><DsInput v-model="editing.title" :maxlength="120" class="w-full" /></DsField>
        <DsField :label="$t('community.fields.description')"><DsTextarea v-model="editing.description" :rows="3" class="w-full" /></DsField>
        <div class="grid gap-4 sm:grid-cols-4">
          <DsField :label="$t('community.fields.level')"><DsSelect v-model="editing.level" :items="levelItems" class="w-full" /></DsField>
          <DsField :label="$t('community.publish.access')"><DsSelect v-model="editing.access" :items="accessItems" class="w-full" /></DsField>
          <DsField :label="$t('admin.catalog.status')"><DsSelect v-model="editing.status" :items="pathStatusItems" class="w-full" /></DsField>
          <DsField :label="$t('admin.themes.order')"><DsInput v-model.number="editing.order" type="number" class="w-full" /></DsField>
        </div>
        <DsField :label="$t('community.fields.themes')"><CommunityThemePicker v-model="editing.themes" /></DsField>

        <DsField :label="$t('admin.catalog.pathCourses')" :hint="$t('admin.catalog.pathCoursesHint')">
          <ol class="flex flex-col gap-2">
            <li v-for="(id, i) in editing.courses" :key="id" class="flex items-center gap-2">
              <span class="w-6 text-muted">{{ i + 1 }}.</span>
              <span class="grow">{{ titleOf(id) }}</span>
              <DsSwitch
:model-value="editing.exclusive.includes(id)" :label="$t('admin.catalog.exclusive')" :disabled="elsewhere.has(id)" :title="elsewhere.has(id) ? $t('admin.catalog.inOtherPath') : undefined"
                data-testid="path-exclusive" @update:model-value="(v: boolean) => setExclusive(id, v)" />
              <DsButton size="xs" variant="ghost" color="neutral" icon="i-ri-arrow-up-line" :disabled="i === 0" :aria-label="$t('admin.catalog.up')" @click="move(i, -1)" />
              <DsButton size="xs" variant="ghost" color="neutral" icon="i-ri-arrow-down-line" :disabled="i === editing.courses.length - 1" :aria-label="$t('admin.catalog.down')" @click="move(i, 1)" />
              <DsButton size="xs" variant="ghost" color="error" icon="i-ri-close-line" :aria-label="$t('admin.catalog.removeFromPath')" @click="editing.courses.splice(i, 1)" />
            </li>
          </ol>
          <DsSelect
v-if="available.length" :model-value="undefined" :items="available" :placeholder="$t('admin.catalog.addCourse')" class="mt-2 w-full"
            @update:model-value="(v: string) => editing && editing.courses.push(v)" />
          <p class="mt-2 text-sm text-muted">{{ $t('admin.catalog.exclusiveHint') }}</p>
        </DsField>
        <DsField :label="$t('admin.catalog.finalProject')" :hint="$t('admin.catalog.finalProjectHint')">
          <DsSelect v-model="editing.final_project" :items="finalItems" class="w-full" />
          <DsSwitch
v-if="editing.final_project !== 'none' && !editing.courses.includes(editing.final_project)" class="mt-2"
            :model-value="editing.exclusive.includes(editing.final_project)" :label="$t('admin.catalog.exclusive')" :disabled="elsewhere.has(editing.final_project)" :title="elsewhere.has(editing.final_project) ? $t('admin.catalog.inOtherPath') : undefined"
            data-testid="path-exclusive-final" @update:model-value="(v: boolean) => editing && setExclusive(editing.final_project, v)" />
        </DsField>

        <div class="flex justify-end gap-2">
          <DsButton variant="ghost" color="neutral" @click="editing = null">{{ $t('community.cancel') }}</DsButton>
          <DsButton type="submit" :disabled="!editing.title.trim()">{{ $t('community.save') }}</DsButton>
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
  /** Shown in this path only. */
  exclusive: string[];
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
  .filter(c => !editing.value?.courses.includes(c.id) && !keptElsewhere(c.id))
  .map(c => ({ value: c.id, label: c.title })));
const finalItems = computed(() => [{ value: 'none', label: '-' }, ...allCourses.value.filter(c => !keptElsewhere(c.id)).map(c => ({ value: c.id, label: c.title }))]);

/** The path a course is exclusive to. */
const keptBy = (id: string) => paths.value?.find(path => path.exclusiveIds?.includes(id));
/** Kept for another path than the one being edited: it cannot join this one. */
const keptElsewhere = (id: string) => {
  const path = keptBy(id);
  return !!path && path.id !== editing.value?.id;
};
/** The courses other paths hold too: they cannot be exclusive to this one. */
const elsewhere = computed(() => new Set((paths.value ?? []).filter(path => path.id !== editing.value?.id).flatMap(path => [...path.courseIds, path.finalProjectId ?? ''])));
function setExclusive(id: string, on: boolean) {
  if (!editing.value) return;
  editing.value.exclusive = editing.value.exclusive.filter(other => other !== id);
  if (on) editing.value.exclusive.push(id);
}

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
    exclusive: [...(path?.exclusiveIds ?? [])],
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
    exclusive: form.exclusive,
  };
  if (form.id) await admin.updatePath(form.id, body);
  else await admin.createPath(body);
  editing.value = null;
});

const deletePath = (path: AdminPath) => act(() => admin.deletePath(path.id));
const deleteCourse = (course: CourseCard) => act(() => $fetch(`/api/courses/${course.id}`, { method: 'DELETE' }));
</script>
