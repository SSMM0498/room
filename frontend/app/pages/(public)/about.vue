<template>
  <div class="w-full h-full overflow-y-auto pb-12">
    <div class="max-w-3xl mx-auto px-6 py-12">
      <h1 class="text-4xl font-bold tracking-tighter text-gray-900 dark:text-white">{{ $t('about.title') }}</h1>
      <p class="mt-4 text-xl text-gray-700 dark:text-gray-300">{{ $t('about.lead') }}</p>

      <section v-for="(section, index) in sections" :key="index" class="mt-10">
        <h2 class="text-2xl font-semibold text-gray-900 dark:text-white">{{ rt(section.title) }}</h2>
        <p class="mt-3 text-gray-700 dark:text-gray-300 leading-relaxed">{{ rt(section.body) }}</p>
      </section>

      <div class="mt-12 flex flex-wrap gap-3">
        <DsButton v-if="!user" :to="localePath('/register')" size="lg">{{ $t('about.cta') }}</DsButton>
        <DsButton :to="localePath('/catalog')" size="lg" variant="outline" color="neutral">{{ $t('about.catalog') }}</DsButton>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
const { t, tm, rt } = useI18n();
type Msg = Parameters<typeof rt>[0];
const localePath = useLocalePath();
const user = useAuthUser();

definePageMeta({
  alias: ["/about"],
})

useHead({ title: () => t('about.title') });

const sections = computed(() => tm('about.sections') as Array<{ title: Msg; body: Msg }>);
</script>
