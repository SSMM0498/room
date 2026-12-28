<template>
  <div class="w-full max-w-4xl mx-auto px-4 sm:px-6 py-8 pb-16 flex flex-col gap-6">
    <DsHeading :title="$t('shop.orders.title')" :subtitle="$t('shop.orders.subtitle')">
      <DsButton variant="soft" color="neutral" icon="i-ri-shopping-bag-3-line" :to="localePath('/shop')">{{ $t('shop.title') }}</DsButton>
    </DsHeading>
    <DsAlert v-if="problem || error" color="error" :title="problem || $t('shop.error')" />
    <CatalogIdeas v-if="!error && status !== 'pending' && !orders.length" about="products" icon="i-ri-truck-line" :text="$t('shop.orders.empty')" />
    <ShopOrderCard v-for="order in orders" :key="order.id" :order="order">
      <DsButton v-if="order.status === 'received'" size="sm" variant="outline" color="error" :loading="busy === order.id" @click="cancel(order.id)">
        {{ $t('shop.orders.cancel') }}
      </DsButton>
    </ShopOrderCard>
  </div>
</template>

<script setup lang="ts">
import type { Order } from '#shared/types/shop';

definePageMeta({ middleware: 'auth' });
const { t } = useI18n();
const localePath = useLocalePath();
useHead({ title: () => t('shop.orders.title') });

const { data: orders, status, error, refresh } = await useFetch<Order[]>('/api/shop/orders', { key: 'my-orders', default: () => [] });
const busy = ref('');
const problem = ref('');

async function cancel(id: string) {
  busy.value = id;
  problem.value = '';
  try {
    await $fetch(`/api/shop/orders/${id}/cancel`, { method: 'POST' });
  } catch {
    problem.value = t('shop.orders.cancelFailed');
  }
  await refresh();
  busy.value = '';
}
</script>
