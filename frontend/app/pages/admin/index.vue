<template>
  <div class="w-full max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
    <DsHeading :title="$t('admin.title')" :subtitle="$t('admin.subtitle')" />
    <div class="flex flex-col md:flex-row md:items-start gap-6 lg:gap-8">
      <DsTabs v-model="tab" :items="tabs" :content="false" orientation="vertical" class="hidden md:flex w-48 shrink-0" />
      <DsSelect v-model="tab" :items="tabs" class="md:hidden w-full" />
      <div class="flex-1 min-w-0">
        <AdminMetrics v-if="tab === 'metrics'" />
        <AdminAudience v-else-if="tab === 'audience'" />
        <AdminErrors v-else-if="tab === 'errors'" />
        <AdminQueue v-else-if="tab === 'queue'" />
        <AdminReports v-else-if="tab === 'reports'" />
        <AdminUsers v-else-if="tab === 'users'" />
        <AdminThemes v-else-if="tab === 'themes'" />
        <AdminCatalog v-else-if="tab === 'catalog'" />
        <AdminShop v-else-if="tab === 'shop'" />
        <AdminOrders v-else-if="tab === 'orders'" />
        <AdminAudit v-else-if="tab === 'audit'" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'admin' });
const { t } = useI18n();
const route = useRoute();
const router = useRouter();
useHead({ title: t('admin.title') });

const icons: Record<string, string> = {
  metrics: 'i-lucide-chart-column',
  audience: 'i-lucide-activity',
  errors: 'i-lucide-bug',
  queue: 'i-lucide-inbox',
  reports: 'i-lucide-flag',
  users: 'i-lucide-users',
  themes: 'i-lucide-tags',
  catalog: 'i-lucide-library',
  shop: 'i-lucide-shopping-bag',
  orders: 'i-lucide-truck',
  audit: 'i-lucide-scroll-text',
};
const ids = Object.keys(icons);
const tabs = computed(() => ids.map(id => ({ label: t(`admin.tabs.${id}`), value: id, icon: icons[id] })));
// The tab lives in the URL so that a reload or a shared link lands on the same one.
const tab = computed({
  get: () => (ids.includes(String(route.query.tab)) ? String(route.query.tab) : 'metrics'),
  set: (value: string) => { router.replace({ query: { tab: value } }); },
});
</script>
