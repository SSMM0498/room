<script setup lang="ts">
/**
 * Google and GitHub buttons, shown only for the providers the server has
 * enabled. The sign-in is a full-page trip through the provider, so these are
 * plain links to the server route.
 */
const props = defineProps<{ redirect?: string }>();

const { locale } = useI18n();
const { data } = useFetch<{ providers: string[] }>('/api/auth/methods', { server: false, lazy: true });

const providers = computed(() => data.value?.providers ?? []);

const href = (provider: string) => {
  const params = new URLSearchParams({ lang: locale.value });
  if (props.redirect) params.set('redirect', props.redirect);
  return `/api/auth/oauth/${provider}?${params.toString()}`;
};
</script>

<template>
  <div v-if="providers.length" class="mt-4">
    <DsSeparator :label="$t('auth.or')" class="my-4" />
    <div class="flex flex-col w-full gap-2">
      <DsButton
v-if="providers.includes('google')" :to="href('google')" external @click="announceArrival" size="lg" block variant="outline"
        color="neutral" icon="i-logos:google-icon">
        {{ $t('auth.continue_google') }}
      </DsButton>
      <DsButton
v-if="providers.includes('github')" :to="href('github')" external @click="announceArrival" size="lg" block variant="outline"
        color="neutral" icon="i-simple-icons:github">
        {{ $t('auth.continue_github') }}
      </DsButton>
    </div>
  </div>
</template>
