<template>
  <!-- The parts a course uses, with their price when the shop has them. -->
  <div class="flex flex-col gap-4">
    <ul class="flex flex-col divide-y divide-default rounded-2xl border border-default">
      <li v-for="part in rows" :key="part.type" class="flex items-center gap-3 px-4 py-3">
        <span class="grid place-items-center size-11 shrink-0 rounded-xl bg-white border border-default p-1.5">
          <ShopPicture :product="{ category: 'component', part: part.type, contents: [] }" class="size-full" />
        </span>
        <span class="grow min-w-0">
          <NuxtLink v-if="part.product" :to="localePath(`/shop/${part.product.slug}`)" class="hover:underline">{{ part.name }}</NuxtLink>
          <template v-else>{{ part.name }}</template>
          <span class="text-muted"> &times; {{ part.count }}</span>
        </span>
        <span v-if="part.product" class="text-sm font-semibold shrink-0">{{ formatPrice(part.product.price * part.count, locale) }}</span>
      </li>
    </ul>
    <div v-if="onSale.length" class="flex flex-wrap items-center gap-3">
      <DsButton color="neutral" icon="i-ri-shopping-bag-3-line" @click="add(onSale)">
        {{ $t('shop.course.addAll', { price: formatPrice(total, locale) }) }}
      </DsButton>
      <DsButton variant="link" color="neutral" :to="localePath('/shop')">{{ $t('shop.course.kits') }}</DsButton>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { PartLine } from '#shared/types/school';
import { COMPONENT_CATALOG } from '~/lib/arduino/parts';

const props = defineProps<{ parts: PartLine[] }>();
const { locale } = useI18n();
const localePath = useLocalePath();
const { add } = useCart();
const { data: products } = useProducts();

const onSale = computed(() => productsOfParts(props.parts, products.value));
const total = computed(() => orderTotal(onSale.value.map(({ product, count }) => ({ price: product.price, count }))));
const rows = computed(() => props.parts.map((part) => {
  const item = COMPONENT_CATALOG.find(entry => entry.type === part.type);
  const product = onSale.value.find(line => line.product.part === part.type)?.product;
  const name = item ? (locale.value === 'fr' ? item.nameFr : item.nameEn) : part.label;
  return { ...part, product, name };
}));
</script>
