<template>
  <main class="relative w-screen h-screen bg-base m-0 p-0 overflow-y-auto grid auto-rows-[minmax(max-content,1fr)]">
    <NuxtLink
:to="localePath('/')"
      class="font-inter absolute top-6 left-6 sm:left-10 z-10 text-gray-900 dark:text-white text-3xl font-bold">
      rOOm
    </NuxtLink>
    <slot/>
  </main>
</template>
<script setup lang="ts">
const localePath = useLocalePath();
</script>
