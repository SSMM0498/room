<template>
  <!-- The lives of the authors one follows, in progress and announced, as pills over the page.
       The others are cards of the catalog (LiveCard.vue). Nothing shows when there is none. -->
  <section v-if="followed.length" class="flex gap-3 overflow-x-auto no-scrollbar px-4 py-3 border-b border-default shrink-0" :aria-label="$t('catalog.live.title')" data-testid="live-strip">
    <article
      v-for="live in followed" :key="live.id" class="relative flex items-center gap-3 shrink-0 max-w-md rounded-full bg-elevated py-2 pl-2.5 pr-3 shadow-card transition"
      :class="{ 'hover:shadow-card-hover': linkOf(live) }" :data-testid="`live-${live.id}`"
    >
      <DsAvatar :face="live.author.face" :alt="live.author.username" size="sm" />
      <span class="min-w-0">
        <NuxtLink v-if="linkOf(live)" :to="linkOf(live)!" class="block font-bold leading-tight truncate after:absolute after:inset-0 after:rounded-full">{{ live.title }}</NuxtLink>
        <span v-else class="block font-bold leading-tight truncate">{{ live.title }}</span>
        <span class="block text-sm text-muted truncate">{{ live.author.name || live.author.username }}<template v-if="!live.starts"> · {{ $t('catalog.live.viewers', live.viewers) }}</template></span>
      </span>
      <DsTag v-if="live.starts" variant="outline" color="neutral" icon="i-ri-calendar-line" class="shrink-0">{{ liveDate(live.starts, locale) }}</DsTag>
      <DsTag v-else color="error" variant="solid" class="shrink-0"><span class="size-2 rounded-full bg-white animate-pulse motion-reduce:animate-none" />{{ $t('catalog.live.now') }}</DsTag>
    </article>
  </section>
</template>

<script setup lang="ts">
const { locale } = useI18n();
const { lives, linkOf } = useOpenLives();
const followed = computed(() => lives.value.filter(live => live.followed));
</script>
