<template>
  <!-- The catalog is a horizontal board of columns: Featured, Latest with the lives first,
       the montages of the Community, then one column per theme, its paths first. Each column scrolls vertically on its own. A search
       (?q=, from the header) or a filter keeps the layout: one column with every result,
       then the themes with only their matching courses. -->
  <div class="catalog-page board-page">
    <CatalogFilterPanel />
    <CatalogLiveStrip />
    <div ref="board" class="catalog-board" :class="{ 'opacity-60': pending && sections, 'has-pinned': hasFeatured && !openColumnId }">
      <template v-if="pending && !sections">
        <section v-for="n in 4" :key="n" class="board-col-skeleton">
          <DsSkeleton class="h-8 w-40 mb-2" />
          <DsSkeleton v-for="c in 3" :key="c" class="h-80 w-full shrink-0" />
        </section>
      </template>

      <div v-else-if="error" class="p-6 text-error">{{ $t('catalog.error') }}</div>

      <template v-else-if="sections">
        <CatalogBoardColumn
          v-if="sections.results && resultCount"
          :id="CATALOG_RESULTS_ID"
          :title="$t('catalog.sections.results', { count: resultCount })"
          :paths="sections.paths"
          :courses="sections.results"
        >
          <template v-if="openColumnId !== CATALOG_RESULTS_ID">
            <CatalogLiveCard v-for="live in shownLives" :key="live.id" :live="live" />
          </template>
        </CatalogBoardColumn>
        <CatalogBoardColumn
          v-if="hasFeatured"
          :id="CATALOG_FEATURED_ID"
          pinned
          :title="$t('catalog.sections.featured')"
          :paths="featuredPaths"
          :courses="sections.featured"
        />
        <CatalogBoardColumn
          v-if="!sections.results && sections.latest.length + shownLives.length"
          :id="CATALOG_LATEST_ID"
          :title="$t('catalog.sections.latest')"
          :courses="sections.latest"
        >
          <template v-if="openColumnId !== CATALOG_LATEST_ID">
            <CatalogLiveCard v-for="live in shownLives" :key="live.id" :live="live" />
          </template>
        </CatalogBoardColumn>
        <CatalogBoardColumn
          v-if="sections.montages.length"
          :id="CATALOG_MONTAGES_ID"
          :title="$t('catalog.montages.title')"
        >
          <CatalogMontageCard v-for="montage in [...sections.montages, ...moreMontages]" :key="montage.id" :montage="montage" />
          <DsButton v-if="montagesLeft > 0" variant="soft" color="neutral" class="self-center shrink-0" :loading="loadingMontages" @click="loadMontages">
            {{ $t('catalog.montages.more', { count: montagesLeft }) }}
          </DsButton>
        </CatalogBoardColumn>
        <CatalogBoardColumn
          v-for="shelf in sections.shelves"
          :key="shelf.theme.id"
          :id="catalogColumnId(shelf.theme.slug)"
          :title="themeName(shelf.theme, locale)"
          :paths="shelf.paths"
          :courses="shelf.courses"
          :to="localePath(`/catalog/theme/${shelf.theme.slug}`)"
        />

        <div v-if="!hasAnything" class="w-full max-w-6xl mx-auto p-6">
          <CatalogIdeas about="courses" icon="i-ri-search-line" :text="search ? $t('catalog.noResults', { q: search }) : $t('catalog.empty')">
          <DsButton v-if="search || activeCount" variant="soft" color="neutral" icon="i-ri-close-line" :to="localePath('/catalog')">
            {{ activeCount ? $t('catalog.filters.reset') : $t('catalog.filters.clearSearch') }}
          </DsButton>
          </CatalogIdeas>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { CatalogSections } from '~~/server/api/catalog/sections.get';
import type { MontageCard } from '#shared/types/school';
import { MONTAGES_PER_PAGE } from '#shared/types/school';

const { t, locale } = useI18n();
const localePath = useLocalePath();
const toast = useToast();
useHead({ title: () => t('catalog.title') });

const { filters, search, activeCount } = useCourseFilters();
const { openColumnId, close } = useCatalogBoard();
const filtersOpen = useCatalogFiltersOpen();
// The board starts afresh at each visit: no course left open, the filters put away.
// Also when leaving, as the shop has the same columns.
function resetPage() {
  close();
  filtersOpen.value = false;
}
resetPage();
onBeforeUnmount(resetPage);
const tags = useCatalogTags();
const board = useTemplateRef<HTMLElement>('board');

