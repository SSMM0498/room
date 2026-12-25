<template>
  <div class="flex flex-col w-full divide-y divide-default">
    <details v-for="(item, i) in items" :key="i" :open="item.defaultOpen" class="group py-4">
      <summary class="flex items-center justify-between gap-4 cursor-pointer list-none text-lg font-semibold [&::-webkit-details-marker]:hidden">
        {{ item.label }}
        <Icon name="i-ri-arrow-down-s-line" class="size-5 shrink-0 text-muted transition-transform group-open:rotate-180" />
      </summary>
      <p class="pt-3 text-muted leading-relaxed">{{ item.content }}</p>
    </details>
  </div>
</template>

<script setup lang="ts">
defineProps<{ items: { label: string; content: string; defaultOpen?: boolean }[] }>();
</script>
