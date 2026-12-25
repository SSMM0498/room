<template>
  <div class="w-full max-w-4xl mx-auto p-6 flex flex-col gap-6">
    <p v-if="error" class="text-muted">{{ $t('community.montagePage.notFound') }}</p>
    <template v-else-if="montage">
      <header class="flex flex-col gap-2">
        <div class="flex flex-wrap items-center gap-2">
          <h1 class="text-2xl font-semibold">{{ montage.title }}</h1>
          <UBadge v-if="montage.status !== 'public'" variant="subtle" color="neutral">{{ $t(`community.status.${montage.status}`) }}</UBadge>
        </div>
        <p class="text-muted">
          {{ $t('community.montagePage.by') }}
          <NuxtLink :to="localePath(`/profile/${montage.owner.username}`)" class="underline">@{{ montage.owner.username }}</NuxtLink>
          <template v-if="montage.originalAuthor">
            · {{ $t('community.montages.copiedFrom') }}
            <NuxtLink :to="localePath(`/profile/${montage.originalAuthor.username}`)" class="underline">@{{ montage.originalAuthor.username }}</NuxtLink>
          </template>
        </p>
        <p v-if="montage.description" class="whitespace-pre-line">{{ montage.description }}</p>
        <div v-if="montage.themes.length" class="flex flex-wrap gap-2">
          <UBadge v-for="theme in montage.themes" :key="theme.id" variant="outline" color="neutral">
            {{ locale === 'fr' && theme.name_fr ? theme.name_fr : theme.name }}
          </UBadge>
        </div>
      </header>

      <section class="flex flex-col gap-2">
        <h2 class="text-lg font-medium">{{ $t('community.montagePage.parts') }}</h2>
        <p v-if="!parts.length" class="text-muted">{{ $t('community.montagePage.noParts') }}</p>
        <ul v-else class="flex flex-wrap gap-2">
          <li v-for="part in parts" :key="part.type"><UBadge variant="subtle" color="primary">{{ part.count }} × {{ part.label }}</UBadge></li>
        </ul>
      </section>

      <UAlert v-if="problem" color="error" variant="subtle" :title="problem" />
      <div class="flex flex-wrap gap-2">
        <UButton icon="i-ri-cpu-line" :to="localePath(`/arduino?montage=${montage.id}`)">{{ $t('community.montagePage.open') }}</UButton>
        <UButton v-if="user" variant="outline" color="neutral" icon="i-ri-file-copy-line" :loading="busy" @click="copy">
          {{ $t('community.montagePage.copy') }}
        </UButton>
        <UButton v-else variant="outline" color="neutral" icon="i-ri-file-copy-line" :to="localePath('/login')">
          {{ $t('community.montagePage.copyNeedsAccount') }}
        </UButton>
        <UButton v-if="!montage.canEdit" variant="ghost" color="neutral" icon="i-ri-flag-line" @click="reporting = true">
          {{ $t('community.montagePage.report') }}
        </UButton>
      </div>
      <CatalogReportModal v-model:open="reporting" target-type="montage" :target-id="montage.id" />
    </template>
  </div>
</template>

<script setup lang="ts">
import type { MontageDetail, PartLine } from '#shared/types/school';
import { getApiErrorMessage } from '~/utils/api-error';

const route = useRoute();
const { t, locale } = useI18n();
const localePath = useLocalePath();
const user = useAuthUser();
const api = useMontages();

const { data: montage, error } = await useAsyncData<MontageDetail>(`montage-${route.params.id}`, () => api.get(String(route.params.id)), { server: false });
useHead({ title: computed(() => montage.value?.title ?? t('community.montagePage.title')) });

// The board and breadboard are the base of every circuit: only the rest is listed.
const parts = computed<PartLine[]>(() => {
  const list = (montage.value?.circuit as { parts?: { type?: string }[] } | null)?.parts ?? [];
  const counts = new Map<string, number>();
  for (const part of list) {
    if (!part.type || part.type === 'arduino-uno' || part.type === 'breadboard') continue;
    counts.set(part.type, (counts.get(part.type) ?? 0) + 1);
  }
  return [...counts].map(([type, count]) => ({ type, label: type, count }));
});

const busy = ref(false);
const problem = ref('');
const reporting = ref(false);

async function copy() {
  if (!montage.value) return;
  busy.value = true;
  problem.value = '';
  try {
    await api.copy(montage.value.id);
    await navigateTo(localePath('/me/montages'));
  } catch (e) {
    problem.value = getApiErrorMessage(e, t('community.error'));
  } finally {
    busy.value = false;
  }
}
</script>
