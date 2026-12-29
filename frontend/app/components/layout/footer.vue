<template>
  <footer
    class="fixed bottom-0 left-0 z-20 w-full flex items-center justify-between gap-4 border-t bg-default px-2 py-1 text-xs border-gray-200 dark:border-gray-800">
    <!-- On a small screen these links are in the menu of the header. -->
    <nav class="hidden lg:flex items-center gap-x-5 min-w-0 whitespace-nowrap">
      <nuxt-link v-for="link in links" :key="link.to" class="hover:underline" :to="link.to">{{ link.label }}</nuxt-link>
    </nav>
    <div class="flex items-center gap-3 shrink-0 max-lg:w-full max-lg:justify-between">
      <span class="text-gray-500">made with <span class="heart">❤️</span> by ssmm0498</span>
      <layout-lang-switch class="h-5" />
    </div>
  </footer>
</template>

<script setup lang="ts">
const links = useSiteLinks();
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
