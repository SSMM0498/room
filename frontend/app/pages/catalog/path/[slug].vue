<template>
  <div v-if="path" class="w-full">
      <CatalogBanner :title="path.title" :description="path.description" :themes="path.themes" icon="i-ri-route-line">
        <template #label><DsTag class="bg-white text-ink" icon="i-ri-route-line">{{ $t('catalog.paths.label') }}</DsTag><CatalogKindTag :kind="path.kind" /></template>
        <template #actions>
          <DsButton v-if="path.canEdit" variant="ghost" class="text-ink hover:bg-ink/10" icon="i-ri-edit-line" :to="localePath(`/publish?type=path&id=${path.id}`)">{{ $t('community.dashboard.edit') }}</DsButton>
          <DsButton v-if="path.author?.id !== user?.id" variant="ghost" class="text-ink hover:bg-ink/10" icon="i-ri-flag-line" :aria-label="$t('catalog.report.button')" @click="startReport" />
        </template>
        <template #tags>
          <DsTag v-if="path.level" variant="outline" class="text-ink">{{ $t(`catalog.level.${path.level}`) }}</DsTag>
          <DsTag v-for="theme in path.themes" :key="theme.id" variant="outline" class="text-ink">{{ themeName(theme, locale) }}</DsTag>
          <DsTag variant="outline" class="text-ink">{{ $t(`catalog.access.${path.access}`) }}</DsTag>
          <DsTag v-if="path.inOrder" variant="outline" class="text-ink" icon="i-ri-footprint-line">{{ $t('catalog.paths.inOrder') }}</DsTag>
        </template>
        <CatalogAuthorLine v-if="path.author" :author="path.author" :subtitle="$t('catalog.paths.count', path.courseCount)" opened />
      </CatalogBanner>
    <div class="w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 pb-16 flex flex-col gap-6">
      <div class="flex flex-wrap items-center gap-3">
        <DsProgress :model-value="path.completedCount" :max="total || 1" class="max-w-xs" />
        <span class="text-sm text-muted">{{ $t('catalog.paths.progress', { done: path.completedCount, total }) }}</span>
      </div>
      <p v-if="path.inOrder" class="flex items-center gap-2 text-sm text-muted">
        <Icon name="i-ri-footprint-line" class="size-4 shrink-0" />
        <span>{{ $t('catalog.paths.inOrderNote') }} <NuxtLink v-if="!user" :to="localePath('/login')" class="font-semibold text-primary hover:underline">{{ $t('catalog.paths.signIn') }}</NuxtLink></span>
      </p>

    <ol class="flex flex-col gap-3">
      <li v-for="(course, i) in path.courses" :key="course.id">
        <component
          :is="course.lockedBy ? 'div' : NuxtLink" :to="course.lockedBy ? undefined : localePath(`/catalog/course/${course.slug}`)"
          class="flex items-center gap-4 rounded-card p-5 transition" :class="course.lockedBy ? LOCKED : 'bg-default dark:bg-elevated shadow-card hover:shadow-card-hover'"
          :data-testid="course.lockedBy ? 'path-locked' : 'path-open'">
          <span
class="flex size-9 shrink-0 items-center justify-center rounded-full font-semibold"
            :class="course.completed ? 'bg-success text-white' : 'bg-elevated dark:bg-accented'">
            <Icon v-if="course.completed" name="i-heroicons-check-20-solid" />
            <Icon v-else-if="course.lockedBy" name="i-ri-lock-line" />
            <template v-else>{{ i + 1 }}</template>
          </span>
          <div class="flex flex-col grow">
            <span class="font-bold">{{ course.title }}</span>
            <span class="text-sm text-muted line-clamp-1">{{ course.lockedBy ? $t('catalog.paths.lockedBy', { title: course.lockedBy }) : course.description }}</span>
          </div>
          <DsTag v-if="course.watched && !course.completed" color="info" class="shrink-0" data-testid="path-exercises-left">{{ $t('catalog.paths.exercisesLeft', course.exercisesLeft) }}</DsTag>
          <span v-if="course.duration" class="text-sm text-muted shrink-0">{{ formatDuration(course.duration) }}</span>
        </component>
      </li>
    </ol>

    <section v-if="path.finalProject" class="flex flex-col gap-4">
      <DsHeading :level="2" :title="$t('catalog.paths.finalProject')" />
      <component
        :is="path.finalProject.lockedBy ? 'div' : NuxtLink" :to="path.finalProject.lockedBy ? undefined : localePath(`/catalog/course/${path.finalProject.slug}`)"
        class="flex items-center gap-4 rounded-card p-5 transition" :class="path.finalProject.lockedBy ? LOCKED : 'bg-default dark:bg-elevated ring-2 ring-primary shadow-card hover:shadow-card-hover'"
        :data-testid="path.finalProject.lockedBy ? 'path-locked' : 'path-open'">
        <Icon
:name="path.finalProject.completed ? 'i-heroicons-check-circle-20-solid' : path.finalProject.lockedBy ? 'i-ri-lock-line' : 'i-ri-flag-line'" class="size-7 shrink-0"
          :class="path.finalProject.completed ? 'text-success' : path.finalProject.lockedBy ? '' : 'text-primary'" />
        <div class="flex flex-col grow">
          <span class="font-bold">{{ path.finalProject.title }}</span>
          <span class="text-sm text-muted line-clamp-1">{{ path.finalProject.lockedBy ? $t('catalog.paths.lockedBy', { title: path.finalProject.lockedBy }) : path.finalProject.description }}</span>
        </div>
        <DsTag v-if="path.finalProject.watched && !path.finalProject.completed" color="info" class="shrink-0">{{ $t('catalog.paths.exercisesLeft', path.finalProject.exercisesLeft) }}</DsTag>
      </component>
    </section>
    </div>
    <CatalogReportModal v-model:open="reporting" target-type="path" :target-id="path.id" />
  </div>
</template>

<script setup lang="ts">
import type { PathDetail } from '#shared/types/school';
import { NuxtLink } from '#components';

/** A course that waits for the one before: there, but flat and not a link. */
const LOCKED = 'border border-dashed border-default text-muted';

const { locale } = useI18n();
const localePath = useLocalePath();
const route = useRoute();
const user = useAuthUser();

const { data: path, error } = await useFetch<PathDetail>(() => `/api/paths/${route.params.slug}`);
if (error.value || !path.value) throw createError({ statusCode: 404, statusMessage: 'Not found', fatal: true });

const total = computed(() => (path.value?.courses.length ?? 0) + (path.value?.finalProject ? 1 : 0));
const reporting = ref(false);
const startReport = () => {
  if (!user.value) return navigateTo(localePath('/login'));
  reporting.value = true;
};
useHead({ title: () => path.value?.title ?? '' });
useTrailTitle(() => path.value?.title);
</script>
