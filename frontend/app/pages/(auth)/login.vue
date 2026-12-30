<template>
  <div class="min-h-full w-full flex justify-center">
    <landing-auth-aside />

    <div class="mx-auto max-w-md w-full flex items-center px-6 py-24 lg:w-1/2">
      <div class="flex-1">
        <div class="flex w-full items-center justify-center flex-col">
          <h1 class="text-default text-4xl text-center w-full font-semibold mb-3">
            {{ $t('auth.login.title') }}
          </h1>
          <p class="text-muted text-base text-center">
            {{ $t('auth.login.subtitle') }}
          </p>
        </div>

        <DsAlert
v-if="routeError" class="mt-6" color="error" icon="i-lucide-circle-alert"
          :description="routeError" />

        <div class="mt-8">
          <DsForm v-if="challenge" ref="codeForm" :schema="codeSchema" :state="codeState" class="space-y-6" @submit="onCode">
            <DsAlert color="primary" icon="i-lucide-mail-check" :description="$t('auth.login.code_text')" />
            <DsField :label="$t('auth.login.code')" required name="code">
              <DsInput
v-model="codeState.code" class="w-full" autocomplete="one-time-code" inputmode="numeric" size="xl" autofocus />
            </DsField>
            <DsButton type="submit" color="primary" block size="lg" :loading="pending">
              {{ $t('auth.login.submit') }}
            </DsButton>
            <DsButton type="button" color="neutral" variant="ghost" block @click="challenge = ''">
              {{ $t('auth.login.code_restart') }}
            </DsButton>
          </DsForm>

          <DsForm v-else ref="form" :schema="schema" :state="state" class="space-y-6" @submit="onSubmit">
            <DsField :label="$t('auth.login.identity')" required name="identity">
              <DsInput
v-model="state.identity" class="w-full" autocomplete="username" size="xl"
                icon="i-heroicons-user" />
            </DsField>

            <DsField :label="$t('auth.password')" required name="password">
              <template #hint>
                <NuxtLink
:to="localePath('/forgot-password')"
                  class="text-sm text-muted focus:text-blue-500 hover:text-blue-500 hover:underline">
                  {{ $t('auth.login.forgot') }}
                </NuxtLink>
              </template>
              <DsInput
v-model="state.password" class="w-full" autocomplete="current-password" type="password" size="xl" icon="i-heroicons:lock-closed" />
            </DsField>

            <DsButton type="submit" color="primary" block size="lg" :loading="pending">
              {{ $t('auth.login.submit') }}
            </DsButton>
          </DsForm>

          <landing-oauth-buttons v-if="!challenge" :redirect="redirect" />

          <p class="mt-6 text-center text-sm text-muted">
            {{ $t('auth.login.no_account') }}
            <NuxtLink :to="registerLink" class="font-semibold text-primary hover:underline">
              {{ $t('header.sign_up') }}
            </NuxtLink>
          </p>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { z } from 'zod';
import type { SessionUser } from '#shared/types/school';
import type { DsFormSubmitEvent } from '~/utils/ds';

const { login, confirmLogin, followAccountLanguage } = useAuth();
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

async function arrive(user: SessionUser | null) {
  if (redirect.value) {
    await navigateTo(redirect.value);
  } else {
    await followAccountLanguage(user);
    await navigateTo(localePath(arrivalPath()));
  }
}

// An administrator's second step: the code received by e-mail.
const challenge = ref('');
const codeForm = ref();
const codeSchema = z.object({ code: z.string().trim().min(1, t('auth.field_errors.required')) });
const codeState = reactive({ code: '' });

async function onCode() {
  codeForm.value?.clear();
  pending.value = true;
  try {
    await arrive(await confirmLogin(challenge.value, codeState.code));
  } catch (error) {
    useToast().add({ title: message(error), color: 'error' });
    if (accountErrorData(error).code === 'code_expired') challenge.value = '';
    else codeForm.value?.setErrors([{ name: 'code', message: ' ' }]);
  } finally {
    pending.value = false;
  }
}

async function onSubmit(event: DsFormSubmitEvent<z.output<typeof schema>>) {
  form.value.clear();
  pending.value = true;
  try {
    const answer = await login(event.data);
    if (answer.challenge) {
      codeState.code = '';
      challenge.value = answer.challenge;
    } else {
      await arrive(answer.user);
    }
  } catch (error) {
    useToast().add({ title: message(error), color: 'error' });
    form.value.setErrors([{ name: 'password', message: ' ' }]);
  } finally {
    pending.value = false;
  }
}
</script>
