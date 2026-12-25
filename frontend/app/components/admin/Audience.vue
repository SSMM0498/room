<template>
  <div class="flex flex-col gap-6">
    <DsSelect v-model="days" :items="ranges" class="w-40" />
    <p v-if="!data" class="text-muted">{{ $t('admin.loading') }}</p>
    <p v-else-if="!total.views" class="text-muted">{{ $t('admin.audience.empty') }}</p>
    <template v-else>
      <div class="grid gap-4 grid-cols-[repeat(auto-fill,minmax(200px,1fr))]">
        <DsCard>
          <p class="text-sm text-muted">{{ $t('admin.audience.visitors') }}</p>
          <p class="text-3xl font-semibold">{{ total.visitors.toLocaleString(locale) }}</p>
        </DsCard>
        <DsCard>
          <p class="text-sm text-muted">{{ $t('admin.audience.views') }}</p>
          <p class="text-3xl font-semibold">{{ total.views.toLocaleString(locale) }}</p>
        </DsCard>
      </div>
      <DsCard>
        <template #header><h3 class="font-medium">{{ $t('admin.audience.perDay') }}</h3></template>
        <!-- The same figures are in the title of each bar. -->
        <ol class="flex items-end gap-0.5 h-36 border-b border-default">
          <li v-for="day in data.days" :key="day.day" class="group flex-1 h-full flex items-end" :title="label(day)">
            <span class="sr-only">{{ label(day) }}</span>
            <span class="w-full max-w-6 mx-auto rounded-t bg-primary group-hover:opacity-70" :style="{ height: `${day.views / highest * 100}%` }" />
          </li>
        </ol>
        <p class="flex justify-between pt-2 text-xs text-muted">
          <span>{{ date(data.days[0]!.day) }}</span><span>{{ date(data.days.at(-1)!.day) }}</span>
        </p>
      </DsCard>
      <div class="grid gap-4 lg:grid-cols-2">
        <DsCard v-for="table in tables" :key="table.title">
          <template #header><h3 class="font-medium">{{ table.title }}</h3></template>
          <table class="w-full text-sm">
            <thead>
              <tr class="text-left text-muted">
                <th class="font-normal pb-2">{{ table.name }}</th>
                <th class="font-normal pb-2 text-right">{{ $t('admin.audience.views') }}</th>
                <th class="font-normal pb-2 pl-3 text-right">{{ $t('admin.audience.visitors') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in table.rows" :key="row.name" class="border-t border-default">
                <td class="py-1.5 break-all">{{ row.name }}</td>
                <td class="py-1.5 text-right tabular-nums">{{ row.views.toLocaleString(locale) }}</td>
                <td class="py-1.5 pl-3 text-right tabular-nums">{{ row.visitors.toLocaleString(locale) }}</td>
              </tr>
            </tbody>
          </table>
        </DsCard>
      </div>
    </template>
    <p class="text-sm text-muted">{{ $t('admin.audience.note') }}</p>
  </div>
</template>

<script setup lang="ts">
import type { AudienceDay } from '#shared/types/figures';

const { t, locale } = useI18n();
const days = ref('30');
const ranges = computed(() => ['7', '30', '90'].map(n => ({ label: t('admin.audience.days', { n }), value: n })));
const { data } = await useAsyncData('admin-audience', () => useAdmin().audience(Number(days.value)), { server: false, watch: [days] });

const total = computed(() => (data.value?.days ?? []).reduce((sum, day) => ({ views: sum.views + day.views, visitors: sum.visitors + day.visitors }), { views: 0, visitors: 0 }));
const highest = computed(() => Math.max(1, ...(data.value?.days ?? []).map(day => day.views)));
const tables = computed(() => [
  { title: t('admin.audience.pages'), name: t('admin.audience.page'), rows: data.value?.pages ?? [] },
  { title: t('admin.audience.from'), name: t('admin.audience.site'), rows: data.value?.from ?? [] },
].filter(table => table.rows.length > 0));

const date = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString(locale.value, { day: 'numeric', month: 'short' });
const label = (day: AudienceDay) => `${date(day.day)} · ${t('admin.audience.views')} : ${day.views} · ${t('admin.audience.visitors')} : ${day.visitors}`;
</script>
