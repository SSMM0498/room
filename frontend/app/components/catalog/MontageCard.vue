<template>
  <CatalogLinkCard
    :to="localePath(`/montage/${montage.id}`)" :title="montage.title" :description="montage.description" :themes="montage.themes"
    :author="montage.owner.name || montage.owner.username"
    :icon="workshopIcon(montage.workshop)" :footer="$t(montage.workshop === 'design' ? 'catalog.profile.objects' : 'catalog.profile.parts', montage.partCount)"
  >
    <template #label>
      <DsTag class="bg-white text-ink" icon="i-ri-group-line">{{ $t('catalog.montages.label') }}</DsTag>
    </template>
    <template v-if="montage.themes.length" #tags>
      <DsTag v-for="theme in montage.themes" :key="theme.id" variant="outline" class="text-ink">{{ themeName(theme, locale) }}</DsTag>
    </template>
  </CatalogLinkCard>
</template>

<script setup lang="ts">
import type { MontageCard } from '#shared/types/school';

defineProps<{ montage: MontageCard }>();
const { locale } = useI18n();
const localePath = useLocalePath();
</script>
