<template>
  <PaginationRoot v-slot="{ page: current }" v-model:page="page" :total="total" :items-per-page="itemsPerPage" :sibling-count="1" show-edges>
    <PaginationList v-slot="{ items }" class="flex items-center gap-1">
      <PaginationPrev as-child><DsButton icon="i-ri-arrow-left-s-line" size="sm" variant="ghost" color="neutral" /></PaginationPrev>
      <template v-for="(item, i) in items" :key="i">
        <PaginationListItem v-if="item.type === 'page'" :value="item.value" as-child>
          <DsButton size="sm" :variant="item.value === current ? 'solid' : 'ghost'" color="neutral" class="min-w-8 px-2">{{ item.value }}</DsButton>
        </PaginationListItem>
        <PaginationEllipsis v-else class="px-1 text-muted">…</PaginationEllipsis>
      </template>
      <PaginationNext as-child><DsButton icon="i-ri-arrow-right-s-line" size="sm" variant="ghost" color="neutral" /></PaginationNext>
    </PaginationList>
  </PaginationRoot>
</template>

<script setup lang="ts">
import { PaginationEllipsis, PaginationList, PaginationListItem, PaginationNext, PaginationPrev, PaginationRoot } from 'reka-ui';

defineProps<{ total: number; itemsPerPage: number }>();
const page = defineModel<number>('page', { default: 1 });
</script>
