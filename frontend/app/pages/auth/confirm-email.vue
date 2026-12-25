<template>
  <div class="min-h-full w-full flex justify-center">
    <div class="mx-auto max-w-md w-full flex items-center px-6 py-24">
      <div class="flex-1">
        <UAlert
v-if="done" color="success" variant="subtle" icon="i-lucide-circle-check"
          :title="$t('auth.confirm_email.success_title')" :description="$t('auth.confirm_email.success_text')"
          :actions="[{ label: $t('header.sign_in'), to: localePath('/login'), color: 'neutral' }]" />

        <UAlert
v-else-if="invalid" color="error" variant="subtle" icon="i-lucide-circle-alert"
          :title="$t('auth.confirm_email.failed_title')" :description="$t('auth.confirm_email.failed_text')"
          :actions="[{ label: $t('settings.title'), to: localePath('/settings'), color: 'neutral' }]" />

        <template v-else>
          <div class="text-center">
            <h1 class="text-3xl font-semibold text-black dark:text-white">{{ $t('auth.confirm_email.title') }}</h1>
            <p class="mt-3 text-sm text-gray-500 dark:text-gray-300">{{ $t('auth.confirm_email.text') }}</p>
          </div>
          <UForm ref="form" :schema="schema" :state="state" class="mt-8 space-y-6" @submit="onSubmit">
            <UFormField :label="$t('auth.password')" required name="password">
              <UInput
v-model="state.password" class="w-full" autocomplete="current-password" type="password" size="xl"
                color="neutral" icon="i-heroicons:lock-closed" />
            </UFormField>
            <UButton type="submit" color="primary" block size="lg" :loading="pending">
              {{ $t('auth.confirm_email.submit') }}
            </UButton>
          </UForm>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { z } from 'zod';
import type { FormSubmitEvent } from '#ui/types';

definePageMeta({ layout: 'auth' });

const route = useRoute();
const localePath = useLocalePath();
const { t } = useI18n();
const { message } = useAccountErrors();
const { setUser } = useAuth();

useHead({ title: t('auth.confirm_email.page_title') });

const token = computed(() => (typeof route.query.token === 'string' ? route.query.token : ''));
const form = ref();
const pending = ref(false);
const done = ref(false);
const invalid = ref(!token.value);

const schema = z.object({ password: z.string().min(1, t('auth.field_errors.required')) });
const state = reactive({ password: '' });

async function onSubmit(event: FormSubmitEvent<z.output<typeof schema>>) {
  form.value.clear();
  pending.value = true;
  try {
    await $fetch('/api/auth/confirm-email-change', {
      method: 'POST',
      body: { token: token.value, password: event.data.password },
    });
    // PocketBase ends every session of the account when its address changes.
    setUser(null);
    done.value = true;
  } catch (error) {
    const code = accountErrorData(error).code;
    if (code === 'invalid_token') invalid.value = true;
    else if (code === 'invalid_credentials') form.value.setErrors([{ name: 'password', message: t('auth.errors.invalid_credentials') }]);
    else useToast().add({ title: message(error), color: 'error' });
  } finally {
    pending.value = false;
  }
}
</script>
