<template>
  <div class="flex flex-col gap-4">
    <DsAlert v-if="problem" color="error" :title="problem" />
    <p v-if="!orders" class="text-muted">{{ $t('admin.loading') }}</p>
    <p v-else-if="!orders.items.length" class="text-muted">{{ $t('shop.admin.noOrders') }}</p>
    <ShopOrderCard v-for="order in orders?.items" :key="order.id" :order="order">
      <a v-if="order.buyer.email" :href="`mailto:${order.buyer.email}?subject=${encodeURIComponent(`rOOm ${order.number}`)}`" class="self-center text-sm underline">{{ order.buyer.email }}</a>
      <DsButton
        v-for="next in nextOrderStatuses(order.status)" :key="next" size="sm" :color="next === 'cancelled' ? 'error' : 'primary'"
        :variant="next === 'cancelled' ? 'outline' : 'solid'" :disabled="busy" @click="move(order.id, next)">
        {{ $t(`shop.admin.move.${next}`) }}
      </DsButton>
    </ShopOrderCard>
    <DsPagination v-if="orders && orders.totalPages > 1" v-model:page="page" :total="orders.totalItems" :items-per-page="orders.perPage" class="self-center" />
  </div>
</template>

<script setup lang="ts">
import type { OrderStatus } from '#shared/types/shop';
import { getApiErrorMessage } from '~/utils/api-error';

const { t } = useI18n();
const admin = useAdmin();
const page = ref(1);
const { data: orders, refresh } = await useAsyncData('admin-orders', () => admin.orders(page.value), { server: false, watch: [page] });

const busy = ref(false);
const problem = ref('');
async function move(id: string, status: OrderStatus) {
  busy.value = true;
  problem.value = '';
  try {
    await admin.moveOrder(id, status);
  } catch (error) {
    problem.value = getApiErrorMessage(error, t('community.error'));
  }
  await refresh();
  busy.value = false;
}
</script>
