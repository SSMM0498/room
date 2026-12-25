<template>
  <div class="flex flex-col gap-4">
    <p v-if="!data" class="text-muted">{{ $t('admin.loading') }}</p>
    <p v-else-if="!data.items.length" class="text-muted">{{ $t('admin.audit.empty') }}</p>
    <div v-else class="flex flex-col divide-y divide-default border border-default rounded-lg">
      <div v-for="entry in data.items" :key="entry.id" class="p-3 text-sm flex flex-col gap-1">
        <p>
          <b>@{{ entry.actor.username }}</b> · <code>{{ entry.action }}</code>
          <span v-if="entry.target_type" class="text-muted"> · {{ entry.target_type }} {{ entry.target_id }}</span>
        </p>
        <p class="text-muted">{{ new Date(entry.created).toLocaleString(locale) }}</p>
        <pre v-if="entry.details" class="text-xs bg-elevated rounded p-2 overflow-auto">{{ JSON.stringify(entry.details) }}</pre>
      </div>
    </div>
    <DsPagination v-if="data && data.totalPages > 1" v-model:page="page" :total="data.totalItems" :items-per-page="data.perPage" />
  </div>
</template>

<script setup lang="ts">
const { locale } = useI18n();
const page = ref(1);
const { data } = await useAsyncData('admin-audit', () => useAdmin().audit(page.value), { server: false, watch: [page] });
</script>
