<template>
  <div class="w-full h-full overflow-y-auto pb-12">
    <div class="max-w-3xl mx-auto px-6 py-12">
      <DsHeading :title="$t('about.title')" />
      <p class="mt-4 text-xl text-muted">{{ $t('about.lead') }}</p>

      <section v-for="(section, index) in sections" :key="index" class="mt-5 rounded-card bg-default dark:bg-elevated shadow-card p-6">
        <h2 class="text-xl font-semibold text-default">{{ rt(section.title) }}</h2>
        <p class="mt-3 text-default leading-relaxed">{{ rt(section.body) }}</p>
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
