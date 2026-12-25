<template>
  <DsTag v-if="!stock" color="error" variant="solid">{{ $t('shop.soldOut') }}</DsTag>
  <DsTag v-else-if="stock <= 5" color="warning" variant="solid">{{ $t('shop.lastOnes', { count: stock }) }}</DsTag>
  <DsTag v-else variant="outline" class="text-ink">{{ $t('shop.inStock') }}</DsTag>
</template>

<script setup lang="ts">
defineProps<{ stock: number }>();
</script>
