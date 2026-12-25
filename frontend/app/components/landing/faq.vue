<template>
  <section id="help" class="py-20 w-full">
    <div class="w-full flex flex-col items-center justify-center relative">
      <!-- Decorative element in the corner -->
      <div class="absolute bottom-0 right-10 dark:text-white text-black">
        <Icon name="i-heroicons-paper-airplane" class="h-16 w-16 transform -rotate-45" />
      </div>

      <div class="text-center">
        <DsTag
:label="$t('faq.pre_header')" size="md"
          class="tracking-wider rounded-full px-4 py-1.5" />
        <h2 class="dark:text-white text-black mt-4 text-3xl lg:text-4xl font-bold tracking-tighter">{{
          $t('faq.title') }}</h2>
      </div>

      <div class="mt-12 flex items-center justify-center w-2/3 dark:text-white text-black">
        <DsAccordion :items="faqItems" />
      </div>

      <div class="mt-10 flex items-center justify-center gap-4">
        <DsButton :label="$t('faq.button_more')" :to="localePath('/catalog')" size="lg" variant="outline" color="neutral" class="border-3" />
        <DsButton
:label="$t('faq.button_contact')" :to="localePath('/contact')" size="lg" color="neutral"
          variant="soft" />
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
const localePath = useLocalePath();
const { tm, rt } = useI18n();
type Msg = Parameters<typeof rt>[0];

// A computed property to format the i18n data into the structure DsAccordion expects
const faqItems = computed(() => {
  const items = tm('faq.items') as Array<{ question: Msg; answer: Msg }>;
  if (Array.isArray(items)) {
    return items.map((item, index) => ({
      label: rt(item.question),
      content: rt(item.answer),
      // Make the first item open by default to match the design
      defaultOpen: index === 0
    }));
  }
  return [];
});
</script>
