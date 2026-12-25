<template>
  <!-- The lives in progress, above the board. Nothing shows when there is none. -->
  <section v-if="lives.length" class="flex gap-3 overflow-x-auto px-4 py-3 border-b border-default shrink-0" :aria-label="$t('catalog.live.title')" data-testid="live-strip">
    <NuxtLink
      v-for="live in lives"
      :key="live.id"
      :to="localePath({ path: workshopPath(live.workshop), query: { live: live.id } })"
      class="flex items-center gap-3 shrink-0 max-w-sm rounded-card bg-elevated px-4 py-2.5 shadow-card hover:shadow-card-hover transition"
      :data-testid="`live-${live.id}`"
    >
      <DsAvatar :face="live.author.face" :alt="live.author.username" size="sm" />
      <span class="min-w-0">
        <span class="block font-bold truncate">{{ live.title }}</span>
        <span class="block text-sm text-muted truncate">{{ live.author.name || live.author.username }} · {{ $t('catalog.live.viewers', live.viewers) }}</span>
      </span>
      <DsTag color="error" variant="solid" class="shrink-0"><span class="live-dot" />{{ $t('catalog.live.now') }}</DsTag>
    </NuxtLink>
  </section>
</template>

<script setup lang="ts">
import type { LiveCard } from '#shared/types/live';

const REFRESH_MS = 20_000;
const localePath = useLocalePath();
const lives = ref<LiveCard[]>([]);

async function refresh() {
  if (document.hidden) return;
  // The catalog does without the lives when they cannot be read.
  lives.value = await $fetch<LiveCard[]>('/api/live').catch(() => lives.value);
}
let timer: ReturnType<typeof setInterval> | null = null;
onMounted(() => {
  void refresh();
  timer = setInterval(refresh, REFRESH_MS);
});
onBeforeUnmount(() => { if (timer) clearInterval(timer); });
</script>

<style scoped lang="css">
@reference "tailwindcss";
.live-dot {
  @apply size-2 rounded-full bg-white;
  animation: live-pulse 1.2s ease-in-out infinite;
}
@keyframes live-pulse {
  50% { opacity: 0.35; }
}
@media (prefers-reduced-motion: reduce) {
  .live-dot { animation: none; }
}
</style>
