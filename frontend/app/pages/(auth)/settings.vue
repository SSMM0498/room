<template>
  <div v-if="user" class="w-full h-full overflow-y-auto">
    <div class="max-w-5xl mx-auto p-4 sm:p-8">
      <h1 class="text-2xl font-semibold mb-6">{{ $t('settings.title') }}</h1>

      <div class="flex flex-col md:flex-row md:items-start gap-8">
        <UTabs
v-model="tab" :items="tabs" :content="false" orientation="vertical" variant="link" size="lg"
          :ui="{ root: 'hidden md:flex w-56 shrink-0', list: 'w-full' }" />
        <USelect v-model="tab" :items="tabs" value-key="value" class="md:hidden w-full" />

        <div class="flex-1 min-w-0">
        <!-- Profile -->
        <UCard v-if="tab === 'profile'" variant="outline">
          <template #header>
            <h2 class="text-xl font-semibold">{{ $t('settings.profile.title') }}</h2>
          </template>
          <div class="space-y-6">
            <div class="flex items-start gap-3">
              <widget-avatar-picker :user="user" :on-avatar-update="handleAvatarUpdate" :alt="user.username" />
              <UButton
v-if="user.avatar" color="neutral" variant="ghost" size="sm" icon="i-lucide-trash-2"
                @click="handleAvatarRemove">
                {{ $t('settings.avatar.remove') }}
              </UButton>
            </div>
            <UForm
ref="profileForm" :schema="profileSchema" :state="profileState" class="space-y-5"
              @submit="handleUpdateProfile">
              <UFormField :label="$t('settings.profile.name')" name="name">
                <UInput
v-model="profileState.name" :placeholder="$t('settings.profile.name_placeholder')" class="w-full"
                  size="xl" />
              </UFormField>
              <UFormField
:label="$t('settings.profile.username')" :hint="$t('auth.register.username_hint')"
                name="username">
                <UInput v-model="profileState.username" autocomplete="username" class="w-full" size="xl" />
              </UFormField>
              <UFormField
:label="$t('settings.profile.bio')" name="bio"
                :hint="$t('settings.profile.bio_count', { count: profileState.bio.length, max: BIO_MAX_LENGTH })">
                <UTextarea
v-model="profileState.bio" :placeholder="$t('settings.profile.bio_placeholder')" :rows="5"
                  :maxlength="BIO_MAX_LENGTH" class="w-full" size="xl" />
              </UFormField>
              <p class="text-sm text-gray-500">{{ $t('settings.profile.public_hint') }}</p>
              <UButton type="submit" :loading="pendingProfile">{{ $t('settings.profile.save') }}</UButton>
            </UForm>
          </div>
        </UCard>

        <!-- E-mail -->
        <UCard v-if="tab === 'email'" variant="outline">
          <template #header>
            <h2 class="text-xl font-semibold">{{ $t('settings.email.title') }}</h2>
          </template>
          <div class="space-y-5">
            <div class="flex flex-wrap items-center gap-3">
              <span>{{ $t('settings.email.current', { email: user.email }) }}</span>
              <UBadge :color="user.verified ? 'success' : 'warning'" variant="subtle">
                {{ user.verified ? $t('settings.email.verified') : $t('settings.email.not_verified') }}
              </UBadge>
            </div>
            <div v-if="!user.verified" class="flex flex-wrap items-center gap-3">
              <p class="text-sm text-gray-500 max-w-md">
                {{ $t('header.verify.text', { email: user.email }) }}
              </p>
              <UButton variant="outline" color="neutral" :loading="resending" @click="resend">
                {{ $t('header.verify.resend') }}
              </UButton>
            </div>
            <UAlert
