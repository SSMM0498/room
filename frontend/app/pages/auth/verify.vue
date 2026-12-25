<template>
  <div class="min-h-full w-full flex justify-center">
    <div class="mx-auto max-w-md w-full flex items-center px-6 py-24">
      <div class="flex-1">
        <div v-if="status === 'working'" class="flex items-center justify-center gap-3 text-gray-500">
          <UIcon name="i-lucide-loader-circle" class="size-5 animate-spin" />
          {{ $t('auth.verify.working') }}
        </div>

        <UAlert
v-else-if="status === 'ok'" color="success" variant="subtle" icon="i-lucide-circle-check"
          :title="$t('auth.verify.success_title')" :description="$t('auth.verify.success_text')"
          :actions="[{ label: $t('auth.verify.continue'), to: localePath('/catalog'), color: 'neutral' }]" />

        <UAlert
v-else color="error" variant="subtle" icon="i-lucide-circle-alert"
          :title="$t('auth.verify.failed_title')" :description="$t('auth.verify.failed_text')"
          :actions="[{ label: $t('auth.verify.continue'), to: localePath('/'), color: 'neutral' }]" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ layout: 'auth' });

const route = useRoute();
const localePath = useLocalePath();
const { t } = useI18n();
const { checkAuth } = useAuth();
const user = useAuthUser();

useHead({ title: t('auth.verify.page_title') });

const status = ref<'working' | 'ok' | 'failed'>('working');

// The token is posted from the browser only: the link may be opened by a bot that
// prefetches pages, and the page itself has no server rendering.
onMounted(async () => {
  const token = typeof route.query.token === 'string' ? route.query.token : '';
  if (!token) {
    status.value = 'failed';
    return;
  }
  try {
    await $fetch('/api/auth/confirm-verification', { method: 'POST', body: { token } });
    status.value = 'ok';
    // Refresh the banner and the permissions of a signed-in user.
    if (user.value) await checkAuth();
  } catch {
    status.value = 'failed';
  }
});
</script>
