<template>
  <div class="w-full h-full overflow-y-auto">
    <div class="max-w-2xl mx-auto px-6 py-12">
      <h1 class="text-3xl font-bold text-gray-900 dark:text-white">{{ $t('contact.title') }}</h1>
      <p class="mt-4 text-lg text-gray-700 dark:text-gray-300">{{ $t('contact.text') }}</p>
      <p class="mt-6 flex items-center gap-2 text-lg">
        <Icon name="i-lucide-mail" class="size-5" />
        <span class="font-medium">{{ $t('contact.email_label') }}</span>
        <NuxtLink :href="`mailto:${CONTACT_EMAIL}`" class="text-primary hover:underline">{{ CONTACT_EMAIL }}</NuxtLink>
      </p>
      <p class="mt-6 text-sm text-gray-500">{{ $t('contact.account_hint') }}</p>
    </div>
  </div>
</template>

<script lang="ts" setup>
// A placeholder address until the real one exists.
const CONTACT_EMAIL = 'contact@roomcursor.com';
const { t } = useI18n();

definePageMeta({
  alias: ["/contact"],
})

useHead({ title: () => t('contact.title') });
</script>
