<template>
  <div class="min-h-full w-full flex justify-center">
    <landing-auth-aside />

    <div class="mx-auto max-w-md w-full flex items-center px-6 py-24 lg:w-1/2">
      <div class="flex-1">
        <div class="flex w-full items-center justify-center flex-col">
          <h1 class="text-black dark:text-white text-4xl text-center w-full font-semibold mb-2">
            {{ $t('auth.register.title') }}
          </h1>
          <p class="text-gray-500 dark:text-gray-300 text-base text-center">
            {{ $t('auth.register.subtitle') }}
          </p>
        </div>

        <div class="mt-8">
          <UForm ref="form" :schema="schema" :state="state" class="space-y-6" @submit="onSubmit">
            <UFormField :label="$t('auth.email')" required name="email">
              <UInput
v-model="state.email" class="w-full" placeholder="you@example.com" autocomplete="email" type="email"
                size="xl" color="neutral" icon="i-heroicons-envelope" />
            </UFormField>

            <UFormField
:label="$t('auth.register.username')" :hint="$t('auth.register.username_hint')" required
              name="username">
              <UInput
v-model="state.username" class="w-full" autocomplete="username" size="xl" color="neutral"
                icon="i-heroicons-user" />
            </UFormField>

            <UFormField :label="$t('auth.password')" required name="password">
              <UInput
v-model="state.password" class="w-full" :placeholder="$t('auth.password_placeholder')"
                autocomplete="new-password" :type="showPassword ? 'text' : 'password'" size="xl" color="neutral"
                icon="i-heroicons:lock-closed" :ui="{ trailing: 'pe-1' }">
                <template #trailing>
                  <UButton
color="neutral" variant="link" size="sm" :icon="showPassword ? 'i-lucide-eye-off' : 'i-lucide-eye'"
                    :aria-label="showPassword ? $t('auth.hide_password') : $t('auth.show_password')"
                    @click="showPassword = !showPassword" />
                </template>
              </UInput>
            </UFormField>

            <UFormField :label="$t('auth.confirm_password')" required name="passwordConfirm">
              <UInput
v-model="state.passwordConfirm" class="w-full" autocomplete="new-password" :type="showPassword ? 'text' : 'password'"
                size="xl" color="neutral" icon="i-heroicons:lock-closed" />
            </UFormField>

            <UButton type="submit" color="primary" block size="lg" :loading="pending">
              {{ $t('auth.register.submit') }}
            </UButton>

            <i18n-t keypath="auth.register.terms" tag="p" class="text-xs text-gray-500 text-center">
              <template #terms>
                <ULink :to="localePath('/terms')" class="underline">{{ $t('auth.register.terms_link') }}</ULink>
              </template>
              <template #privacy>
                <ULink :to="localePath('/privacy')" class="underline">{{ $t('auth.register.privacy_link') }}</ULink>
              </template>
            </i18n-t>
          </UForm>

          <landing-oauth-buttons :redirect="redirect" />

          <p class="mt-6 text-center text-sm text-gray-500">
            {{ $t('auth.register.have_account') }}
            <ULink :to="loginLink" inactive-class="text-primary">
              {{ $t('header.sign_in') }}
            </ULink>
          </p>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { z } from 'zod';
import type { FormSubmitEvent } from '#ui/types';

definePageMeta({
  alias: ["/register"],
  middleware: ["guest"],
  layout: "auth",
  layoutTransition: true,
});

const { register } = useAuth();
const { fieldErrors, message } = useAccountErrors();
const localePath = useLocalePath();
const route = useRoute();
const { t } = useI18n();

useHead({ title: t('auth.register.page_title') });

const form = ref();
const pending = ref(false);
const showPassword = ref(false);

const schema = z.object({
  email: z.string().trim().email(t('auth.field_errors.validation_is_email')),
  username: z.string().trim().regex(USERNAME_PATTERN, t('auth.field_errors.validation_invalid_username')),
  password: z.string().min(PASSWORD_MIN_LENGTH, t('auth.field_errors.validation_min_text_constraint')),
  passwordConfirm: z.string(),
}).refine((data) => data.password === data.passwordConfirm, {
  message: t('auth.field_errors.mismatch'),
  path: ['passwordConfirm'],
});

const state = reactive({ email: '', username: '', password: '', passwordConfirm: '' });

const redirect = computed(() => safeRedirect(route.query.redirect, '') || undefined);
const loginLink = computed(() => ({
  path: localePath('/login'),
  query: redirect.value ? { redirect: redirect.value } : {},
}));

async function onSubmit(event: FormSubmitEvent<z.output<typeof schema>>) {
  form.value.clear();
  pending.value = true;
  try {
    await register({ email: event.data.email, username: event.data.username, password: event.data.password });
    await navigateTo(redirect.value ?? localePath('/catalog'));
  } catch (error) {
    const fields = fieldErrors(error);
    if (Object.keys(fields).length) {
      // Each message sits under its own field (a taken username, for instance).
      form.value.setErrors(Object.entries(fields).map(([name, text]) => ({ name, message: text })));
    } else {
      useToast().add({ title: message(error), color: 'error' });
    }
  } finally {
    pending.value = false;
  }
}
</script>
