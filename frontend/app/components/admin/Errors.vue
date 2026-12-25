<template>
  <div class="flex flex-col gap-4">
    <DsSelect v-model="shown" :items="choices" class="w-40" />
    <DsAlert v-if="problem" color="error" :title="problem" />
    <p v-if="!data" class="text-muted">{{ $t('admin.loading') }}</p>
    <p v-else-if="!data.items.length" class="text-muted">{{ $t('admin.errors.empty') }}</p>
    <DsCard v-for="item in data?.items" :key="item.id">
      <div class="flex flex-col gap-2">
        <div class="flex flex-wrap items-center gap-2 text-sm text-muted">
          <DsTag variant="outline" color="neutral">{{ $t(`admin.errors.source.${item.source}`) }}</DsTag>
          <span>{{ $t('admin.errors.times', { n: item.count }, item.count) }}</span>
          <span>· {{ $t('admin.errors.last', { date: date(item.lastSeen) }) }}</span>
          <span>· {{ $t('admin.errors.since', { date: date(item.firstSeen) }) }}</span>
        </div>
        <p class="font-medium break-words">{{ item.message }}</p>
        <p v-if="item.place || item.browser" class="text-sm text-muted break-all">{{ [item.place, item.browser].filter(Boolean).join(' · ') }}</p>
        <details v-if="item.stack" class="text-sm">
          <summary class="cursor-pointer text-muted">{{ $t('admin.errors.stack') }}</summary>
          <pre class="mt-2 text-xs bg-elevated rounded p-2 overflow-auto max-h-72">{{ item.stack }}</pre>
        </details>
        <DsButton size="sm" variant="outline" color="neutral" class="self-start" @click="mark(item.id, !item.resolved)">
          {{ $t(item.resolved ? 'admin.errors.reopen' : 'admin.errors.resolve') }}
        </DsButton>
      </div>
    </DsCard>
    <DsPagination v-if="data && data.totalPages > 1" v-model:page="page" :total="data.totalItems" :items-per-page="data.perPage" />
  </div>
</template>

<script setup lang="ts">
import { getApiErrorMessage } from '~/utils/api-error';

const { t, locale } = useI18n();
const admin = useAdmin();
const page = ref(1);
const shown = ref('open');
const choices = computed(() => ['open', 'resolved'].map(value => ({ label: t(`admin.errors.${value}`), value })));
const { data, refresh } = await useAsyncData('admin-errors', () => admin.errors(page.value, shown.value === 'resolved'), { server: false, watch: [page, shown] });
watch(shown, () => { page.value = 1; });
const problem = ref('');
const date = (value: string) => new Date(value).toLocaleString(locale.value, { dateStyle: 'medium', timeStyle: 'short' });

async function mark(id: string, resolved: boolean) {
  problem.value = '';
  try {
    await admin.resolveError(id, resolved);
    await refresh();
  } catch (error) {
    problem.value = getApiErrorMessage(error, t('community.error'));
  }
}
</script>
