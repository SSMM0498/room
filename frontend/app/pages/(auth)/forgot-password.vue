<template>
  <div class="min-h-full w-full flex justify-center">
    <div class="mx-auto max-w-md w-full flex items-center px-6 py-24">
      <div class="flex-1">
        <template v-if="!sent">
          <div class="text-center">
            <h1 class="text-3xl font-semibold text-black dark:text-white">{{ $t('auth.forgot.title') }}</h1>
            <p class="mt-3 text-sm text-gray-500 dark:text-gray-300">{{ $t('auth.forgot.text') }}</p>
          </div>

          <div class="mt-8">
            <DsForm ref="form" :schema="schema" :state="state" class="space-y-6" @submit="onSubmit">
              <DsField :label="$t('auth.email')" required name="email">
                <DsInput
v-model="state.email" class="w-full" placeholder="you@example.com" autocomplete="email" type="email"
                  size="xl" icon="i-heroicons-envelope" />
              </DsField>

              <DsButton type="submit" color="primary" block size="lg" :loading="pending">
                {{ $t('auth.forgot.submit') }}
              </DsButton>
            </DsForm>
          </div>
        </template>

        <DsAlert
v-else color="success" icon="i-lucide-mail-check" :title="$t('auth.forgot.sent_title')"
          :description="$t('auth.forgot.sent_text')" />

        <p class="mt-6 text-center text-sm text-gray-500">
          {{ $t('auth.forgot.remember') }}
          <NuxtLink :to="localePath('/login')" class="font-semibold text-primary hover:underline">{{ $t('header.sign_in') }}</NuxtLink>
        </p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { z } from 'zod';
import type { DsFormSubmitEvent } from '~/utils/ds';

definePageMeta({
  alias: ["/forgot-password"],
  middleware: ["guest"],
  layout: "auth",
  layoutTransition: true,
});

const localePath = useLocalePath();
const { t } = useI18n();
const { message } = useAccountErrors();

useHead({ title: t('auth.forgot.page_title') });

const form = ref();
const pending = ref(false);
const sent = ref(false);

const schema = z.object({
  email: z.string().trim().email(t('auth.field_errors.validation_is_email')),
});
const state = reactive({ email: '' });

async function onSubmit(event: DsFormSubmitEvent<z.output<typeof schema>>) {
  form.value.clear();
  pending.value = true;
  try {
    // The server answers the same whether or not the address has an account.
    await $fetch('/api/auth/request-password-reset', { method: 'POST', body: { email: event.data.email } });
    sent.value = true;
  } catch (error) {
    useToast().add({ title: message(error), color: 'error' });
  } finally {
    pending.value = false;
  }
}
</script>
