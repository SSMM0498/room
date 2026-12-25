<template>
  <section id="community" class="pt-10 pb-32 w-full flex item-center justify-center">
    <div class="flex w-full items-center justify-center flex-col px-4 text-center">
      <h2 class="text-4xl lg:text-5xl dark:text-white text-gray-950 font-bold tracking-tighter">{{ $t('community.title') }}</h2>
      <p class="mt-4 text-lg text-gray-400 dark:text-gray-300 max-w-2xl mx-auto">{{ $t('community.subtitle') }}</p>

      <div class="mt-12 grid gap-6 sm:grid-cols-3 w-full max-w-5xl">
        <div class="bg-gray-100 dark:bg-gray-800 rounded-lg p-8 flex flex-col items-center">
          <UIcon name="i-lucide-cpu" class="h-10 w-10 text-primary" />
          <h3 class="mt-4 text-xl font-bold text-gray-950 dark:text-white">{{ $t('community.build.title') }}</h3>
          <p class="mt-2 text-gray-500 dark:text-gray-300">{{ $t('community.build.text') }}</p>
        </div>
        <div class="bg-gray-100 dark:bg-gray-800 rounded-lg p-8 flex flex-col items-center">
          <UIcon name="i-ri:record-circle-line" class="h-10 w-10 text-primary" />
          <h3 class="mt-4 text-xl font-bold text-gray-950 dark:text-white">{{ $t('community.record.title') }}</h3>
          <p class="mt-2 text-gray-500 dark:text-gray-300">{{ $t('community.record.text') }}</p>
        </div>
        <div class="bg-gray-100 dark:bg-gray-800 rounded-lg p-8 flex flex-col items-center">
          <UIcon name="i-heroicons-users" class="h-10 w-10 text-primary" />
          <h3 class="mt-4 text-xl font-bold text-gray-950 dark:text-white">{{ $t('community.share.title') }}</h3>
          <p class="mt-2 text-gray-500 dark:text-gray-300">{{ $t('community.share.text') }}</p>
        </div>
      </div>

      <div class="mt-10 flex flex-col sm:flex-row items-center justify-center gap-4">
        <UButton :to="localePath('/register')" color="neutral" variant="outline" size="xl" class="px-4 py-2 border-3">
          {{ $t('community.start_teaching') }}
        </UButton>
        <UButton :to="localePath({ path: '/catalog', query: { shelf: 'community' } })" color="primary" variant="subtle" size="xl" class="px-4 py-2">
          {{ $t('community.browse') }}
        </UButton>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
const localePath = useLocalePath();
</script>
