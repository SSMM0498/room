<template>
  <div class="w-full">
    <div v-if="error" class="w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 pb-16 flex flex-col gap-4">
      <CatalogBackLink />
      <CatalogIdeas about="montages" icon="i-ri-cpu-line" :text="$t('community.montagePage.notFound')" />
    </div>
    <template v-else-if="montage">
      <article>
        <CatalogBanner :title="montage.title" :description="montage.description" :themes="montage.themes" :icon="workshopIcon(montage.workshop)">
          <template #label>
            <DsTag class="bg-white text-ink" icon="i-ri-group-line">{{ $t('catalog.montages.label') }}</DsTag>
            <DsTag v-if="montage.status !== 'public'" variant="solid" class="bg-ink">{{ $t(`community.status.${montage.status}`) }}</DsTag>
          </template>
          <template v-if="!montage.canEdit" #actions>
            <DsButton class="size-9 bg-white text-ink hover:bg-white/80" icon="i-ri-flag-line" :aria-label="$t('community.montagePage.report')" @click="reporting = true" />
          </template>
          <template #author>
            <NuxtLink :to="localePath(`/profile/${montage.owner.username}`)" class="hover:underline">{{ montage.owner.name || montage.owner.username }}</NuxtLink>
            <span v-if="montage.originalAuthor">
              · {{ $t('community.montages.copiedFrom') }}
              <NuxtLink :to="localePath(`/profile/${montage.originalAuthor.username}`)" class="hover:underline">@{{ montage.originalAuthor.username }}</NuxtLink>
            </span>
          </template>
          <template v-if="montage.themes.length" #tags>
            <DsTag v-for="theme in montage.themes" :key="theme.id" variant="outline" class="text-ink">{{ themeName(theme, locale) }}</DsTag>
          </template>
          <DsButton size="lg" :icon="workshopIcon(montage.workshop)" :to="localePath(montagePath(montage))">{{ $t('community.montagePage.open') }}</DsButton>
          <DsButton v-if="!design" size="lg" class="bg-white text-ink hover:bg-white/80" icon="i-ri-box-3-line" :to="localePath(`/design?circuit=${montage.id}`)">
            {{ $t('community.montagePage.enclosure') }}
          </DsButton>
          <DsButton v-if="user" size="lg" class="bg-white text-ink hover:bg-white/80" icon="i-ri-file-copy-line" :loading="busy" @click="copy">
            {{ $t('community.montagePage.copy') }}
          </DsButton>
          <DsButton v-else size="lg" class="bg-white text-ink hover:bg-white/80" icon="i-ri-file-copy-line" :to="localePath('/login')">
            {{ $t('community.montagePage.copyNeedsAccount') }}
          </DsButton>
        </CatalogBanner>

        <section class="w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 pb-16 flex flex-col gap-3">
          <DsAlert v-if="problem" color="error" :title="problem" />
          <div v-if="design" class="h-[26rem] mb-3">
            <LazyDesignPreview :document="montage.circuit" />
          </div>
          <h2 class="text-xl font-semibold">{{ $t(design ? 'community.montagePage.shapes' : 'community.montagePage.parts') }}</h2>
          <p v-if="!parts.length" class="text-muted">{{ $t(design ? 'community.montagePage.noShapes' : 'community.montagePage.noParts') }}</p>
          <ul v-else class="flex flex-wrap gap-2">
            <li v-for="part in parts" :key="part.type"><DsTag color="primary">{{ part.count }} × {{ part.label }}</DsTag></li>
          </ul>
        </section>
      </article>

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
useTrailTitle(() => montage.value?.title);

const design = computed(() => montage.value?.workshop === 'design');

// The board and breadboard are the base of every circuit: only the rest is listed.
const parts = computed<PartLine[]>(() => {
  if (design.value) return shapeLines(montage.value?.circuit);
  const list = (montage.value?.circuit as { parts?: { type?: string }[] } | null)?.parts ?? [];
  const counts = new Map<string, number>();
  for (const part of list) {
    if (!part.type || part.type === 'arduino-uno' || part.type === 'breadboard') continue;
    counts.set(part.type, (counts.get(part.type) ?? 0) + 1);
  }
  return [...counts].map(([type, count]) => ({ type, label: type, count }));
});

/** What a 3D model is made of: its solids, by shape. */
function shapeLines(document: unknown): PartLine[] {
  const items = (document as { items?: Array<{ kind?: string; parent?: string; hole?: boolean }> } | null)?.items ?? [];
  const counts = new Map<string, number>();
  for (const item of items) {
    if (!item.kind || item.parent || item.hole || item.kind === 'template') continue;
    counts.set(item.kind, (counts.get(item.kind) ?? 0) + 1);
  }
  return [...counts].map(([type, count]) => ({ type, label: t(`community.shapes.${type}`), count }));
}

const busy = ref(false);
const problem = ref('');
const reporting = ref(false);

async function copy() {
  if (!montage.value) return;
  busy.value = true;
  problem.value = '';
  try {
    await api.copy(montage.value.id);
    await navigateTo(localePath('/me/creations?type=circuit'));
  } catch (e) {
    problem.value = getApiErrorMessage(e, t('community.error'));
  } finally {
    busy.value = false;
  }
}
</script>
