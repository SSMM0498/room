<template>
  <div class="w-full max-w-6xl mx-auto p-6 flex flex-col gap-6">
    <header>
      <h1 class="text-2xl font-semibold">{{ $t('admin.title') }}</h1>
      <p class="text-muted">{{ $t('admin.subtitle') }}</p>
    </header>
    <DsTabs v-model="tab" :items="tabs" :content="false" />
    <AdminMetrics v-if="tab === 'metrics'" />
    <AdminQueue v-else-if="tab === 'queue'" />
    <AdminReports v-else-if="tab === 'reports'" />
    <AdminUsers v-else-if="tab === 'users'" />
    <AdminThemes v-else-if="tab === 'themes'" />
    <AdminCatalog v-else-if="tab === 'catalog'" />
    <AdminAudit v-else-if="tab === 'audit'" />
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'admin' });
const { t } = useI18n();
const route = useRoute();
const router = useRouter();
useHead({ title: t('admin.title') });

const ids = ['metrics', 'queue', 'reports', 'users', 'themes', 'catalog', 'audit'];
const tabs = computed(() => ids.map(id => ({ label: t(`admin.tabs.${id}`), value: id })));
// The tab lives in the URL so that a reload or a shared link lands on the same one.
const tab = computed({
  get: () => (ids.includes(String(route.query.tab)) ? String(route.query.tab) : 'metrics'),
  set: (value: string) => { router.replace({ query: { tab: value } }); },
});
</script>
