<template>
  <DsModal v-model:open="open" :title="$t('community.montages.publishTitle')" :description="$t(montage?.workshop === 'design' ? 'community.montages.publishModelText' : 'community.montages.publishText')">
    <template #body>
      <div v-if="result" class="flex flex-col gap-3">
        <CommunityPublishVerdict :result="result" />
        <DsButton class="self-end" @click="close">{{ $t('community.close') }}</DsButton>
      </div>
      <form v-else class="flex flex-col gap-4" @submit.prevent="send">
        <DsAlert v-if="!verified" color="warning" icon="i-ri-mail-line" :title="$t('community.verifyRequired')">
          <template #description>
            <NuxtLink :to="localePath('/settings')" class="underline">{{ $t('community.verifyLink') }}</NuxtLink>
          </template>
        </DsAlert>
        <DsField :label="$t('community.visibility.label')">
          <DsRadioGroup v-model="visibility" :items="visibilityItems" />
        </DsField>
        <DsField :label="$t('community.fields.description')">
          <DsTextarea v-model="description" :rows="4" :maxlength="5000" class="w-full" />
        </DsField>
        <DsField :label="$t('community.fields.themes')">
          <CommunityThemePicker v-model="themes" />
        </DsField>
        <DsAlert v-if="problem" color="error" :title="problem" />
        <ul v-if="compileErrors.length" class="text-sm font-mono bg-elevated rounded p-3 max-h-40 overflow-auto">
          <li v-for="(e, i) in compileErrors" :key="i">{{ e.line ? `${e.line}: ` : '' }}{{ translateCompileError(e, locale === 'fr' ? 'fr' : 'en') }}</li>
        </ul>
        <div class="flex justify-end gap-2">
          <DsButton variant="ghost" color="neutral" @click="close">{{ $t('community.cancel') }}</DsButton>
          <DsButton type="submit" :loading="busy" :disabled="!verified">{{ $t('community.montages.publish') }}</DsButton>
        </div>
      </form>
    </template>
  </DsModal>
</template>

<script setup lang="ts">
import type { MontageCard, PreSortResponse } from '#shared/types/school';
import type { ArduinoCompileIssue } from '~~/shared/utils/arduino';
import { translateCompileError } from '~/lib/arduino/errors';
import { getApiErrorMessage } from '~/utils/api-error';

const props = defineProps<{ montage: MontageCard | null; verified: boolean }>();
const emit = defineEmits<{ published: [] }>();
const open = defineModel<boolean>('open', { default: false });
const { t, locale } = useI18n();
const localePath = useLocalePath();
const api = useMontages();

const visibility = ref<'public' | 'unlisted'>('public');
const description = ref('');
const themes = ref<string[]>([]);
const busy = ref(false);
const problem = ref('');
const compileErrors = ref<ArduinoCompileIssue[]>([]);
const result = ref<PreSortResponse | null>(null);

const visibilityItems = computed(() => [
  { value: 'public', label: t('community.visibility.public'), description: t('community.visibility.publicText') },
  { value: 'unlisted', label: t('community.visibility.unlisted'), description: t('community.visibility.unlistedText') },
]);

// A fresh form each time the window opens.
watch(open, (isOpen) => {
  if (!isOpen || !props.montage) return;
  description.value = props.montage.description;
  themes.value = props.montage.themes.map(th => th.id);
  visibility.value = 'public';
  result.value = null;
  problem.value = '';
  compileErrors.value = [];
});

async function send() {
  if (!props.montage) return;
  busy.value = true;
  problem.value = '';
  compileErrors.value = [];
  try {
    result.value = await api.publish(props.montage.id, { visibility: visibility.value, description: description.value, themes: themes.value });
    emit('published');
  } catch (error) {
    const data = (error as { data?: { data?: { code?: string; errors?: ArduinoCompileIssue[] } } }).data?.data;
    if (data?.code === 'compile-errors') {
      problem.value = t('community.montages.compileErrors');
      compileErrors.value = data.errors ?? [];
    } else if (data?.code === 'no-parts') {
      problem.value = t(props.montage?.workshop === 'design' ? 'community.montages.noSolid' : 'community.montages.noParts');
    } else {
      problem.value = getApiErrorMessage(error, t('community.error'));
    }
  } finally {
    busy.value = false;
  }
}

const close = () => { open.value = false; };
</script>
