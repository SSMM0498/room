<template>
  <div class="flex flex-col gap-6 w-full">
    <DsTabs :model-value="filters.shelf" :items="shelfItems" variant="link" :content="false" @update:model-value="setShelf" />
    <p class="text-sm text-muted -mt-4">{{ $t(`catalog.shelves.${filters.shelf}Hint`) }}</p>

    <section v-if="filters.shelf === 'official' && !fixedTheme && paths?.length && !hasFilters" class="flex flex-col gap-3">
      <h2 class="text-xl font-medium">{{ $t('catalog.paths.title') }}</h2>
      <div class="flex gap-4 overflow-x-auto pb-2">
        <CatalogPathCard v-for="path in paths" :key="path.id" :path="path" />
      </div>
    </section>

    <div class="grid grid-cols-2 sm:flex sm:flex-wrap items-end gap-3">
      <DsInput
v-model="searchText" icon="i-heroicons-magnifying-glass-20-solid" class="max-sm:col-span-2 sm:min-w-64 grow sm:max-w-md"
        :placeholder="$t('catalog.search')" @keydown.enter="applySearch" @blur="applySearch">
        <template v-if="searchText" #trailing>
          <DsButton
color="neutral" variant="link" size="xs" icon="i-heroicons-x-mark-20-solid"
            :aria-label="$t('catalog.filters.clearSearch')" @click="searchText = ''; applySearch()" />
        </template>
      </DsInput>
      <DsSelect
:model-value="filters.level || ALL" :items="levelItems" class="w-full sm:w-40" :aria-label="$t('catalog.filters.level')"
        @update:model-value="setFilters({ level: clean($event) })" />
      <DsSelect
v-if="!fixedTheme" :model-value="filters.theme || ALL" :items="themeItems" class="w-full sm:w-48"
        :aria-label="$t('catalog.filters.theme')" @update:model-value="setFilters({ theme: clean($event) })" />
      <DsSelect
:model-value="filters.board || ALL" :items="boardItems" class="w-full sm:w-40" :aria-label="$t('catalog.filters.board')"
        @update:model-value="setFilters({ board: clean($event) })" />
      <DsSelect
:model-value="filters.duration || ALL" :items="durationItems" class="w-full sm:w-44" :aria-label="$t('catalog.filters.duration')"
        @update:model-value="setFilters({ duration: clean($event) })" />
      <DsSelect
:model-value="filters.language || ALL" :items="languageItems" class="w-full sm:w-40" :aria-label="$t('catalog.filters.language')"
        @update:model-value="setFilters({ language: clean($event) })" />
      <DsSelect
:model-value="filters.access || ALL" :items="accessItems" class="w-full sm:w-40" :aria-label="$t('catalog.filters.access')"
        @update:model-value="setFilters({ access: clean($event) })" />
      <DsSelect
:model-value="filters.sort" :items="sortItems" class="w-full sm:w-44 sm:ml-auto" :aria-label="$t('catalog.filters.sort')"
        @update:model-value="setFilters({ sort: $event === 'recent' ? null : String($event) })" />
      <DsButton v-if="hasFilters" variant="ghost" color="neutral" icon="i-heroicons-arrow-path-20-solid" @click="resetFilters()">
        {{ $t('catalog.filters.reset') }}
      </DsButton>
    </div>

    <div v-if="pending && !page" class="grid gap-4 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
      <DsSkeleton v-for="n in 6" :key="n" class="h-72" />
    </div>
    <p v-else-if="error" class="text-error">{{ $t('catalog.error') }}</p>
    <template v-else-if="page">
      <p v-if="!page.items.length" class="text-muted py-8">{{ $t('catalog.empty') }}</p>
      <div v-else class="grid gap-4 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]" :class="{ 'opacity-60': pending }">
        <CatalogCourseCard v-for="course in page.items" :key="course.id" :course="course" />
      </div>
      <DsPagination
v-if="page.totalPages > 1" class="self-center" :page="page.page" :items-per-page="page.perPage"
        :total="page.totalItems" @update:page="setFilters({ page: $event })" />
    </template>
  </div>
</template>

<script setup lang="ts">
import type { CourseCard, Page, PathCard, Theme } from '#shared/types/school';
import { LANGUAGES, LEVELS } from '#shared/types/school';

/** `fixedTheme` pre-filters the list (the theme pages): the theme filter is then hidden. */
const props = defineProps<{ fixedTheme?: string }>();

const { t, locale } = useI18n();
const { filters, setFilters, resetFilters, hasFilters } = useCourseFilters();

// USelect cannot hold an empty value for "any": a sentinel stands for it.
const ALL = '_all';
const clean = (value: unknown) => (value === ALL ? null : String(value));

const searchText = ref(filters.value.q);
watch(() => filters.value.q, (q) => { searchText.value = q; });
const applySearch = () => {
  if (searchText.value.trim() !== filters.value.q) void setFilters({ q: searchText.value.trim() });
};

const setShelf = (shelf: string | number) => setFilters({ shelf: shelf === 'official' ? null : String(shelf) });

const shelfItems = computed(() => [
  { value: 'official', label: t('catalog.shelves.official'), icon: 'i-ri-graduation-cap-line' },
  { value: 'community', label: t('catalog.shelves.community'), icon: 'i-ri-group-line' },
]);

const any = (label: string) => ({ value: ALL, label });
const levelItems = computed(() => [any(t('catalog.filters.anyLevel')), ...LEVELS.map(l => ({ value: l, label: t(`catalog.level.${l}`) }))]);
const boardItems = computed(() => [any(t('catalog.filters.anyBoard')), { value: 'uno', label: t('catalog.board.uno') }]);
const durationItems = computed(() => [any(t('catalog.filters.anyDuration')), ...['short', 'medium', 'long'].map(d => ({ value: d, label: t(`catalog.duration.${d}`) }))]);
const languageItems = computed(() => [any(t('catalog.filters.anyLanguage')), ...LANGUAGES.map(l => ({ value: l, label: t(`catalog.language.${l}`) }))]);
const accessItems = computed(() => [any(t('catalog.filters.anyAccess')), ...['free', 'premium'].map(a => ({ value: a, label: t(`catalog.access.${a}`) }))]);
const sortItems = computed(() => ['recent', 'popular', 'useful'].map(s => ({ value: s, label: t(`catalog.sort.${s}`) })));

const { data: themes } = await useFetch<Theme[]>('/api/themes', { key: 'catalog-themes' });
const themeItems = computed(() => [
  any(t('catalog.filters.anyTheme')),
  ...(themes.value ?? []).map(theme => ({ value: theme.slug, label: themeName(theme, locale.value) })),
]);

const { data: paths } = await useFetch<PathCard[]>('/api/paths', { key: 'catalog-paths' });

const query = computed(() => ({
  shelf: filters.value.shelf,
  q: filters.value.q || undefined,
  level: filters.value.level || undefined,
  theme: props.fixedTheme || filters.value.theme || undefined,
  board: filters.value.board || undefined,
  language: filters.value.language || undefined,
  access: filters.value.access || undefined,
  duration: filters.value.duration || undefined,
  sort: filters.value.sort,
  page: filters.value.page,
  perPage: 12,
}));
const { data: page, pending, error } = await useFetch<Page<CourseCard>>('/api/courses', { query, key: 'catalog-courses', watch: [query] });
</script>
