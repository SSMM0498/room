<template>
  <div class="flex flex-col gap-4">
    <UAlert v-if="problem" color="error" variant="subtle" :title="problem" />
    <p v-if="!queue" class="text-muted">{{ $t('admin.loading') }}</p>
    <p v-else-if="!queue.reports.length" class="text-muted">{{ $t('admin.reports.empty') }}</p>
    <UCard v-for="report in queue?.reports" :key="report.id">
      <div class="flex flex-col gap-2">
        <div class="flex flex-wrap items-center gap-2">
          <UBadge variant="outline" color="neutral">{{ $t(`admin.reports.target.${report.target_type}`) }}</UBadge>
          <span class="font-medium">{{ report.target_title || $t('admin.reports.gone') }}</span>
          <span class="text-sm text-muted">
            {{ report.reporter ? `@${report.reporter.username}` : '' }} · {{ new Date(report.created).toLocaleDateString(locale) }}
          </span>
        </div>
        <p class="whitespace-pre-line text-sm">{{ report.reason }}</p>
        <div class="flex flex-wrap gap-2">
          <UButton size="sm" color="error" variant="outline" @click="close(report.id, 'resolved', 'remove')">{{ $t(`admin.reports.remove.${report.target_type}`) }}</UButton>
          <UButton size="sm" variant="outline" color="neutral" @click="close(report.id, 'resolved')">{{ $t('admin.reports.resolve') }}</UButton>
          <UButton size="sm" variant="ghost" color="neutral" @click="close(report.id, 'dismissed')">{{ $t('admin.reports.dismiss') }}</UButton>
        </div>
      </div>
    </UCard>
  </div>
</template>

<script setup lang="ts">
import { getApiErrorMessage } from '~/utils/api-error';

const { t, locale } = useI18n();
const admin = useAdmin();
const { data: queue, refresh } = await useAsyncData('admin-reports', () => admin.queue(), { server: false });
const problem = ref('');

async function close(id: string, status: 'resolved' | 'dismissed', action?: 'remove') {
  problem.value = '';
  try {
    await admin.closeReport(id, status, action);
    await refresh();
  } catch (error) {
    problem.value = getApiErrorMessage(error, t('community.error'));
  }
}
</script>
