<template>
  <footer
    class="fixed bottom-0 left-0 z-20 w-full flex items-center justify-between gap-4 border-t bg-default px-2 py-1 text-xs border-gray-200 dark:border-gray-800">
    <nav class="flex items-center gap-x-3 sm:gap-x-5 min-w-0 overflow-x-auto no-scrollbar whitespace-nowrap max-sm:text-[11px]">
      <nuxt-link class="hover:underline" :to="localePath('/catalog')">{{ $t('catalog.title') }}</nuxt-link>
      <nuxt-link class="hover:underline" :to="localePath('/shop')">{{ $t('shop.title') }}</nuxt-link>
      <nuxt-link class="hover:underline" :to="localePath('/about')">{{ $t('footer.about') }}</nuxt-link>
      <nuxt-link class="hover:underline" :to="localePath('/contact')">{{ $t('footer.contact') }}</nuxt-link>
      <nuxt-link class="hover:underline" :to="localePath('/terms')">{{ $t('footer.terms') }}</nuxt-link>
      <nuxt-link class="hover:underline" :to="localePath('/privacy')">{{ $t('footer.privacy') }}</nuxt-link>
    </nav>
    <div class="flex items-center gap-3 shrink-0">
      <span class="hidden sm:inline text-gray-500">made with <span class="heart">❤️</span> by ssmm0498</span>
      <layout-lang-switch class="h-5" />
    </div>
  </footer>
</template>

<script setup lang="ts">
const localePath = useLocalePath();
</script>

<style scoped lang="css">
@reference "tailwindcss";

footer {
  @apply h-[25px]
}

.heart {
  display: inline-block;
  animation: heartbeat 1.4s ease-in-out infinite;
}
/* A resting heart: a strong beat, a weaker one right after, then a long rest. */
@keyframes heartbeat {
  0%, 38%, 100% { transform: scale(1); }
  10% { transform: scale(1.22); }
  20% { transform: scale(1.03); }
  28% { transform: scale(1.12); }
}
@media (prefers-reduced-motion: reduce) {
  .heart { animation: none; }
}
</style>
