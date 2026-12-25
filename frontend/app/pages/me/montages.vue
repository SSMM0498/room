<template>
  <div class="w-full max-w-6xl mx-auto p-6 flex flex-col gap-6">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold">{{ $t('community.montages.title') }}</h1>
        <p class="text-muted">{{ $t('community.montages.subtitle') }}</p>
      </div>
      <UButton icon="i-ri-add-line" :to="localePath('/arduino')">{{ $t('community.montages.new') }}</UButton>
    </header>

    <UAlert v-if="problem" color="error" variant="subtle" :title="problem" />
    <p v-if="pending" class="text-muted">{{ $t('community.loading') }}</p>
    <p v-else-if="!montages?.length" class="text-muted">{{ $t('community.montages.empty') }}</p>

    <div v-else class="grid gap-4 grid-cols-[repeat(auto-fill,minmax(300px,1fr))]">
      <UCard v-for="montage in montages" :key="montage.id">
        <div class="flex flex-col gap-2">
          <div class="flex items-start justify-between gap-2">
            <template v-if="renaming === montage.id">
              <UInput v-model="newTitle" class="grow" autofocus :maxlength="120" @keyup.enter="rename(montage)" @keyup.esc="renaming = ''" />
              <UButton size="sm" icon="i-ri-check-line" :aria-label="$t('community.save')" @click="rename(montage)" />
            </template>
            <h2 v-else class="font-medium break-words">{{ montage.title }}</h2>
            <UBadge :color="statusColor(montage.status)" variant="subtle">{{ $t(`community.status.${montage.status}`) }}</UBadge>
          </div>
          <p v-if="montage.originalAuthor" class="text-sm text-muted">
            {{ $t('community.montages.copiedFrom') }}
            <NuxtLink :to="localePath(`/profile/${montage.originalAuthor.username}`)" class="underline">@{{ montage.originalAuthor.username }}</NuxtLink>
          </p>
          <p class="text-sm text-muted">
            {{ $t('community.montages.parts', montage.partCount) }} · {{ new Date(montage.updated).toLocaleDateString(locale) }}
          </p>
          <div class="flex flex-wrap gap-2 mt-2">
            <UButton size="sm" icon="i-ri-cpu-line" :to="localePath(`/arduino?montage=${montage.id}`)">{{ $t('community.montages.open') }}</UButton>
            <UButton size="sm" variant="outline" color="neutral" icon="i-ri-edit-line" @click="startRename(montage)">{{ $t('community.montages.rename') }}</UButton>
            <UButton size="sm" variant="outline" color="neutral" icon="i-ri-file-copy-line" @click="duplicate(montage)">{{ $t('community.montages.duplicate') }}</UButton>
            <UButton size="sm" variant="outline" color="neutral" icon="i-ri-share-line" @click="share(montage)">{{ $t('community.montages.share') }}</UButton>
            <UButton
v-if="montage.status !== 'public' && montage.status !== 'unlisted' && montage.status !== 'review'" size="sm" variant="outline" icon="i-ri-upload-2-line"
              @click="publishing = montage">{{ $t('community.montages.publish') }}</UButton>
            <UButton v-else-if="montage.status !== 'review'" size="sm" variant="outline" color="neutral" icon="i-ri-eye-off-line" @click="unpublish(montage)">
              {{ $t('community.unpublish') }}
            </UButton>
            <UButton size="sm" variant="ghost" color="error" icon="i-ri-delete-bin-line" @click="deleting = montage">{{ $t('community.delete') }}</UButton>
          </div>
        </div>
      </UCard>
    </div>

    <CommunityMontagePublishModal
:open="!!publishing" :montage="publishing" :verified="!!user?.verified"
      @update:open="v => { if (!v) publishing = null; }" @published="refresh()" />

    <UModal
:open="!!deleting" :title="$t('community.montages.deleteTitle')" :description="$t('community.montages.deleteText', { title: deleting?.title })"
      @update:open="v => { if (!v) deleting = null; }">
      <template #footer>
        <UButton variant="ghost" color="neutral" @click="deleting = null">{{ $t('community.cancel') }}</UButton>
        <UButton color="error" :loading="busy" @click="confirmDelete">{{ $t('community.delete') }}</UButton>
      </template>
    </UModal>
  </div>
</template>

<script setup lang="ts">
import type { MontageCard } from '#shared/types/school';
import { getApiErrorMessage } from '~/utils/api-error';

definePageMeta({ middleware: 'auth' });
const { t, locale } = useI18n();
const localePath = useLocalePath();
const toast = useToast();
const user = useAuthUser() as Ref<{ verified?: boolean } | null>;
const api = useMontages();
useHead({ title: t('community.montages.title') });

const { data: montages, pending, refresh } = await useAsyncData('my-montages', () => api.mine(), { server: false });

const problem = ref('');
const busy = ref(false);
const renaming = ref('');
const newTitle = ref('');
const publishing = ref<MontageCard | null>(null);
const deleting = ref<MontageCard | null>(null);

const statusColor = (status: string) => (({ public: 'success', unlisted: 'info', review: 'warning' }) as Record<string, 'success' | 'info' | 'warning'>)[status] ?? 'neutral';

async function run(action: () => Promise<unknown>) {
  problem.value = '';
  try {
    await action();
    await refresh();
  } catch (error) {
    problem.value = getApiErrorMessage(error, t('community.error'));
  }
}

function startRename(montage: MontageCard) {
  renaming.value = montage.id;
  newTitle.value = montage.title;
}

const rename = (montage: MontageCard) => run(async () => {
  if (newTitle.value.trim() && newTitle.value.trim() !== montage.title) await api.rename(montage.id, newTitle.value.trim());
  renaming.value = '';
});

const duplicate = (montage: MontageCard) => run(() => api.copy(montage.id));
const unpublish = (montage: MontageCard) => run(() => api.setStatus(montage.id, 'draft'));

async function share(montage: MontageCard) {
  const link = `${window.location.origin}${localePath(`/montage/${montage.id}`)}`;
  try {
    await navigator.clipboard.writeText(link);
    toast.add({ title: t('community.montages.linkCopied'), description: link, color: 'success' });
  } catch {
    toast.add({ title: link });
  }
}

async function confirmDelete() {
  if (!deleting.value) return;
  busy.value = true;
  const id = deleting.value.id;
  await run(() => api.remove(id));
  deleting.value = null;
  busy.value = false;
}
</script>
