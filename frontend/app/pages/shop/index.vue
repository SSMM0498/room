<template>
  <!-- The shop is a board like the catalog: the kits stay on the left, then one column
       of components per theme. The header shows the columns as tags. -->
  <div
    class="flex items-stretch w-full board-page overflow-x-auto no-scrollbar"
    :class="{ 'md:scroll-pl-[clamp(300px,27.5vw,440px)]': kits.length }">
    <template v-if="status === 'pending' && !products.length">
      <section v-for="n in 4" :key="n" class="flex-none w-[clamp(300px,27.5vw,440px)] flex flex-col gap-5 px-4 pt-5 border-r border-default">
        <DsSkeleton class="h-8 w-40 mb-2" />
        <DsSkeleton v-for="c in 3" :key="c" class="h-80 w-full shrink-0" />
      </section>
    </template>
    <p v-else-if="error" class="p-6 text-error">{{ $t('shop.error') }}</p>
    <div v-else-if="!products.length" class="w-full max-w-6xl mx-auto p-6"><CatalogIdeas about="courses" icon="i-ri-shopping-bag-3-line" :text="$t('shop.empty')" /></div>
    <template v-else>
      <CatalogBoardColumn v-if="kits.length" :id="KITS_ID" pinned :title="$t('shop.kits')">
        <ShopProductCard v-for="product in kits" :key="product.id" :product="product" />
      </CatalogBoardColumn>
      <CatalogBoardColumn v-for="column in columns" :id="column.id" :key="column.id" :title="column.name">
        <ShopProductCard v-for="product in column.products" :key="product.id" :product="product" />
      </CatalogBoardColumn>
    </template>
  </div>
</template>

<script setup lang="ts">
import type { Product } from '#shared/types/shop';

const KITS_ID = 'shop-col-kits';
const { t, locale } = useI18n();
useHead({ title: () => t('shop.title') });

// A course left open on the catalog would keep the columns dimmed.
useCatalogBoard().close();
const tags = useCatalogTags();
const { data: products, status, error } = await useProducts();

const kits = computed(() => products.value.filter(product => product.category === 'kit'));
const columns = computed(() => {
  const found = new Map<string, { id: string; name: string; products: Product[] }>();
  for (const product of products.value) {
    if (product.category === 'kit') continue;
    // Without a theme, a component still has its place.
    const names = product.themes.length ? product.themes.map(theme => [theme.slug, themeName(theme, locale.value)]) : [['other', t('shop.other')]];
    for (const [slug, name] of names as [string, string][]) {
      const column = found.get(slug) ?? { id: `shop-col-${slug}`, name, products: [] };
      column.products.push(product);
      found.set(slug, column);
    }
  }
  return [...found.values()];
});

watchEffect(() => {
  tags.value = [
    ...(kits.value.length ? [{ id: KITS_ID, name: t('shop.kits') }] : []),
    ...columns.value.map(({ id, name }) => ({ id, name })),
  ];
});
</script>