const query = computed(() => ({
  q: search.value || undefined,
  shelf: filters.value.boardShelf || undefined,
  workshop: filters.value.workshop || undefined,
  level: filters.value.level || undefined,
  theme: filters.value.theme || undefined,
  language: filters.value.language || undefined,
  access: filters.value.access || undefined,
  duration: filters.value.duration || undefined,
  sort: filters.value.sort === 'recent' ? undefined : filters.value.sort,
}));

const { data: sections, pending, error } = await useFetch<CatalogSections>('/api/catalog/sections', { key: 'catalog-sections', query });

// A search or a filter has one column of results in place of the featured one.
const featuredPaths = computed(() => (sections.value?.results ? [] : sections.value?.paths ?? []).filter(path => path.featured));
const hasFeatured = computed(() => (sections.value?.featured.length ?? 0) + featuredPaths.value.length > 0);

// The lives have no theme, so no column of their own: they come first among the latest,
// or the results. They have a title and a workshop: any other filter puts them away.
const { lives } = useOpenLives();
const shownLives = computed(() => {
  const { workshop, boardShelf, level, theme, language, access, duration } = filters.value;
  if (boardShelf || level || theme || language || access || duration) return [];
  const q = search.value.toLowerCase();
  return lives.value.filter(live => (!workshop || live.workshop === workshop) && live.title.toLowerCase().includes(q));
});

const resultCount = computed(() =>
  (sections.value?.results?.length ?? 0) + (sections.value?.paths.length ?? 0) + shownLives.value.length);

// The montages after the first page, asked for with the button of their column.
const moreMontages = ref<MontageCard[]>([]);
const loadingMontages = ref(false);
const montagesLeft = computed(() => (sections.value ? sections.value.montageCount - sections.value.montages.length - moreMontages.value.length : 0));
async function loadMontages() {
  const asked = query.value;
  loadingMontages.value = true;
  try {
    const page = 2 + Math.floor(moreMontages.value.length / MONTAGES_PER_PAGE);
    const next = await useMontages().community({ q: asked.q, theme: asked.theme, workshop: asked.workshop, page });
    if (asked === query.value) moreMontages.value.push(...next.items);
  } catch {
    toast.add({ title: t('catalog.error'), color: 'error' });
  } finally {
    loadingMontages.value = false;
  }
}

// A new search or filter starts from the first column, with no course left open.
watch(query, () => {
  close();
  moreMontages.value = [];
  board.value?.scrollTo({ left: 0 });
});

// The header shows the montages and the themes on the board as tags.
watchEffect(() => {
  const board = sections.value;
  tags.value = [
    ...(board?.montages.length ? [{ id: CATALOG_MONTAGES_ID, name: t('catalog.montages.title') }] : []),
    ...(board?.shelves ?? []).map(shelf => ({ id: catalogColumnId(shelf.theme.slug), name: themeName(shelf.theme, locale.value) })),
  ];
});

const hasAnything = computed(() =>
  !!sections.value && (shownLives.value.length || sections.value.results?.length || sections.value.featured.length || sections.value.latest.length
    || sections.value.paths.length || sections.value.montages.length || sections.value.shelves.length));
</script>

<style scoped lang="css">
@reference "tailwindcss";
@variant dark (&:where(.dark, .dark *));

.catalog-page {
  @apply flex flex-col w-full;
}

.catalog-board {
  @apply flex flex-row items-stretch w-full overflow-x-auto flex-1 min-h-0 transition-opacity;
  /* The board scrolls sideways but hides its own scrollbar: the header tags and
     the trackpad/shift-wheel move between columns; each column keeps its own. */
  scrollbar-width: none;
  -ms-overflow-style: none;
}
/* A tag of the header brings its column beside the pinned one, not under it. */
@media (min-width: 768px) {
  .catalog-board.has-pinned { scroll-padding-left: clamp(300px, 27.5vw, 440px); }
}
.catalog-board::-webkit-scrollbar {
  display: none;
}

.board-col-skeleton {
  flex: none;
  width: clamp(300px, 27.5vw, 440px);
  @apply flex flex-col gap-5 px-4 pt-5 border-r border-gray-200 dark:border-gray-800;
}
</style>
