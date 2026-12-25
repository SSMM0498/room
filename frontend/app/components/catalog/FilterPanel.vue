<template>
  <!-- The filters of the board: a full-width strip that slides out from under
       the header and pushes the columns down. Opened by the header button. -->
  <div id="catalog-filters" class="panel" :class="{ open }" :inert="!open">
    <div class="min-h-0 overflow-hidden">
      <div class="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-default bg-default max-sm:grid max-sm:grid-cols-2">
        <DsTabs
          class="max-sm:col-span-2" :model-value="filters.boardShelf || ALL" :items="shelfItems" :content="false"
          @update:model-value="setFilters({ shelf: clean($event) })" />
        <DsSelect
          v-for="select in selects" :key="select.key" class="w-full sm:flex-1 sm:min-w-28 sm:max-w-38" :aria-label="$t(`catalog.filters.${select.key}`)"
          :model-value="filters[select.key] || ALL" :items="select.items" @update:model-value="setFilters({ [select.key]: clean($event) })" />
        <DsSelect
          class="w-full sm:flex-1 sm:min-w-28 sm:max-w-38" :aria-label="$t('catalog.filters.sort')" :model-value="filters.sort" :items="sortItems"
          @update:model-value="setFilters({ sort: $event === 'recent' ? null : String($event) })" />
        <!-- An icon alone, so that the filters keep to one row on a laptop. -->
        <DsButton
          v-if="activeCount" variant="ghost" color="neutral" icon="i-heroicons-arrow-path-20-solid"
          :aria-label="$t('catalog.filters.reset')" :title="$t('catalog.filters.reset')" @click="resetBoard()" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { Theme } from '#shared/types/school';
import { LANGUAGES, LEVELS } from '#shared/types/school';

const { t, locale } = useI18n();
const { filters, setFilters, resetBoard, activeCount } = useCourseFilters();
const open = useCatalogFiltersOpen();

// The select cannot hold an empty value for "any": a sentinel stands for it.
const ALL = '_all';
const clean = (value: unknown) => (value === ALL ? null : String(value));

const { data: themes } = await useFetch<Theme[]>('/api/themes', { key: 'catalog-themes' });

const shelfItems = computed(() => [
  { value: ALL, label: t('catalog.filters.anyShelf') },
  { value: 'official', label: t('catalog.shelves.official') },
  { value: 'community', label: t('catalog.shelves.community') },
]);
const selects = computed(() => [
  { key: 'workshop' as const, items: [{ value: ALL, label: t('catalog.filters.anyWorkshop') }, ...['arduino', 'design'].map(w => ({ value: w, label: t(`catalog.workshop.${w}`) }))] },
  { key: 'theme' as const, items: [{ value: ALL, label: t('catalog.filters.anyTheme') }, ...(themes.value ?? []).map(theme => ({ value: theme.slug, label: themeName(theme, locale.value) }))] },
  { key: 'level' as const, items: [{ value: ALL, label: t('catalog.filters.anyLevel') }, ...LEVELS.map(l => ({ value: l, label: t(`catalog.level.${l}`) }))] },
  { key: 'duration' as const, items: [{ value: ALL, label: t('catalog.filters.anyDuration') }, ...['short', 'medium', 'long'].map(d => ({ value: d, label: t(`catalog.duration.${d}`) }))] },
  { key: 'language' as const, items: [{ value: ALL, label: t('catalog.filters.anyLanguage') }, ...LANGUAGES.map(l => ({ value: l, label: t(`catalog.language.${l}`) }))] },
  { key: 'access' as const, items: [{ value: ALL, label: t('catalog.filters.anyAccess') }, ...['free', 'premium'].map(a => ({ value: a, label: t(`catalog.access.${a}`) }))] },
]);
const sortItems = computed(() => ['recent', 'popular', 'useful'].map(s => ({ value: s, label: t(`catalog.sort.${s}`) })));
</script>

<style scoped>
/* The row grows from nothing to the height of its content. */
.panel {
  display: grid;
  grid-template-rows: 0fr;
  flex: none;
  transition: grid-template-rows 0.3s ease;
}
.panel.open {
  grid-template-rows: 1fr;
}
@media (prefers-reduced-motion: reduce) {
  .panel { transition: none; }
}
</style>
