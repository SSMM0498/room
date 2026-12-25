<template>
  <!-- Like the page of a course: a pastel top over the whole width, then the rest. -->
  <div v-if="product" class="w-full">
    <header :style="{ backgroundColor: COURSE_COLOR_STYLES[product.color].bg }">
      <div class="w-full max-w-6xl mx-auto px-4 sm:px-6 pt-6 pb-8 sm:pb-10 grid gap-8 md:grid-cols-[1fr_320px] items-center">
        <div class="flex flex-col gap-5 min-w-0">
          <CatalogBackLink ink to="/shop" :label="$t('shop.title')" />
          <div class="flex flex-wrap gap-2">
            <DsTag class="bg-white text-ink">{{ $t(`shop.category.${product.category}`) }}</DsTag>
            <ShopStockTag :stock="product.stock" />
            <DsTag v-for="theme in product.themes" :key="theme.id" variant="outline" class="text-ink">{{ themeName(theme, locale) }}</DsTag>
          </div>
          <h1 class="text-3xl sm:text-4xl font-extrabold leading-tight text-ink break-words">{{ name }}</h1>
          <p class="max-w-2xl text-ink/75 whitespace-pre-line">{{ productAbout(product, locale) }}</p>
          <div class="flex flex-wrap items-center gap-5">
            <p class="text-3xl font-extrabold text-ink">{{ formatPrice(product.price, locale) }}</p>
            <ShopAddButton :product="product" size="lg" />
          </div>
        </div>
        <ShopPicture :product="product" class="h-56 md:h-64 w-full" />
      </div>
    </header>

    <div class="w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 pb-16 flex flex-col gap-10">
      <section v-if="contents.length" class="flex flex-col gap-4">
        <DsHeading :level="2" :title="$t('shop.contents')" />
        <ul class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <li v-for="line in contents" :key="line.product.slug">
            <NuxtLink :to="localePath(`/shop/${line.product.slug}`)" class="flex items-center gap-3 rounded-2xl border border-default p-3 hover:bg-elevated transition">
              <span class="grid place-items-center size-14 shrink-0 rounded-xl bg-white border border-default p-2"><ShopPicture :product="line.product" class="size-full" /></span>
              <span class="grow min-w-0 font-medium">{{ productName(line.product, locale) }}</span>
              <span class="text-muted shrink-0">&times; {{ line.count }}</span>
            </NuxtLink>
          </li>
        </ul>
      </section>

      <section v-if="product.courses.length" class="flex flex-col gap-4">
        <DsHeading :level="2" :title="$t('shop.courses')" />
        <div class="grid gap-5 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
          <CatalogCourseCardDS v-for="course in product.courses" :key="course.id" :course="course" />
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { ProductDetail } from '#shared/types/shop';

const route = useRoute();
const { locale } = useI18n();
const localePath = useLocalePath();

const [{ data: product, error }, { data: products }] = await Promise.all([
  useFetch<ProductDetail>(() => `/api/shop/products/${route.params.slug}`, { key: () => `product-${route.params.slug}` }),
  useProducts(),
]);
if (error.value || !product.value) throw createError({ statusCode: 404, statusMessage: 'Not found', fatal: true });

const name = computed(() => (product.value ? productName(product.value, locale.value) : ''));
const contents = computed(() => (product.value?.contents ?? []).flatMap(({ slug, count }) => {
  const found = products.value.find(p => p.slug === slug);
  return found ? [{ product: found, count }] : [];
}));

useTrailTitle(name);
useHead({ title: name, meta: [{ name: 'description', content: () => (product.value ? productAbout(product.value, locale.value) : '') }] });
</script>
