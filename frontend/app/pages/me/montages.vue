<template>
  <div class="w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
    <DsHeading :title="$t('community.montages.title')" :subtitle="$t('community.montages.subtitle')">
      <DsButton icon="i-ri-box-3-line" variant="soft" :to="localePath('/design')">{{ $t('community.montages.newModel') }}</DsButton>
      <DsButton icon="i-ri-add-line" :to="localePath('/arduino')">{{ $t('community.montages.new') }}</DsButton>
    </DsHeading>

    <DsAlert v-if="problem" color="error" :title="problem" />
    <p v-if="pending" class="text-muted">{{ $t('community.loading') }}</p>
    <DsEmpty v-else-if="!montages?.length" icon="i-ri-cpu-line" :text="$t('community.montages.empty')" />

    <div v-else class="grid gap-5 grid-cols-[repeat(auto-fill,minmax(300px,1fr))]">
      <article v-for="montage in montages" :key="montage.id" class="flex flex-col rounded-card bg-default dark:bg-elevated shadow-card overflow-hidden">
        <div class="grow flex flex-col gap-4 p-5" :style="{ backgroundColor: styleOf(montage).bg }">
          <DsTag :color="statusColor(montage.status)" variant="solid" class="w-fit">{{ $t(`community.status.${montage.status}`) }}</DsTag>
          <div class="flex items-start justify-between gap-3">
            <form v-if="renaming === montage.id" class="flex gap-2 grow" @submit.prevent="rename(montage)">
              <DsInput v-model="newTitle" class="grow" autofocus :maxlength="120" @keyup.esc="renaming = ''" />
              <DsButton type="submit" icon="i-ri-check-line" :aria-label="$t('community.save')" />
            </form>
            <h2 v-else class="text-2xl font-extrabold leading-tight text-ink break-words min-w-0">{{ montage.title }}</h2>
            <span v-if="renaming !== montage.id" class="grid place-items-center size-12 rounded-full bg-white shrink-0">
              <Icon :name="workshopIcon(montage.workshop)" class="size-6" :style="{ color: styleOf(montage).ink }" />
            </span>
          </div>
          <p v-if="montage.originalAuthor" class="text-sm text-ink/75">
            {{ $t('community.montages.copiedFrom') }}
            <NuxtLink :to="localePath(`/profile/${montage.originalAuthor.username}`)" class="underline">@{{ montage.originalAuthor.username }}</NuxtLink>
          </p>
        </div>
        <div class="flex items-center gap-2 p-5">
          <div class="grow min-w-0">
            <p class="font-extrabold truncate">{{ $t(montage.workshop === 'design' ? 'community.montages.objects' : 'community.montages.parts', montage.partCount) }}</p>
            <p class="text-sm text-muted">{{ new Date(montage.updated).toLocaleDateString(locale) }}</p>
          </div>
          <DsButton color="neutral" :aria-label="$t('community.montages.open')" :to="localePath(montagePath(montage))">{{ $t('community.montages.openShort') }}</DsButton>
          <DsMenu :items="menuOf(montage)" align="end">
            <DsButton variant="soft" color="neutral" icon="i-ri-more-2-fill" :aria-label="$t('community.more')" />
          </DsMenu>
        </div>
      </article>
    </div>

    <CommunityMontagePublishModal
:open="!!publishing" :montage="publishing" :verified="!!user?.verified"
      @update:open="v => { if (!v) publishing = null; }" @published="refresh()" />

    <DsModal
:open="!!deleting" :title="$t('community.montages.deleteTitle')" :description="$t('community.montages.deleteText', { title: deleting?.title })"
      @update:open="v => { if (!v) deleting = null; }">
      <template #footer>
        <DsButton variant="ghost" color="neutral" @click="deleting = null">{{ $t('community.cancel') }}</DsButton>
        <DsButton color="error" :loading="busy" @click="confirmDelete">{{ $t('community.delete') }}</DsButton>
      </template>
    </DsModal>
  </div>
</template>

<script setup lang="ts">
import type { MontageCard } from '#shared/types/school';
import type { DsMenuItem } from '~/utils/ds';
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

const styleOf = (montage: MontageCard) => themeStyle(montage.themes[0] ?? montage.title);

/** Everything but opening a montage is in the menu of its card. */
function menuOf(montage: MontageCard): DsMenuItem[][] {
  const online = montage.status === 'public' || montage.status === 'unlisted';
  return [
    [
      { label: t('community.montages.rename'), icon: 'i-ri-edit-line', onSelect: () => startRename(montage) },
      { label: t('community.montages.duplicate'), icon: 'i-ri-file-copy-line', onSelect: () => { void duplicate(montage); } },
      { label: t('community.montages.share'), icon: 'i-ri-share-line', onSelect: () => { void share(montage); } },
      ...(online
        ? [{ label: t('community.unpublish'), icon: 'i-ri-eye-off-line', onSelect: () => { void unpublish(montage); } }]
        : montage.status === 'review'
          ? []
          : [{ label: t('community.montages.publish'), icon: 'i-ri-upload-2-line', onSelect: () => { publishing.value = montage; } }]),
    ],
    [{ label: t('community.delete'), icon: 'i-ri-delete-bin-line', onSelect: () => { deleting.value = montage; } }],
  ];
}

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
