<template>
  <div class="min-h-full w-full flex justify-center">
    <div class="mx-auto max-w-md w-full flex items-center px-6 py-24">
      <div class="flex-1">
        <UAlert
v-if="done" color="success" variant="subtle" icon="i-lucide-circle-check"
          :title="$t('auth.reset.success_title')" :description="$t('auth.reset.success_text')"
          :actions="[{ label: $t('header.sign_in'), to: localePath('/login'), color: 'neutral' }]" />

        <UAlert
v-else-if="invalid" color="error" variant="subtle" icon="i-lucide-circle-alert"
          :title="$t('auth.reset.invalid_title')"
          :description="token ? $t('auth.reset.invalid_text') : $t('auth.reset.missing')"
          :actions="[{ label: $t('auth.reset.ask_again'), to: localePath('/forgot-password'), color: 'neutral' }]" />

        <template v-else>
          <div class="text-center">
            <h1 class="text-3xl font-semibold text-black dark:text-white">{{ $t('auth.reset.title') }}</h1>
            <p class="mt-3 text-sm text-gray-500 dark:text-gray-300">{{ $t('auth.reset.text') }}</p>
          </div>
          <UForm ref="form" :schema="schema" :state="state" class="mt-8 space-y-6" @submit="onSubmit">
            <UFormField :label="$t('settings.password.new')" required name="password">
              <UInput
v-model="state.password" class="w-full" autocomplete="new-password" type="password" size="xl"
                color="neutral" icon="i-heroicons:lock-closed" />
            </UFormField>
            <UFormField :label="$t('auth.confirm_password')" required name="passwordConfirm">
              <UInput
v-model="state.passwordConfirm" class="w-full" autocomplete="new-password" type="password" size="xl"
                color="neutral" icon="i-heroicons:lock-closed" />
            </UFormField>
            <UButton type="submit" color="primary" block size="lg" :loading="pending">
              {{ $t('auth.reset.submit') }}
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
const { fieldErrors, message } = useAccountErrors();

useHead({ title: t('auth.reset.page_title') });

const token = computed(() => (typeof route.query.token === 'string' ? route.query.token : ''));
const form = ref();
const pending = ref(false);
const done = ref(false);
const invalid = ref(!token.value);

const schema = z.object({
  password: z.string().min(PASSWORD_MIN_LENGTH, t('auth.field_errors.validation_min_text_constraint')),
  passwordConfirm: z.string(),
}).refine((data) => data.password === data.passwordConfirm, {
  message: t('auth.field_errors.mismatch'),
  path: ['passwordConfirm'],
});
const state = reactive({ password: '', passwordConfirm: '' });

async function onSubmit(event: FormSubmitEvent<z.output<typeof schema>>) {
  form.value.clear();
  pending.value = true;
  try {
    await $fetch('/api/auth/confirm-password-reset', {
      method: 'POST',
      body: { token: token.value, password: event.data.password },
    });
    done.value = true;
  } catch (error) {
    if (accountErrorData(error).code === 'invalid_token') {
      invalid.value = true;
    } else {
      const fields = fieldErrors(error);
      if (Object.keys(fields).length) form.value.setErrors(Object.entries(fields).map(([name, text]) => ({ name, message: text })));
      else useToast().add({ title: message(error), color: 'error' });
    }
  } finally {
    pending.value = false;
  }
}
</script>
