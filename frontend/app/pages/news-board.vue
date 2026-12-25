<script setup lang="ts">
/**
 * Playground — the same board again, this time as a news site.
 *
 * Only three things changed from `shop.vue`: the items, the definition, and what
 * the card renders. The layout, the expansion and the filter bar are untouched.
 */
import type { BoardDefinition, BoardItem } from '#board/types'

definePageMeta({ layout: false })

interface Article extends BoardItem {
  headline: string
  standfirst: string
  section: string
  topics: string[]
  byline: string
  format: 'report' | 'analysis' | 'interview'
  minutes: number
  publishedAt: string
}

const ARTICLES: Article[] = [
  { id: 'a1', headline: 'The grid holds', standfirst: 'Three winters of margin calls, and the operators are still standing.', section: 'Energy', topics: ['grid', 'policy'], byline: 'R. Okafor', format: 'report', minutes: 9, publishedAt: '2026-09-21' },
  { id: 'a2', headline: 'What the auction told us', standfirst: 'Capacity cleared below forecast for the first time since 2023.', section: 'Energy', topics: ['grid'], byline: 'M. Lindqvist', format: 'analysis', minutes: 14, publishedAt: '2026-09-18' },
  { id: 'a3', headline: 'A port without cranes', standfirst: 'Automation arrived late, then all at once.', section: 'Trade', topics: ['logistics'], byline: 'J. Amari', format: 'report', minutes: 6, publishedAt: '2026-09-22' },
  { id: 'a4', headline: '"We stopped forecasting"', standfirst: 'The chief economist on planning without a baseline.', section: 'Trade', topics: ['policy'], byline: 'S. Duarte', format: 'interview', minutes: 21, publishedAt: '2026-09-12' },
  { id: 'a5', headline: 'Rewriting the rulebook', standfirst: 'The draft regulation, read closely.', section: 'Policy', topics: ['policy', 'regulation'], byline: 'R. Okafor', format: 'analysis', minutes: 18, publishedAt: '2026-09-20' },
  { id: 'a6', headline: 'Notes from the hearing', standfirst: 'Six hours, four witnesses, one admission.', section: 'Policy', topics: ['regulation'], byline: 'T. Beaumont', format: 'report', minutes: 4, publishedAt: '2026-09-23' },
]

const newsBoard: BoardDefinition<Article> = {
  columnPrefix: '',
  filtersLabel: 'Filters',
  searchLabel: 'Search the archive…',
  emptyLabel: 'No article matches your filters.',
  allLabel: 'All of it',

  searchFields: [
    { weight: 8, text: article => article.headline },
    { weight: 4, text: article => [article.section, ...article.topics] },
    { weight: 2, text: article => article.byline },
    { weight: 1, text: article => article.standfirst },
  ],

  facets: [
    {
      key: 'format',
      label: 'Format',
      options: [
        { value: 'all', label: 'All' },
        { value: 'report', label: 'Report' },
        { value: 'analysis', label: 'Analysis' },
        { value: 'interview', label: 'Interview' },
      ],
      matches: (article, value) => article.format === value,
    },
    {
      key: 'length',
      label: 'Reading time',
      options: [
        { value: 'all', label: 'All' },
        { value: 'short', label: '< 10 min' },
        { value: 'long', label: '10 min +' },
      ],
      matches: (article, value) =>
        value === 'short' ? article.minutes < 10 : article.minutes >= 10,
    },
  ],

  sorts: [
    { value: 'relevance', label: 'Relevance' },
    { value: 'newest', label: 'Newest', compare: (a, b) => b.publishedAt.localeCompare(a.publishedAt) },
    { value: 'shortest', label: 'Shortest', compare: (a, b) => a.minutes - b.minutes },
  ],

  tieBreak: (a, b) => b.publishedAt.localeCompare(a.publishedAt),
}

const board = useBoard<Article>({ definition: newsBoard })
// Destructured so the template reads an unwrapped, correctly-typed `BoardColumn<Article>[]`.
const { visibleColumns } = board

board.columns.value = [
  boardColumn('front', [...ARTICLES].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, 3), {
    title: 'Front page',
  }),
  // One column per section, and one more per topic — an article carrying several
  // topics is listed under each of them.
  ...boardColumnsFrom(ARTICLES, {
    groupsOf: article => ({ key: `s-${article.section}`, title: article.section, to: `/news/${article.section.toLowerCase()}` }),
  }),
  ...boardColumnsFrom(ARTICLES, {
    groupsOf: article => article.topics.map(topic => ({ key: `t-${topic}`, title: `#${topic}` })),
    minItems: 2,
  }),
]
</script>

<template>
  <div class="news">
    <header class="news__header">
      <strong class="text-2xl">the wire</strong>
      <board-toolbar />
    </header>

    <board-root height="calc(100dvh - 60px)" pinned-width="18rem" column-width="24rem">
      <board-pinned default-collapsed>
        <div class="p-6 space-y-3">
          <h1 class="text-2xl font-semibold">
            Today
          </h1>
          <p class="text-sm text-gray-500">
            {{ ARTICLES.length }} pieces across {{ visibleColumns.length }} columns.
          </p>
        </div>
      </board-pinned>

      <board-column v-for="column in visibleColumns" :key="column.key" :column="column">
        <board-card
          v-for="article in column.items"
          :key="article.id"
          :item="article"
          media-height="180px"
          expanded-media-height="320px"
        >
          <template #media>
            <div class="news__media">
              {{ article.section }}
            </div>
          </template>

          <template #collapsed>
            <h3 class="text-2xl font-medium leading-tight">
              {{ article.headline }}
            </h3>
            <p class="text-gray-500">
              {{ article.standfirst }}
            </p>
            <p class="text-xs uppercase tracking-wide text-gray-400 mt-2">
              {{ article.byline }} · {{ article.minutes }} min · {{ article.format }}
            </p>
          </template>

          <template #expanded>
            <h3 class="text-4xl font-semibold leading-tight mb-3">
              {{ article.headline }}
            </h3>
            <p class="text-xl text-gray-500 mb-4">
              {{ article.standfirst }}
            </p>
            <p class="text-sm">
              By {{ article.byline }} — {{ article.publishedAt }}
            </p>
          </template>
        </board-card>
      </board-column>
    </board-root>
  </div>
</template>

<style scoped lang="css">
.news__header {
  display: flex;
  height: 60px;
  align-items: center;
  gap: 1rem;
  padding-inline: 1rem;
  border-bottom: 1px solid var(--board-border, #e5e7eb);
}

/* Placeholder art, themed off the board's own tokens rather than utilities. */
.news__media {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  font-size: 1.5rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: var(--board-muted, #6b7280);
  background: color-mix(in oklch, var(--board-muted, #6b7280) 15%, var(--board-surface, #ffffff));
}
</style>
