<template>
  <div class="w-full h-full overflow-y-auto pb-12">
    <article class="max-w-3xl mx-auto px-6 py-10">
      <UAlert color="warning" variant="subtle" icon="i-lucide-scale" :description="$t('legal.review')" />
      <h1 class="mt-8 text-3xl font-bold text-gray-900 dark:text-white">{{ $t(`legal.${doc}.title`) }}</h1>
      <p class="mt-1 text-sm text-gray-500">{{ $t('legal.updated') }}</p>
      <section v-for="(section, index) in sections" :key="index" class="mt-8">
        <h2 class="text-xl font-semibold text-gray-900 dark:text-white">{{ rt(section.title) }}</h2>
        <p v-for="(paragraph, p) in section.paragraphs" :key="p" class="mt-3 text-gray-700 dark:text-gray-300 leading-relaxed">
          {{ rt(paragraph) }}
        </p>
      </section>
    </article>
  </div>
</template>

<script setup lang="ts">
/** A legal text kept in the i18n files (legal.terms, legal.privacy), under a "to be reviewed" notice. */
const props = defineProps<{ doc: 'terms' | 'privacy' }>();
const { tm, rt, t } = useI18n();
type Msg = Parameters<typeof rt>[0];

const sections = computed(() => tm(`legal.${props.doc}.sections`) as Array<{ title: Msg; paragraphs: Msg[] }>);

useHead({ title: () => t(`legal.${props.doc}.title`) });
</script>
