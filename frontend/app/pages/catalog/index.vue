<template>
  <!-- The catalog is a horizontal board of columns: Featured, Latest, then one
       column per theme. Each column scrolls vertically on its own. -->
  <div class="catalog-board">
    <template v-if="pending">
      <section v-for="n in 4" :key="n" class="board-col-skeleton">
        <USkeleton class="h-8 w-40 mb-2" />
        <USkeleton v-for="c in 3" :key="c" class="h-80 w-full shrink-0" />
      </section>
    </template>

    <div v-else-if="error" class="p-6 text-error">{{ $t('catalog.error') }}</div>

    <template v-else-if="sections">
      <CatalogBoardColumn
        v-if="sections.featured.length"
        :id="CATALOG_FEATURED_ID"
        :title="$t('catalog.sections.featured')"
        :courses="sections.featured"
      />
      <CatalogBoardColumn
        v-if="sections.latest.length"
        :id="CATALOG_LATEST_ID"
        :title="$t('catalog.sections.latest')"
        :courses="sections.latest"
      />
      <CatalogBoardColumn
        v-for="shelf in sections.shelves"
        :key="shelf.theme.id"
        :id="catalogColumnId(shelf.theme.slug)"
        :title="themeName(shelf.theme, locale)"
        :courses="shelf.courses"
        :to="localePath(`/catalog/theme/${shelf.theme.slug}`)"
      />

      <div v-if="!hasAnything" class="p-6 text-muted">{{ $t('catalog.empty') }}</div>
    </template>
  </div>
</template>

<script setup lang="ts">
import type { CatalogSections } from '~~/server/api/catalog/sections.get';

const { t, locale } = useI18n();
const localePath = useLocalePath();
useHead({ title: () => t('catalog.title') });

const { data: sections, pending, error } = await useFetch<CatalogSections>('/api/catalog/sections', { key: 'catalog-sections' });

const hasAnything = computed(() =>
  !!sections.value && (sections.value.featured.length || sections.value.latest.length || sections.value.shelves.length));
</script>

<style scoped lang="css">
@reference "tailwindcss";
@variant dark (&:where(.dark, .dark *));

.catalog-board {
  @apply flex flex-row items-stretch w-full overflow-x-auto;
  height: calc(100vh - 85px);
  /* The board scrolls sideways but hides its own scrollbar: the header tags and
     the trackpad/shift-wheel move between columns; each column keeps its own. */
  scrollbar-width: none;
  -ms-overflow-style: none;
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