v-if="emailSent" color="success" variant="subtle" icon="i-lucide-mail-check"
              :title="$t('settings.email.sent_title')" :description="$t('settings.email.sent_text')" />
            <UForm ref="emailForm" :schema="emailSchema" :state="emailState" class="space-y-4" @submit="handleChangeEmail">
              <UFormField :label="$t('settings.email.new')" name="newEmail" required>
                <UInput v-model="emailState.newEmail" type="email" autocomplete="email" class="w-full" size="xl" />
              </UFormField>
              <UButton type="submit" :loading="pendingEmail">{{ $t('settings.email.submit') }}</UButton>
            </UForm>
          </div>
        </UCard>

        <!-- Password -->
        <UCard v-if="tab === 'password'" variant="outline">
          <template #header>
            <h2 class="text-xl font-semibold">{{ $t('settings.password.title') }}</h2>
          </template>
          <UForm
ref="passwordForm" :schema="passwordSchema" :state="passwordState" class="space-y-4"
            @submit="handleChangePassword">
            <UFormField :label="$t('settings.password.old')" name="oldPassword" required>
              <UInput
v-model="passwordState.oldPassword" type="password" autocomplete="current-password" class="w-full"
                size="xl" />
            </UFormField>
            <UFormField :label="$t('settings.password.new')" name="newPassword" required>
              <UInput
v-model="passwordState.newPassword" type="password" autocomplete="new-password" class="w-full"
                size="xl" />
            </UFormField>
            <UFormField :label="$t('settings.password.confirm')" name="newPasswordConfirm" required>
              <UInput
v-model="passwordState.newPasswordConfirm" type="password" autocomplete="new-password"
                class="w-full" size="xl" />
            </UFormField>
            <p class="text-sm text-gray-500">{{ $t('settings.password.oauth_hint') }}</p>
            <UButton type="submit" :loading="pendingPassword">{{ $t('settings.password.submit') }}</UButton>
          </UForm>
        </UCard>

        <!-- Language -->
        <UCard v-if="tab === 'language'" variant="outline">
          <template #header>
            <h2 class="text-xl font-semibold">{{ $t('settings.language.title') }}</h2>
          </template>
          <div class="space-y-4">
            <p class="text-gray-600 dark:text-gray-300">{{ $t('settings.language.text') }}</p>
            <URadioGroup
:model-value="user.language" :items="languageItems" :disabled="pendingLanguage"
              @update:model-value="handleLanguage" />
          </div>
        </UCard>

        <!-- Data -->
        <UCard v-if="tab === 'data'" variant="outline">
          <template #header>
            <h2 class="text-xl font-semibold">{{ $t('settings.data.title') }}</h2>
          </template>
          <div class="space-y-4">
            <p class="text-gray-600 dark:text-gray-300">{{ $t('settings.data.text') }}</p>
            <UButton to="/api/me/export" external download icon="i-lucide-download">
              {{ $t('settings.data.download') }}
            </UButton>
          </div>
        </UCard>

        <!-- Delete -->
        <UCard v-if="tab === 'delete'" variant="outline">
          <template #header>
            <h2 class="text-xl font-semibold text-red-500 dark:text-red-400">{{ $t('settings.delete.title') }}</h2>
          </template>
          <div class="space-y-4">
            <p class="text-gray-600 dark:text-gray-300">{{ $t('settings.delete.text') }}</p>
            <UButton color="error" @click="isDeleteModalOpen = true">{{ $t('settings.delete.button') }}</UButton>
          </div>
        </UCard>
        </div>
      </div>
    </div>

    <UModal v-model:open="isDeleteModalOpen" :title="$t('settings.delete.modal_title')">
      <template #body>
        <div class="space-y-4">
          <p>{{ $t('settings.delete.modal_text', { username: user.username }) }}</p>
          <UFormField :label="$t('settings.delete.username')" :error="deleteErrors.username">
            <UInput v-model="deleteState.username" autocomplete="off" class="w-full" />
          </UFormField>
          <UFormField
:label="$t('settings.delete.password')" :hint="$t('settings.delete.password_hint')"
            :error="deleteErrors.password">
            <UInput v-model="deleteState.password" type="password" autocomplete="current-password" class="w-full" />
          </UFormField>
        </div>
      </template>
      <template #footer>
        <div class="flex justify-end gap-3 w-full">
          <UButton color="neutral" variant="outline" @click="isDeleteModalOpen = false">
            {{ $t('settings.delete.cancel') }}
          </UButton>
          <UButton
