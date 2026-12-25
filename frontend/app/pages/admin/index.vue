<template>
  <div class="w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
    <DsHeading :title="$t('admin.title')" :subtitle="$t('admin.subtitle')" />
    <DsTabs v-model="tab" :items="tabs" :content="false" />
    <AdminMetrics v-if="tab === 'metrics'" />
    <AdminQueue v-else-if="tab === 'queue'" />
    <AdminReports v-else-if="tab === 'reports'" />
    <AdminUsers v-else-if="tab === 'users'" />
    <AdminThemes v-else-if="tab === 'themes'" />
    <AdminCatalog v-else-if="tab === 'catalog'" />
    <AdminShop v-else-if="tab === 'shop'" />
    <AdminOrders v-else-if="tab === 'orders'" />
    <AdminAudit v-else-if="tab === 'audit'" />
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'admin' });
const { t } = useI18n();
const route = useRoute();
const router = useRouter();
useHead({ title: t('admin.title') });

const ids = ['metrics', 'queue', 'reports', 'users', 'themes', 'catalog', 'shop', 'orders', 'audit'];
const tabs = computed(() => ids.map(id => ({ label: t(`admin.tabs.${id}`), value: id })));
// The tab lives in the URL so that a reload or a shared link lands on the same one.
const tab = computed({
  get: () => (ids.includes(String(route.query.tab)) ? String(route.query.tab) : 'metrics'),
  set: (value: string) => { router.replace({ query: { tab: value } }); },
});
</script>
