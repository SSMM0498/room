<template>
  <!-- On a small screen only: elsewhere the path after the logo leads back. -->
  <NuxtLink :to="localePath(to)" class="flex lg:hidden items-center gap-1.5 w-fit text-sm font-semibold transition" :class="ink ? 'text-ink/75 hover:text-ink' : 'text-muted hover:text-default'">
    <Icon name="i-heroicons-arrow-left-20-solid" class="size-4" /> {{ label ?? $t('catalog.title') }}
  </NuxtLink>
</template>

<script setup lang="ts">
/** `ink`: on a pastel banner, which stays light in dark mode. */
withDefaults(defineProps<{ ink?: boolean; to?: string; label?: string }>(), { to: '/catalog', label: undefined });
const localePath = useLocalePath();
</script>