color="error" :disabled="deleteState.username !== user.username" :loading="pendingDelete"
            @click="handleDeleteAccount">
            {{ $t('settings.delete.confirm') }}
          </UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>

<script setup lang="ts">
import { z } from 'zod';
import type { FormSubmitEvent } from '#ui/types';
import type { TabsItem } from '@nuxt/ui';

definePageMeta({
  middleware: 'auth',
  alias: ['/settings'],
  name: 'settings',
});

const { t, setLocale } = useI18n();
const user = useAuthUser();
const { updateProfile, changePassword, requestEmailChange, deleteAccount, resendVerification } = useAuth();
const { fieldErrors, message } = useAccountErrors();
const toast = useToast();

useHead({ title: t('settings.title') });

const tab = ref('profile');
const tabs = computed<(TabsItem & { value: string })[]>(() => [
  { value: 'profile', label: t('settings.nav.profile'), icon: 'i-lucide-user' },
  { value: 'email', label: t('settings.nav.email'), icon: 'i-lucide-mail' },
  { value: 'password', label: t('settings.nav.password'), icon: 'i-lucide-lock' },
  { value: 'language', label: t('settings.nav.language'), icon: 'i-lucide-languages' },
  { value: 'data', label: t('settings.nav.data'), icon: 'i-lucide-download' },
  { value: 'delete', label: t('settings.nav.delete'), icon: 'i-lucide-trash-2' },
]);

const saved = () => toast.add({ title: t('settings.saved'), color: 'success' });
const failed = (error: unknown) => toast.add({ title: t('settings.error'), description: message(error), color: 'error' });

/** Puts server-side field errors under their fields; true when there were some. */
function showFieldErrors(form: { setErrors: (errors: { name: string; message: string }[]) => void } | undefined, error: unknown): boolean {
  const fields = fieldErrors(error);
  if (!Object.keys(fields).length) return false;
  form?.setErrors(Object.entries(fields).map(([name, text]) => ({ name, message: text })));
  return true;
}

// --- Profile -------------------------------------------------------------------
const profileForm = ref();
const pendingProfile = ref(false);
const profileSchema = z.object({
  name: z.string().max(NAME_MAX_LENGTH, t('auth.field_errors.validation_max_text_constraint')),
  username: z.string().trim().regex(USERNAME_PATTERN, t('auth.field_errors.validation_invalid_username')),
  bio: z.string().max(BIO_MAX_LENGTH, t('auth.field_errors.validation_max_text_constraint')),
});
const profileState = reactive({
  name: user.value?.name ?? '',
  username: user.value?.username ?? '',
  bio: user.value?.bio ?? '',
});

async function handleUpdateProfile(event: FormSubmitEvent<z.output<typeof profileSchema>>) {
  profileForm.value?.clear();
  pendingProfile.value = true;
  try {
    const body = new FormData();
    body.append('name', event.data.name);
    body.append('username', event.data.username);
    body.append('bio', event.data.bio);
    await updateProfile(body);
    saved();
  } catch (error) {
    if (!showFieldErrors(profileForm.value, error)) failed(error);
  } finally {
    pendingProfile.value = false;
  }
}

async function handleAvatarUpdate(file: File) {
  try {
    const body = new FormData();
    body.append('avatar', file);
    await updateProfile(body);
    saved();
  } catch (error) {
    failed(error);
  }
}

async function handleAvatarRemove() {
  try {
    const body = new FormData();
    body.append('removeAvatar', 'true');
    await updateProfile(body);
    saved();
  } catch (error) {
    failed(error);
  }
}

// --- E-mail --------------------------------------------------------------------
const emailForm = ref();
const pendingEmail = ref(false);
const emailSent = ref(false);
const emailSchema = z.object({ newEmail: z.string().trim().email(t('auth.field_errors.validation_is_email')) });
const emailState = reactive({ newEmail: '' });

