<template>
  <div class="w-full h-full overflow-y-auto pb-12">
    <article class="max-w-3xl mx-auto px-6 py-10">
      <DsAlert color="warning" icon="i-lucide-scale" :description="$t('legal.review')" />
      <DsHeading class="mt-8" :title="$t(`legal.${doc}.title`)" :subtitle="$t('legal.updated')" />
      <section v-for="(section, index) in sections" :key="index" class="mt-8">
        <h2 class="text-xl font-semibold text-default">{{ rt(section.title) }}</h2>
        <p v-for="(paragraph, p) in section.paragraphs" :key="p" class="mt-3 text-default leading-relaxed">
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
