<template>
  <!-- One order, for its buyer and for the administration; the slot holds the actions. -->
  <article class="flex flex-col gap-4 rounded-card bg-default dark:bg-elevated shadow-card p-5" data-testid="order">
    <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
      <h2 class="text-lg font-extrabold">{{ order.number }}</h2>
      <DsTag :color="COLORS[order.status]">{{ $t(`shop.orders.status.${order.status}`) }}</DsTag>
      <span class="text-sm text-muted">{{ new Date(order.created).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }) }}</span>
      <span class="ml-auto text-lg font-extrabold">{{ formatPrice(order.total, locale, order.currency) }}</span>
    </div>
    <ul class="flex flex-col gap-1 text-sm">
      <li v-for="line in order.lines" :key="line.product" class="flex justify-between gap-4">
        <span>{{ productName(line, locale) }} <span class="text-muted">&times; {{ line.count }}</span></span>
        <span class="text-muted">{{ formatPrice(line.price * line.count, locale, order.currency) }}</span>
      </li>
    </ul>
    <div class="flex flex-wrap items-end justify-between gap-4 border-t border-default pt-4">
      <address class="not-italic text-sm text-muted whitespace-pre-line">{{ address }}</address>
      <div class="flex flex-wrap gap-2"><slot /></div>
    </div>
  </article>
</template>

<script setup lang="ts">
import type { DsColor } from '~/utils/ds';
import type { Order, OrderStatus } from '#shared/types/shop';

const props = defineProps<{ order: Order }>();
const { locale } = useI18n();
const COLORS: Record<OrderStatus, DsColor> = { received: 'info', confirmed: 'primary', shipped: 'warning', delivered: 'success', cancelled: 'neutral' };
const address = computed(() => {
  const d = props.order.delivery;
  return [d.name, d.address, `${d.postal} ${d.city}`.trim(), d.country, d.phone, d.note].filter(Boolean).join('\n');
});
</script>