async function handleChangeEmail(event: FormSubmitEvent<z.output<typeof emailSchema>>) {
  emailForm.value?.clear();
  pendingEmail.value = true;
  try {
    await requestEmailChange(event.data.newEmail);
    emailSent.value = true;
    emailState.newEmail = '';
  } catch (error) {
    if (!showFieldErrors(emailForm.value, error)) failed(error);
  } finally {
    pendingEmail.value = false;
  }
}

const resending = ref(false);
async function resend() {
  resending.value = true;
  try {
    await resendVerification();
    toast.add({ title: t('header.verify.sent'), color: 'success' });
  } catch (error) {
    const retryAfter = accountErrorData(error).retryAfter;
    toast.add({
      title: retryAfter ? t('header.verify.wait', { seconds: retryAfter }) : t('header.verify.failed'),
      color: 'warning',
    });
  } finally {
    resending.value = false;
  }
}

// --- Password ------------------------------------------------------------------
const passwordForm = ref();
const pendingPassword = ref(false);
const passwordSchema = z.object({
  oldPassword: z.string().min(1, t('auth.field_errors.required')),
  newPassword: z.string().min(PASSWORD_MIN_LENGTH, t('auth.field_errors.validation_min_text_constraint')),
  newPasswordConfirm: z.string(),
}).refine((data) => data.newPassword === data.newPasswordConfirm, {
  message: t('auth.field_errors.mismatch'),
  path: ['newPasswordConfirm'],
});
const passwordState = reactive({ oldPassword: '', newPassword: '', newPasswordConfirm: '' });

async function handleChangePassword(event: FormSubmitEvent<z.output<typeof passwordSchema>>) {
  passwordForm.value?.clear();
  pendingPassword.value = true;
  try {
    await changePassword({ oldPassword: event.data.oldPassword, newPassword: event.data.newPassword });
    toast.add({ title: t('settings.password.success'), color: 'success' });
    Object.assign(passwordState, { oldPassword: '', newPassword: '', newPasswordConfirm: '' });
  } catch (error) {
    if (accountErrorData(error).code === 'invalid_credentials') {
      passwordForm.value?.setErrors([{ name: 'oldPassword', message: t('settings.password.wrong') }]);
    } else if (!showFieldErrors(passwordForm.value, error)) {
      failed(error);
    }
  } finally {
    pendingPassword.value = false;
  }
}

// --- Language ------------------------------------------------------------------
const pendingLanguage = ref(false);
const languageItems = computed(() => LANGUAGES.map((value) => ({ value, label: t(`settings.language.${value}`) })));

async function handleLanguage(value: unknown) {
  if (value !== 'en' && value !== 'fr') return;
  pendingLanguage.value = true;
  try {
    const body = new FormData();
    body.append('language', value);
    await updateProfile(body);
    // The interface follows the account; this also moves the URL to the matching prefix.
    await setLocale(value);
  } catch (error) {
    failed(error);
  } finally {
    pendingLanguage.value = false;
  }
}

// --- Delete --------------------------------------------------------------------
const isDeleteModalOpen = ref(false);
const pendingDelete = ref(false);
const deleteState = reactive({ username: '', password: '' });
const deleteErrors = reactive({ username: '', password: '' });

async function handleDeleteAccount() {
  deleteErrors.username = deleteErrors.password = '';
  pendingDelete.value = true;
  try {
    await deleteAccount({ username: deleteState.username, password: deleteState.password });
    toast.add({ title: t('settings.delete.done_title'), color: 'success' });
    isDeleteModalOpen.value = false;
  } catch (error) {
    const code = accountErrorData(error).code;
    if (code === 'username_mismatch') deleteErrors.username = t('settings.delete.mismatch');
    else if (code === 'invalid_credentials') deleteErrors.password = t('settings.delete.wrong');
    else failed(error);
  } finally {
    pendingDelete.value = false;
  }
}
</script>
