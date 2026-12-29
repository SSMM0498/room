<template>
  <!-- Several courses in one: the card lies on a stack of others. -->
  <div class="path-stack" :style="{ '--sheet': sheet }">
  <CatalogLinkCard
    :to="localePath(`/catalog/path/${path.slug}`)" :title="path.title" :description="path.description" :themes="path.themes"
    icon="i-ri-route-line" :footer="$t('catalog.paths.count', path.courseCount)"
    :progress="progress" :progress-max="progressMax"
  >
    <template #label>
      <DsTag class="bg-white text-ink" icon="i-ri-route-line">{{ $t('catalog.paths.label') }}</DsTag>
      <DsTag v-if="path.inOrder" class="bg-white text-ink" icon="i-ri-footprint-line">{{ $t('catalog.paths.inOrder') }}</DsTag>
    </template>
    <template #tags>
      <CatalogCardTags :course="path" class="w-full min-w-0" />
    </template>
    <template v-if="path.author" #footer>
      <CatalogAuthorLine :author="path.author" :subtitle="$t('catalog.paths.count', path.courseCount)" />
    </template>
  </CatalogLinkCard>
  </div>
</template>

<script setup lang="ts">
import type { PathCard } from '#shared/types/school';

const props = defineProps<{ path: PathCard; progress?: number; progressMax?: number }>();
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
