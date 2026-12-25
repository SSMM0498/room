<template>
  <div class="w-full max-w-6xl mx-auto p-6 flex flex-col gap-6">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold">{{ $t('community.dashboard.title') }}</h1>
        <p class="text-muted">{{ $t('community.dashboard.subtitle') }}</p>
      </div>
      <UButton icon="i-ri-add-line" :to="localePath('/publish')">{{ $t('community.dashboard.new') }}</UButton>
    </header>

    <UTabs v-model="tab" :items="tabs" :content="false" />
    <UAlert v-if="problem" color="error" variant="subtle" :title="problem" />
    <p v-if="pending" class="text-muted">{{ $t('community.loading') }}</p>
    <p v-else-if="!rows.length" class="text-muted">{{ $t('community.dashboard.empty') }}</p>

    <div v-else class="flex flex-col gap-3">
      <UCard v-for="row in rows" :key="`${row.type}-${row.id}`">
        <div class="flex flex-col gap-3">
          <div class="flex flex-wrap items-center gap-2">
            <UIcon :name="row.type === 'course' ? 'i-ri-slideshow-line' : 'i-ri-cpu-line'" class="size-5 text-muted" />
            <h2 class="font-medium">{{ row.title }}</h2>
            <UBadge :color="statusColor(row.status)" variant="subtle">{{ $t(`community.status.${row.status}`) }}</UBadge>
            <UBadge variant="outline" color="neutral">{{ $t(`community.dashboard.type.${row.type}`) }}</UBadge>
          </div>
          <dl v-if="row.stats" class="flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted">
            <div>{{ $t('community.dashboard.reads') }}: <b class="text-default">{{ row.stats.learners }}</b></div>
            <div>{{ $t('community.dashboard.completed') }}: <b class="text-default">{{ row.stats.completed }}</b></div>
            <div>{{ $t('community.dashboard.useful') }}: <b class="text-default">{{ row.stats.useful }}</b></div>
            <div>{{ $t('community.dashboard.notUseful') }}: <b class="text-default">{{ row.stats.notUseful }}</b></div>
          </dl>
          <div class="flex flex-wrap gap-2">
            <UButton v-if="row.type === 'course' && row.status !== 'removed'" size="sm" icon="i-ri-edit-line" :to="localePath(`/publish?id=${row.id}`)">
              {{ $t('community.dashboard.edit') }}
            </UButton>
            <UButton v-if="row.type === 'montage'" size="sm" icon="i-ri-cpu-line" :to="localePath(`/arduino?montage=${row.id}`)">
              {{ $t('community.montages.open') }}
            </UButton>
            <UButton v-if="row.link && (row.status === 'public' || row.status === 'unlisted')" size="sm" variant="outline" color="neutral" icon="i-ri-eye-line" :to="localePath(row.link)">
              {{ $t('community.dashboard.view') }}
            </UButton>
            <UButton v-if="row.status === 'public' || row.status === 'unlisted'" size="sm" variant="outline" color="neutral" @click="move(row, 'draft')">
              {{ $t('community.unpublish') }}
            </UButton>
            <UButton
v-if="row.status === 'public' || row.status === 'unlisted' || row.status === 'draft'" size="sm" variant="outline" color="neutral" icon="i-ri-archive-line"
              @click="move(row, 'archived')">{{ $t('community.dashboard.archive') }}</UButton>
            <UButton v-if="row.everPublished && (row.status === 'draft' || row.status === 'archived')" size="sm" variant="outline" @click="move(row, 'public')">
              {{ $t('community.dashboard.publishAgain') }}
            </UButton>
            <UButton v-if="row.status === 'draft' || row.status === 'review' || row.status === 'removed'" size="sm" variant="ghost" color="neutral" icon="i-ri-chat-1-line" @click="showNote(row)">
              {{ $t('community.dashboard.note') }}
            </UButton>
            <UButton v-if="row.status !== 'removed'" size="sm" variant="ghost" color="error" icon="i-ri-delete-bin-line" @click="deleting = row">{{ $t('community.delete') }}</UButton>
          </div>
        </div>
      </UCard>
    </div>

    <UModal
