<template>
  <!-- A product, with the look of a course card: the pastel top is the link to its
       page, the white bottom has the price and the button. -->
  <article class="relative shrink-0 flex flex-col rounded-card bg-default dark:bg-elevated shadow-card hover:shadow-card-hover transition overflow-hidden">
    <div class="grow relative p-5 flex flex-col gap-4" :style="{ backgroundColor: COURSE_COLOR_STYLES[product.color].bg }">
      <div class="flex items-center justify-between gap-2">
        <DsTag class="bg-white text-ink" :icon="product.category === 'kit' ? 'i-ri-inbox-archive-line' : 'i-ri-cpu-line'">{{ $t(`shop.category.${product.category}`) }}</DsTag>
        <ShopStockTag :stock="product.stock" />
      </div>
      <ShopPicture :product="product" class="h-36 w-full" />
      <h3 class="text-2xl font-extrabold leading-tight text-ink line-clamp-2">
        <NuxtLink :to="localePath(`/shop/${product.slug}`)" class="after:absolute after:inset-0">{{ productName(product, locale) }}</NuxtLink>
      </h3>
    </div>
    <div class="flex items-center justify-between gap-3 p-5">
      <div class="min-w-0">
        <p class="text-base font-extrabold">{{ formatPrice(product.price, locale) }}</p>
        <p class="text-sm text-muted truncate">{{ product.category === 'kit' ? $t('shop.pieces', pieces) : themeLabel }}</p>
      </div>
      <ShopAddButton :product="product" />
    </div>
  </article>
</template>

<script setup lang="ts">
import type { Product } from '#shared/types/shop';

const props = defineProps<{ product: Product }>();
const { locale } = useI18n();
const localePath = useLocalePath();
const pieces = computed(() => props.product.contents.reduce((sum, line) => sum + line.count, 0));
const themeLabel = computed(() => (props.product.themes[0] ? themeName(props.product.themes[0], locale.value) : ''));
</script>
