<template>
  <div class="flex flex-col gap-6">
    <p v-if="!metrics" class="text-muted">{{ $t('admin.loading') }}</p>
    <template v-else>
      <div class="grid gap-4 grid-cols-[repeat(auto-fill,minmax(200px,1fr))]">
        <DsCard v-for="tile in tiles" :key="tile.label">
          <p class="text-sm text-muted">{{ tile.label }}</p>
          <p class="text-3xl font-semibold">{{ tile.value }}</p>
        </DsCard>
      </div>
      <DsCard>
        <template #header><h3 class="font-medium">{{ $t('admin.metrics.contentByStatus') }}</h3></template>
        <ul class="flex flex-wrap gap-4">
          <li v-for="(count, status) in metrics.contentByStatus" :key="status">
            {{ $t(`community.status.${status}`) }}: <b>{{ count }}</b>
          </li>
        </ul>
      </DsCard>
    </template>
  </div>
</template>

<script setup lang="ts">
const { t } = useI18n();
const { data: metrics } = await useAsyncData('admin-metrics', () => useAdmin().metrics(), { server: false });

const tiles = computed(() => {
  const m = metrics.value;
  if (!m) return [];
  return [
    { label: t('admin.metrics.signupsTotal'), value: m.signups.total },
    { label: t('admin.metrics.signups7'), value: m.signups.last7 },
    { label: t('admin.metrics.signups30'), value: m.signups.last30 },
    { label: t('admin.metrics.active7'), value: m.activeLearners.last7 },
    { label: t('admin.metrics.active30'), value: m.activeLearners.last30 },
    { label: t('admin.metrics.started'), value: m.coursesStarted },
    { label: t('admin.metrics.completed'), value: m.coursesCompleted },
  ];
});
</script>
