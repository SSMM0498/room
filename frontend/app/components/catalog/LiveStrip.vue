<template>
  <!-- The lives in progress, then those announced, above the board. Nothing shows when there is none. -->
  <section v-if="lives.length" class="flex gap-3 overflow-x-auto px-4 py-3 border-b border-default shrink-0" :aria-label="$t('catalog.live.title')" data-testid="live-strip">
    <article
      v-for="live in lives"
      :key="live.id"
      class="relative flex items-center gap-3 shrink-0 max-w-md rounded-card bg-elevated px-4 py-2.5 shadow-card transition"
      :class="{ 'hover:shadow-card-hover': opens(live) }"
      :data-testid="`live-${live.id}`"
    >
      <DsAvatar :face="live.author.face" :alt="live.author.username" size="sm" />
      <span class="min-w-0">
        <!-- An announced live opens for its author only, who starts it from the workshop. -->
        <NuxtLink v-if="opens(live)" :to="localePath({ path: workshopPath(live.workshop), query: { live: live.id } })" class="block font-bold truncate after:absolute after:inset-0">{{ live.title }}</NuxtLink>
        <span v-else class="block font-bold truncate">{{ live.title }}</span>
        <span class="block text-sm text-muted truncate">{{ live.author.name || live.author.username }}<template v-if="!live.starts"> · {{ $t('catalog.live.viewers', live.viewers) }}</template></span>
      </span>
      <DsTag v-if="live.starts" variant="outline" color="neutral" icon="i-ri-calendar-line" class="shrink-0">{{ liveDate(live.starts, locale) }}</DsTag>
      <DsTag v-else color="error" variant="solid" class="shrink-0"><span class="live-dot" />{{ $t('catalog.live.now') }}</DsTag>
      <DsButton
        v-if="live.starts && (isMine(live) || user?.role === 'admin')" size="xs" variant="ghost" color="neutral" icon="i-ri-close-line" class="relative shrink-0"
        :title="$t('catalog.live.cancel')" :aria-label="$t('catalog.live.cancel')" @click="cancel(live)"
      />
    </article>
  </section>
</template>

<script setup lang="ts">
import type { LiveCard } from '#shared/types/live';
import { getApiErrorMessage } from '~/utils/api-error';

const REFRESH_MS = 20_000;
const { t, locale } = useI18n();
const localePath = useLocalePath();
const user = useAuthUser();
const toast = useToast();
const lives = ref<LiveCard[]>([]);

async function refresh() {
  if (document.hidden) return;
  // The catalog does without the lives when they cannot be read.
  lives.value = await $fetch<LiveCard[]>('/api/live').catch(() => lives.value);
}
const isMine = (live: LiveCard) => live.author.id === user.value?.id;
const opens = (live: LiveCard) => !live.starts || isMine(live);

async function cancel(live: LiveCard) {
  if (!window.confirm(t('catalog.live.cancelConfirm', { title: live.title }))) return;
  try {
    await $fetch(`/api/live/${live.id}/end`, { method: 'POST' });
  } catch (error) {
    toast.add({ title: getApiErrorMessage(error, t('community.error')), color: 'error' });
  }
  await refresh();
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