:open="!!deleting" :title="$t('community.dashboard.deleteTitle')" :description="$t('community.dashboard.deleteText', { title: deleting?.title })"
      @update:open="v => { if (!v) deleting = null; }">
      <template #footer>
        <UButton variant="ghost" color="neutral" @click="deleting = null">{{ $t('community.cancel') }}</UButton>
        <UButton color="error" @click="confirmDelete">{{ $t('community.delete') }}</UButton>
      </template>
    </UModal>

    <UModal :open="noteOpen" :title="$t('community.dashboard.noteTitle')" @update:open="v => { noteOpen = v; }">
      <template #body>
        <CommunityModerationNote v-if="noteText" :note="noteText" />
        <p v-else class="text-muted">{{ $t('community.dashboard.noNote') }}</p>
      </template>
    </UModal>
  </div>
</template>

<script setup lang="ts">
import type { ContentStatus } from '#shared/types/school';
import { getApiErrorMessage } from '~/utils/api-error';

interface Row {
  type: 'course' | 'montage';
  id: string;
  title: string;
  status: ContentStatus;
  everPublished: boolean;
  link: string | null;
  stats: { learners: number; completed: number; useful: number; notUseful: number } | null;
  updated: string;
}

definePageMeta({ middleware: 'auth' });
const { t } = useI18n();
const localePath = useLocalePath();
const authored = useAuthorContents();
const montagesApi = useMontages();
useHead({ title: t('community.dashboard.title') });

const { data, pending, refresh } = await useAsyncData('author-contents', () => authored.contents(), { server: false });

const tab = ref('all');
const statuses: ContentStatus[] = ['draft', 'review', 'public', 'unlisted', 'archived', 'removed'];
const tabs = computed(() => [
  { label: `${t('community.dashboard.all')} (${statuses.reduce((n, s) => n + (data.value?.counts[s] ?? 0), 0)})`, value: 'all' },
  ...statuses.map(s => ({ label: `${t(`community.status.${s}`)} (${data.value?.counts[s] ?? 0})`, value: s })),
]);

const allRows = computed<Row[]>(() => [
  ...(data.value?.courses ?? []).map<Row>(c => ({
    type: 'course', id: c.id, title: c.title, status: c.status, everPublished: !!c.published_at,
    link: `/catalog/course/${c.slug}`, stats: c.stats, updated: c.created,
  })),
  ...(data.value?.montages ?? []).map<Row>(m => ({
    type: 'montage', id: m.id, title: m.title, status: m.status, everPublished: !!m.published_at,
    link: `/montage/${m.id}`, stats: null, updated: m.updated,
  })),
].sort((a, b) => b.updated.localeCompare(a.updated)));
const rows = computed(() => allRows.value.filter(r => tab.value === 'all' || r.status === tab.value));

const statusColor = (status: string) => (({ public: 'success', unlisted: 'info', review: 'warning', removed: 'error' }) as Record<string, 'success' | 'info' | 'warning' | 'error'>)[status] ?? 'neutral';

const problem = ref('');
const deleting = ref<Row | null>(null);
const noteOpen = ref(false);
const noteText = ref('');

async function run(action: () => Promise<unknown>) {
  problem.value = '';
  try {
    await action();
    await refresh();
  } catch (error) {
    problem.value = getApiErrorMessage(error, t('community.error'));
  }
}

const move = (row: Row, status: string) => run(() => (row.type === 'course' ? authored.setStatus(row.id, status) : montagesApi.setStatus(row.id, status)));

async function confirmDelete() {
  const row = deleting.value;
  deleting.value = null;
  if (row) await run(() => (row.type === 'course' ? authored.remove(row.id) : montagesApi.remove(row.id)));
}

// The note is private to the author, so it is fetched on demand rather than listed.
async function showNote(row: Row) {
  noteText.value = '';
  noteOpen.value = true;
  try {
    noteText.value = (row.type === 'course' ? await authored.edit(row.id) : await montagesApi.get(row.id)).moderation_note ?? '';
  } catch (error) {
    problem.value = getApiErrorMessage(error, t('community.error'));
  }
}
</script>
