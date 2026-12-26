<template>
  <!-- Several courses in one: the card lies on a stack of others. -->
  <div class="path-stack" :style="{ '--sheet': sheet }">
  <CatalogLinkCard
    :to="localePath(`/catalog/path/${path.slug}`)" :title="path.title" :description="path.description" :themes="path.themes"
    icon="i-ri-route-line" :footer="$t('catalog.paths.count', path.courseCount)"
  >
    <template #label>
      <DsTag class="bg-white text-ink" icon="i-ri-route-line">{{ $t('catalog.paths.label') }}</DsTag>
    </template>
    <template #tags>
      <DsTag v-if="path.level" variant="outline" class="text-ink">{{ $t(`catalog.level.${path.level}`) }}</DsTag>
      <DsTag v-for="theme in path.themes" :key="theme.id" variant="outline" class="text-ink">{{ themeName(theme, locale) }}</DsTag>
      <DsTag variant="outline" class="text-ink">{{ $t(`catalog.access.${path.access}`) }}</DsTag>
    </template>
  </CatalogLinkCard>
  </div>
</template>

<script setup lang="ts">
import type { PathCard } from '#shared/types/school';

const props = defineProps<{ path: PathCard }>();
const { locale } = useI18n();
const localePath = useLocalePath();
/** The colour of the card, as LinkCard chooses it. */
const sheet = computed(() => themeStyle(props.path.themes[0] ?? props.path.title).bg);
</script>

<style scoped lang="css">
.path-stack {
  position: relative;
  isolation: isolate;
  flex-shrink: 0;
  padding-bottom: 20px;
}
/* The edges of two more cards, showing under the first one. */
.path-stack::before,
.path-stack::after {
  content: '';
  position: absolute;
  z-index: -1;
  height: 60px;
  border-radius: var(--radius-card);
  box-shadow: 0 1px 3px rgb(0 0 0 / 0.12);
  transition: transform 0.2s ease;
}
.path-stack::before {
  inset: auto 12px 10px;
  background: color-mix(in srgb, var(--sheet) 88%, black);
}
.path-stack::after {
  inset: auto 24px 0;
  z-index: -2;
  background: color-mix(in srgb, var(--sheet) 74%, black);
}
.path-stack:hover::before { transform: translateY(2px); }
.path-stack:hover::after { transform: translateY(4px); }
@media (prefers-reduced-motion: reduce) {
  .path-stack::before, .path-stack::after { transition: none; }
}
</style>
