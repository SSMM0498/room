<template>
  <!-- A live among the cards of the catalog: it blinks while it is on air. -->
  <article
    class="relative shrink-0 flex flex-col rounded-card bg-default dark:bg-elevated shadow-card transition" :class="{ 'hover:shadow-card-hover': link, 'on-air': !live.starts }"
    :data-testid="`live-card-${live.id}`"
  >
    <div class="grow p-5 flex flex-col gap-4 rounded-t-card" :style="{ backgroundColor: ts.bg }">
      <div class="flex items-center justify-between gap-2">
        <DsTag v-if="live.starts" class="bg-white text-ink" icon="i-ri-calendar-line">{{ liveDate(live.starts, locale) }}</DsTag>
        <DsTag v-else color="error" variant="solid"><span class="size-2 rounded-full bg-white" />{{ $t('catalog.live.now') }}</DsTag>
        <DsButton
          v-if="mayCancel(live)" size="xs" variant="ghost" icon="i-ri-close-line" class="relative z-10 text-ink hover:bg-ink/10" :title="$t('catalog.live.cancel')" :aria-label="$t('catalog.live.cancel')"
          @click="cancel(live)" />
      </div>
      <div class="flex items-start justify-between gap-3">
        <h3 class="min-w-0 text-2xl font-extrabold leading-tight text-ink break-words line-clamp-3">
          <NuxtLink v-if="link" :to="link" class="after:absolute after:inset-0">{{ live.title }}</NuxtLink>
          <template v-else>{{ live.title }}</template>
        </h3>
        <span class="grid place-items-center size-12 rounded-full bg-white shrink-0"><Icon :name="workshopIcon(live.workshop)" class="size-6" :style="{ color: ts.ink }" /></span>
      </div>
    </div>
    <div class="flex items-center justify-between gap-3 p-5">
      <div class="flex items-center gap-3 min-w-0">
        <DsAvatar :face="live.author.face" :alt="live.author.username" size="sm" />
        <span class="min-w-0">
          <span class="block font-extrabold truncate">{{ live.author.name || live.author.username }}</span>
          <span class="block text-sm text-muted truncate">{{ live.starts ? $t('catalog.live.soon') : $t('catalog.live.viewers', live.viewers) }}</span>
        </span>
      </div>
      <DsButton v-if="link" :to="link" color="neutral" class="relative z-10 shrink-0">{{ $t(live.starts ? 'community.live.start' : 'catalog.live.join') }}</DsButton>
    </div>
  </article>
</template>

<script setup lang="ts">
import type { LiveCard } from '#shared/types/live';

const { live } = defineProps<{ live: LiveCard }>();
const { locale } = useI18n();
const { linkOf, mayCancel, cancel } = useOpenLives();
const link = computed(() => linkOf(live));
const ts = computed(() => themeStyle(live.title));
</script>

<style scoped>
.on-air::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  box-shadow: 0 0 0 3px var(--ds-error), 0 0 22px 2px color-mix(in srgb, var(--ds-error) 45%, transparent);
  animation: on-air 1.4s ease-in-out infinite;
}
@keyframes on-air { 50% { opacity: 0.15; } }
@media (prefers-reduced-motion: reduce) { .on-air::before { animation: none; } }
</style>
