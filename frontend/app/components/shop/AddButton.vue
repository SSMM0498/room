<template>
  <DsButton :size="size" color="neutral" icon="i-ri-shopping-bag-3-line" :disabled="full" :aria-label="label" @click="add([{ product, count: 1 }])">
    {{ $t(product.stock ? 'shop.add' : 'shop.soldOut') }}
  </DsButton>
</template>

<script setup lang="ts">
import type { DsSize } from '~/utils/ds';
import type { Product } from '#shared/types/shop';

const props = withDefaults(defineProps<{ product: Product; size?: DsSize }>(), { size: 'md' });
const { t, locale } = useI18n();
const { add, countOf } = useCart();
const full = computed(() => countOf(props.product.slug) >= Math.min(props.product.stock, MAX_PER_LINE));
const label = computed(() => `${t(props.product.stock ? 'shop.add' : 'shop.soldOut')} : ${productName(props.product, locale.value)}`);
</script>
