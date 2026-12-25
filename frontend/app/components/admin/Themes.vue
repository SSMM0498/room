<template>
  <div class="flex flex-col gap-4">
    <UAlert v-if="problem" color="error" variant="subtle" :title="problem" />
    <form
v-for="theme in drafts" :key="theme.id || 'new'" class="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_2fr_5rem_auto] items-end border border-default rounded-lg p-3"
      @submit.prevent="save(theme)">
      <UFormField :label="$t('admin.themes.name')"><UInput v-model="theme.name" :maxlength="60" /></UFormField>
      <UFormField :label="$t('admin.themes.nameFr')"><UInput v-model="theme.name_fr" :maxlength="60" /></UFormField>
      <UFormField :label="$t('admin.themes.slug')"><UInput v-model="theme.slug" :maxlength="60" /></UFormField>
      <UFormField :label="$t('admin.themes.description')"><UInput v-model="theme.description" :maxlength="500" /></UFormField>
      <UFormField :label="$t('admin.themes.order')"><UInput v-model.number="theme.order" type="number" /></UFormField>
      <div class="flex gap-2">
        <UButton type="submit" size="sm" :disabled="!theme.name.trim()">{{ theme.id ? $t('community.save') : $t('admin.themes.add') }}</UButton>
        <UButton v-if="theme.id" size="sm" color="error" variant="ghost" icon="i-ri-delete-bin-line" :aria-label="$t('community.delete')" @click.prevent="remove(theme)" />
      </div>
    </form>
  </div>
</template>

<script setup lang="ts">
import type { AdminTheme } from '~/composables/useAdmin';
import { getApiErrorMessage } from '~/utils/api-error';

const { t } = useI18n();
const admin = useAdmin();
const { data, refresh } = await useAsyncData('admin-themes', () => admin.themes(), { server: false });

const blank = (): AdminTheme => ({ id: '', slug: '', name: '', name_fr: '', description: '', order: 0 });
const drafts = ref<AdminTheme[]>([blank()]);
// Existing themes are edited on copies; the last row creates a new one.
watch(data, (items) => { drafts.value = [...(items ?? []).map(i => ({ ...i })), blank()]; }, { immediate: true });
const problem = ref('');

async function act(action: () => Promise<unknown>) {
  problem.value = '';
  try {
    await action();
    await refresh();
  } catch (error) {
    problem.value = getApiErrorMessage(error, t('community.error'));
  }
}

const save = (theme: AdminTheme) => act(() => {
  const body = { name: theme.name, name_fr: theme.name_fr, slug: theme.slug || undefined, description: theme.description, order: theme.order };
  return theme.id ? admin.updateTheme(theme.id, body) : admin.createTheme(body);
});
const remove = (theme: AdminTheme) => act(() => admin.deleteTheme(theme.id));
</script>
