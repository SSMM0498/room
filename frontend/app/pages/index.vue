<script setup lang="ts">
const { t } = useI18n();

definePageMeta({
  alias: ["/"],
  name: "home",
});

useHead({ title: () => t('home.title') });
</script>

<template>
  <div class="w-full h-full overflow-y-auto text-white dark:text-black">
    <landing-hero />
    <landing-features />
    <landing-learn />
    <landing-community />
    <landing-faq />
  </div>
</template>
