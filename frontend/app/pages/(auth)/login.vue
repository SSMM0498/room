<template>
  <div class="min-h-full w-full flex justify-center">
    <landing-auth-aside />

    <div class="mx-auto max-w-md w-full flex items-center px-6 py-24 lg:w-1/2">
      <div class="flex-1">
        <div class="flex w-full items-center justify-center flex-col">
          <h1 class="text-black dark:text-white text-4xl text-center w-full font-semibold mb-3">
            {{ $t('auth.login.title') }}
          </h1>
          <p class="text-gray-500 dark:text-gray-300 text-base text-center">
            {{ $t('auth.login.subtitle') }}
          </p>
        </div>

        <UAlert
v-if="routeError" class="mt-6" color="error" variant="subtle" icon="i-lucide-circle-alert"
          :description="routeError" />

        <div class="mt-8">
          <UForm ref="form" :schema="schema" :state="state" class="space-y-6" @submit="onSubmit">
            <UFormField :label="$t('auth.login.identity')" required name="identity">
              <UInput
v-model="state.identity" class="w-full" autocomplete="username" size="xl" color="neutral"
                icon="i-heroicons-user" />
            </UFormField>

            <UFormField :label="$t('auth.password')" required name="password">
              <template #hint>
                <ULink
:to="localePath('/forgot-password')"
                  class="text-sm text-gray-400 focus:text-blue-500 hover:text-blue-500 hover:underline">
                  {{ $t('auth.login.forgot') }}
                </ULink>
              </template>
              <UInput
v-model="state.password" class="w-full" autocomplete="current-password" type="password" size="xl"
                color="neutral" icon="i-heroicons:lock-closed" />
            </UFormField>

            <UButton type="submit" color="primary" block size="lg" :loading="pending">
              {{ $t('auth.login.submit') }}
            </UButton>
          </UForm>

          <landing-oauth-buttons :redirect="redirect" />

          <p class="mt-6 text-center text-sm text-gray-500">
            {{ $t('auth.login.no_account') }}
            <ULink :to="registerLink" inactive-class="text-primary">
              {{ $t('header.sign_up') }}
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

const { login, followAccountLanguage } = useAuth();
const { message } = useAccountErrors();
const localePath = useLocalePath();
const route = useRoute();
const { t } = useI18n();

definePageMeta({
  alias: ["/login"],
  middleware: ["guest"],
  layout: "auth",
  layoutTransition: true,
});

useHead({ title: t('auth.login.page_title') });

const form = ref();
const pending = ref(false);

const schema = z.object({
  identity: z.string().trim().min(1, t('auth.field_errors.required')),
  password: z.string().min(1, t('auth.field_errors.required')),
});

const state = reactive({ identity: '', password: '' });

// Where to go afterwards: a path of this site, or nothing (a crafted link cannot send us elsewhere).
const redirect = computed(() => {
  const target = safeRedirect(route.query.redirect, '');
  return target || undefined;
});

const registerLink = computed(() => ({
  path: localePath('/register'),
  query: redirect.value ? { redirect: redirect.value } : {},
}));

// An OAuth round trip that failed comes back here with ?error=<reason>.
const routeError = computed(() => {
  const reason = route.query.error;
  if (typeof reason !== 'string') return '';
  const known = ['oauth_failed', 'oauth_cancelled', 'suspended'];
  return t(`auth.errors.${known.includes(reason) ? reason : 'generic'}`);
});

async function onSubmit(event: FormSubmitEvent<z.output<typeof schema>>) {
  form.value.clear();
  pending.value = true;
  try {
    const user = await login(event.data);
    if (redirect.value) {
      await navigateTo(redirect.value);
    } else {
      await followAccountLanguage(user);
      await navigateTo(localePath('/catalog'));
    }
  } catch (error) {
    useToast().add({ title: message(error), color: 'error' });
    form.value.setErrors([{ name: 'password', message: ' ' }]);
  } finally {
    pending.value = false;
  }
}
</script>
