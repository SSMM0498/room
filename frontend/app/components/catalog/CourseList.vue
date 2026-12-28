<template>
  <div class="flex flex-col gap-6 w-full">
    <DsTabs :model-value="filters.shelf" :items="shelfItems" variant="link" :content="false" @update:model-value="setShelf" />
    <p class="text-sm text-muted -mt-4">{{ $t(`catalog.shelves.${filters.shelf}Hint`) }}</p>
    <DsTabs v-if="filters.shelf === 'community'" :model-value="filters.content" :items="contentItems" :content="false" @update:model-value="setContent" />

    <div class="grid grid-cols-2 sm:flex sm:flex-wrap items-end gap-3">
      <DsInput
v-model="searchText" icon="i-heroicons-magnifying-glass-20-solid" class="max-sm:col-span-2 sm:min-w-64 grow sm:max-w-md"
        :placeholder="showMontages ? $t('catalog.montages.search') : $t('catalog.search')" @keydown.enter="applySearch" @blur="applySearch">
        <template v-if="searchText" #trailing>
          <DsButton
color="neutral" variant="link" size="xs" icon="i-heroicons-x-mark-20-solid"
            :aria-label="$t('catalog.filters.clearSearch')" @click="searchText = ''; applySearch()" />
        </template>
      </DsInput>
      <DsSelect
v-if="!showMontages" :model-value="filters.level || ALL" :items="levelItems" class="w-full sm:w-40" :aria-label="$t('catalog.filters.level')"
        @update:model-value="setFilters({ level: clean($event) })" />
      <DsSelect
v-if="!showMontages" :model-value="filters.board || ALL" :items="boardItems" class="w-full sm:w-40" :aria-label="$t('catalog.filters.board')"
        @update:model-value="setFilters({ board: clean($event) })" />
      <DsSelect
v-if="!showMontages" :model-value="filters.duration || ALL" :items="durationItems" class="w-full sm:w-44" :aria-label="$t('catalog.filters.duration')"
        @update:model-value="setFilters({ duration: clean($event) })" />
      <DsSelect
v-if="!showMontages" :model-value="filters.language || ALL" :items="languageItems" class="w-full sm:w-40" :aria-label="$t('catalog.filters.language')"
        @update:model-value="setFilters({ language: clean($event) })" />
      <DsSelect
v-if="!showMontages" :model-value="filters.access || ALL" :items="accessItems" class="w-full sm:w-40" :aria-label="$t('catalog.filters.access')"
        @update:model-value="setFilters({ access: clean($event) })" />
      <DsSelect
v-if="!showMontages" :model-value="filters.sort" :items="sortItems" class="w-full sm:w-44 sm:ml-auto" :aria-label="$t('catalog.filters.sort')"
        @update:model-value="setFilters({ sort: $event === 'recent' ? null : String($event) })" />
      <DsButton v-if="hasFilters" variant="ghost" color="neutral" icon="i-heroicons-arrow-path-20-solid" @click="resetFilters()">
        {{ $t('catalog.filters.reset') }}
      </DsButton>
    </div>

    <div v-if="pending && !current" class="grid gap-4 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
      <DsSkeleton v-for="n in 6" :key="n" class="h-72" />
    </div>
    <p v-else-if="error" class="text-error">{{ $t('catalog.error') }}</p>
    <template v-else-if="current">
      <CatalogIdeas
        v-if="!current.items.length && !paths.length" :about="showMontages ? 'montages' : 'courses'" :icon="showMontages ? 'i-ri-cpu-line' : 'i-ri-search-line'"
        :text="showMontages ? $t('catalog.montages.empty') : $t('catalog.empty')"
      >
        <!-- The search may match on the other shelf only. -->
        <DsButton v-if="hasFilters" variant="soft" color="neutral" icon="i-ri-arrow-left-right-line" @click="setShelf(otherShelf)">
          {{ $t('catalog.shelves.lookIn', { shelf: $t(`catalog.shelves.${otherShelf}`) }) }}
        </DsButton>
      </CatalogIdeas>
      <div v-else class="grid gap-5 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]" :class="{ 'opacity-60': pending }">
        <template v-if="showMontages">
          <CatalogMontageCard v-for="montage in montages?.items" :key="montage.id" :montage="montage" />
        </template>
        <template v-else>
          <CatalogPathCard v-for="path in paths" :key="path.id" :path="path" />
          <CatalogCourseCardDS v-for="course in courses?.items" :key="course.id" :course="course" />
        </template>
      </div>
      <DsPagination
v-if="current.totalPages > 1" class="self-center" :page="current.page" :items-per-page="current.perPage"
        :total="current.totalItems" @update:page="setFilters({ page: $event })" />
    </template>
  </div>
</template>

<script setup lang="ts">
import type { CourseCard, MontageCard, Page, PathCard } from '#shared/types/school';
import { LANGUAGES, LEVELS } from '#shared/types/school';

/** The paths, courses and montages of one theme (its slug), with their filters. */
const props = defineProps<{ theme: string }>();

const { t } = useI18n();
const { filters, setFilters, resetFilters, hasFilters } = useCourseFilters();

// USelect cannot hold an empty value for "any": a sentinel stands for it.
const ALL = '_all';
const clean = (value: unknown) => (value === ALL ? null : String(value));

const searchText = ref(filters.value.q);
watch(() => filters.value.q, (q) => { searchText.value = q; });
const applySearch = () => {
  if (searchText.value.trim() !== filters.value.q) void setFilters({ q: searchText.value.trim() });
};

const setShelf = (shelf: string | number) => setFilters({ shelf: shelf === 'official' ? null : String(shelf), content: null });

/** The montages have neither level nor duration: their filters leave with the tutorials. */
const showMontages = computed(() => filters.value.content === 'montages');
const setContent = (content: string | number) => setFilters({
  content: content === 'montages' ? 'circuits' : null,
  level: null, board: null, duration: null, language: null, access: null, sort: null,
});
const contentItems = computed(() => [
  { value: 'courses', label: t('catalog.profile.tutorials') },
  { value: 'montages', label: t('catalog.montages.tab') },
]);

const otherShelf = computed(() => (filters.value.shelf === 'official' ? 'community' : 'official'));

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

const query = computed(() => ({
  shelf: filters.value.shelf,
  q: filters.value.q || undefined,
  level: filters.value.level || undefined,
  theme: props.theme,
  board: filters.value.board || undefined,
  language: filters.value.language || undefined,
  access: filters.value.access || undefined,
  duration: filters.value.duration || undefined,
  sort: filters.value.sort,
  page: filters.value.page,
  perPage: 12,
}));
const { data, pending, error } = await useAsyncData('catalog-list', async () => {
  if (!showMontages.value) {
    // The paths come first, on the first page.
    const [courses, paths] = await Promise.all([
      $fetch<Page<CourseCard>>('/api/courses', { query: query.value }),
      query.value.page > 1 ? [] : $fetch<PathCard[]>('/api/paths', { query: query.value }),
    ]);
    return { courses, paths };
  }
  const { q, theme, page } = query.value;
  return { montages: await useMontages().community({ q, theme, page }) };
}, { watch: [query, showMontages] });
const courses = computed<Page<CourseCard> | undefined>(() => data.value?.courses);
const paths = computed<PathCard[]>(() => data.value?.paths ?? []);
const montages = computed<Page<MontageCard> | undefined>(() => data.value?.montages);
/** The page on screen. Nothing until the first answer after a switch of list. */
const current = computed(() => (showMontages.value ? montages.value : courses.value));
</script>
