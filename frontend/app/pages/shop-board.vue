<script setup lang="ts">
/**
 * Playground — the same board, filled with products instead of courses.
 *
 * Self-contained: static data, no backend, its own header. Copy it into
 * `app/pages/` to open it.
 */
import type { BoardDefinition, BoardItem } from '#board/types'

definePageMeta({ layout: false })

interface Product extends BoardItem {
  name: string
  blurb: string
  brand: string
  category: string
  price: number
  inStock: boolean
  rating: number
  addedAt: string
}

const PRODUCTS: Product[] = [
  { id: 'p1', name: 'Aeron chair', blurb: 'Mesh office chair, <b>12-year</b> warranty.', brand: 'Herman Miller', category: 'Seating', price: 1290, inStock: true, rating: 4.8, addedAt: '2026-02-11' },
  { id: 'p2', name: 'Stool Ø38', blurb: 'Stackable oak stool.', brand: 'Artek', category: 'Seating', price: 210, inStock: false, rating: 4.4, addedAt: '2026-01-04' },
  { id: 'p3', name: 'Task lamp 265', blurb: 'Counterweighted wall lamp.', brand: 'Flos', category: 'Lighting', price: 780, inStock: true, rating: 4.6, addedAt: '2026-03-01' },
  { id: 'p4', name: 'Desk lamp Tolomeo', blurb: 'Aluminium arm, dimmable.', brand: 'Artemide', category: 'Lighting', price: 240, inStock: true, rating: 4.7, addedAt: '2026-02-20' },
  { id: 'p5', name: 'Clip lamp', blurb: 'Clamps onto a shelf.', brand: 'Muji', category: 'Lighting', price: 19, inStock: true, rating: 3.9, addedAt: '2026-03-14' },
  { id: 'p6', name: 'Standing desk', blurb: 'Electric, 60–125 cm.', brand: 'Fully', category: 'Desks', price: 690, inStock: true, rating: 4.5, addedAt: '2026-02-28' },
  { id: 'p7', name: 'Desk mat', blurb: 'Vegetable-tanned leather.', brand: 'Grovemade', category: 'Desks', price: 95, inStock: true, rating: 4.2, addedAt: '2026-01-19' },
  { id: 'p8', name: 'Cable tray', blurb: 'Under-desk, tool-free.', brand: 'Fully', category: 'Desks', price: 22, inStock: false, rating: 4.0, addedAt: '2026-03-06' },
]

const shopBoard: BoardDefinition<Product> = {
  filtersLabel: 'Filters',
  searchLabel: 'Search the shop…',
  emptyLabel: 'No product matches your filters.',
  allLabel: 'See all',

  searchFields: [
    { weight: 8, text: product => product.name },
    { weight: 4, text: product => [product.brand, product.category] },
    { weight: 1, text: product => product.blurb, html: true },
  ],

  facets: [
    {
      key: 'price',
      label: 'Price',
      options: [
        { value: 'all', label: 'All' },
        { value: 'under100', label: '< 100 €' },
        { value: 'under500', label: '< 500 €' },
      ],
      matches: (product, value) => product.price < (value === 'under100' ? 100 : 500),
    },
    {
      key: 'stock',
      label: 'Availability',
      options: [
        { value: 'all', label: 'All' },
        { value: 'in', label: 'In stock' },
      ],
      matches: product => product.inStock,
    },
  ],

  sorts: [
    { value: 'relevance', label: 'Relevance' },
    { value: 'cheapest', label: 'Cheapest', compare: (a, b) => a.price - b.price },
    { value: 'rating', label: 'Best rated', compare: (a, b) => b.rating - a.rating },
  ],

  tieBreak: (a, b) => b.addedAt.localeCompare(a.addedAt),
}

const board = useBoard<Product>({ definition: shopBoard })
// Destructured so the template reads an unwrapped, correctly-typed `BoardColumn<Product>[]`.
const { visibleColumns } = board

board.columns.value = [
  boardColumn('new', [...PRODUCTS].sort((a, b) => b.addedAt.localeCompare(a.addedAt)).slice(0, 4), {
    title: 'New in',
    to: '/shop/new',
  }),
  ...boardColumnsFrom(PRODUCTS, {
    groupsOf: product => ({
      key: product.category.toLowerCase(),
      title: product.category,
      to: `/shop/${product.category.toLowerCase()}`,
    }),
  }),
]
</script>

<template>
  <div class="shop">
    <header class="shop__header">
      <strong class="text-2xl">shop</strong>
      <board-toolbar />
    </header>

    <board-root height="calc(100dvh - 60px)" pinned-width="20rem">
      <board-pinned>
        <div class="p-6 space-y-3">
          <h1 class="text-2xl font-semibold">
            Workspace
          </h1>
          <p class="text-sm text-gray-500">
            Everything that goes on, under and above a desk. The panel holds the
            context of the listing; the columns hold the goods.
          </p>
        </div>
      </board-pinned>

      <board-column v-for="column in visibleColumns" :key="column.key" :column="column">
        <board-card v-for="product in column.items" :key="product.id" :item="product">
          <template #media>
            <div class="shop__media">
              {{ product.name.slice(0, 1) }}
            </div>
          </template>

          <template #collapsed>
            <p class="text-xs uppercase tracking-wide text-gray-500">
              {{ product.brand }}
            </p>
            <h3 class="text-2xl font-medium">
              {{ product.name }}
            </h3>
            <p class="text-lg">
              {{ product.price }} € · {{ product.inStock ? 'In stock' : 'Out of stock' }}
            </p>
          </template>

          <template #expanded="{ collapse }">
            <h3 class="text-3xl font-medium mb-2">
              {{ product.name }}
            </h3>
            <p class="mb-4" v-html="product.blurb" />
            <DsButton class="shop__cta" @click="collapse">
              Add to cart — {{ product.price }} €
            </DsButton>
          </template>
        </board-card>
      </board-column>
    </board-root>
  </div>
</template>

<style scoped lang="css">
.shop__header {
  display: flex;
  height: 60px;
  align-items: center;
  gap: 1rem;
  padding-inline: 1rem;
  border-bottom: 1px solid var(--board-border, #e5e7eb);
}

/* Placeholder art, themed off the board's own tokens rather than utilities. */
.shop__media {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  font-size: 4.5rem;
  font-weight: 700;
  color: var(--board-accent, #4767ff);
  background: color-mix(in oklch, var(--board-accent, #4767ff) 12%, var(--board-surface, #ffffff));
}

.shop__cta {
  align-self: flex-start;
}
</style>
