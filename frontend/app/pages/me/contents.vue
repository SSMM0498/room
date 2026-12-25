<template>
  <div class="w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
    <DsHeading :title="$t('community.dashboard.title')" :subtitle="$t('community.dashboard.subtitle')">
      <DsButton icon="i-ri-add-line" :to="localePath('/publish')">{{ $t('community.dashboard.new') }}</DsButton>
    </DsHeading>

    <DsTabs v-model="tab" :items="tabs" :content="false" />
    <DsAlert v-if="problem" color="error" :title="problem" />
    <p v-if="pending" class="text-muted">{{ $t('community.loading') }}</p>
    <DsEmpty v-else-if="!rows.length" icon="i-ri-slideshow-line" :text="$t('community.dashboard.empty')" />

    <div v-else class="flex flex-col gap-3">
      <article v-for="row in rows" :key="`${row.type}-${row.id}`" class="flex flex-wrap items-center gap-x-5 gap-y-4 rounded-card bg-default dark:bg-elevated shadow-card p-5">
        <span class="grid place-items-center size-12 rounded-full shrink-0" :style="{ backgroundColor: row.style.bg, color: row.style.ink }">
          <Icon :name="row.icon" class="size-6" />
        </span>
        <div class="flex flex-col gap-1.5 grow basis-64 min-w-0">
          <h2 class="text-lg font-extrabold leading-tight break-words">{{ row.title }}</h2>
          <div class="flex flex-wrap items-center gap-2">
            <DsTag :color="statusColor(row.status)">{{ $t(`community.status.${row.status}`) }}</DsTag>
            <DsTag variant="outline" color="neutral">{{ $t(`community.dashboard.type.${row.type}`) }}</DsTag>
          </div>
        </div>
        <dl v-if="row.stats" class="flex gap-5 text-center text-xs text-muted">
          <div v-for="stat in (['reads', 'completed', 'useful', 'notUseful'] as const)" :key="stat" class="flex flex-col-reverse">
            <dt>{{ $t(`community.dashboard.${stat}`) }}</dt>
            <dd class="text-lg font-extrabold text-default">{{ stat === 'reads' ? row.stats.learners : row.stats[stat] }}</dd>
          </div>
        </dl>
        <div class="flex gap-2">
          <DsButton v-if="row.type === 'course' && row.status !== 'removed'" color="neutral" :to="localePath(`/publish?id=${row.id}`)">
            {{ $t('community.dashboard.edit') }}
          </DsButton>
          <DsButton v-else-if="row.type === 'montage'" color="neutral" :aria-label="$t('community.montages.open')" :to="localePath(row.open)">
            {{ $t('community.montages.openShort') }}
          </DsButton>
          <DsMenu v-if="menuOf(row).length" :items="menuOf(row)" align="end">
            <DsButton variant="soft" color="neutral" icon="i-ri-more-2-fill" :aria-label="$t('community.more')" />
          </DsMenu>
        </div>
      </article>
    </div>

    <DsModal
:open="!!deleting" :title="$t('community.dashboard.deleteTitle')" :description="$t('community.dashboard.deleteText', { title: deleting?.title })"
      @update:open="v => { if (!v) deleting = null; }">
      <template #footer>
        <DsButton variant="ghost" color="neutral" @click="deleting = null">{{ $t('community.cancel') }}</DsButton>
        <DsButton color="error" @click="confirmDelete">{{ $t('community.delete') }}</DsButton>
      </template>
    </DsModal>

    <DsModal :open="noteOpen" :title="$t('community.dashboard.noteTitle')" @update:open="v => { noteOpen = v; }">
      <template #body>
        <CommunityModerationNote v-if="noteText" :note="noteText" />
        <p v-else class="text-muted">{{ $t('community.dashboard.noNote') }}</p>
      </template>
    </DsModal>
  </div>
</template>

<script setup lang="ts">
import type { ContentStatus } from '#shared/types/school';
import type { DsMenuItem } from '~/utils/ds';
import type { ThemeStyle } from '~/utils/course-duration';
import { getApiErrorMessage } from '~/utils/api-error';

interface Row {
  type: 'course' | 'montage';
  id: string;
  /** Where a montage opens: its workshop. */
  open: string;
  icon: string;
  title: string;
  status: ContentStatus;
  everPublished: boolean;
  link: string | null;
  stats: { learners: number; completed: number; useful: number; notUseful: number } | null;
  updated: string;
  /** The pastel colour of its card in the catalog. */
  style: ThemeStyle;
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
    type: 'course', id: c.id, open: '', icon: 'i-ri-slideshow-line', title: c.title, status: c.status, everPublished: !!c.published_at,
    link: `/catalog/course/${c.slug}`, stats: c.stats, updated: c.created, style: courseStyle(c),
  })),
  ...(data.value?.montages ?? []).map<Row>(m => ({
    type: 'montage', id: m.id, open: montagePath(m), icon: workshopIcon(m.workshop), title: m.title, status: m.status, everPublished: !!m.published_at,
    link: `/montage/${m.id}`, stats: null, updated: m.updated, style: themeStyle(m.themes[0] ?? m.title),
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

/** What may be done with a content besides editing it, by its status. */
function menuOf(row: Row): DsMenuItem[][] {
  const { status } = row;
  const online = status === 'public' || status === 'unlisted';
  const item = (shown: boolean, label: string, icon: string, onSelect: () => void): DsMenuItem[] => (shown ? [{ label: t(label), icon, onSelect }] : []);
  return [
    [
      ...(online && row.link ? [{ label: t('community.dashboard.view'), icon: 'i-ri-eye-line', to: localePath(row.link) }] : []),
      ...item(row.everPublished && (status === 'draft' || status === 'archived'), 'community.dashboard.publishAgain', 'i-ri-upload-2-line', () => { void move(row, 'public'); }),
      ...item(online, 'community.unpublish', 'i-ri-eye-off-line', () => { void move(row, 'draft'); }),
      ...item(online || status === 'draft', 'community.dashboard.archive', 'i-ri-archive-line', () => { void move(row, 'archived'); }),
      ...item(status === 'draft' || status === 'review' || status === 'removed', 'community.dashboard.note', 'i-ri-chat-1-line', () => { void showNote(row); }),
    ],
    item(status !== 'removed', 'community.delete', 'i-ri-delete-bin-line', () => { deleting.value = row; }),
  ].filter(group => group.length);
}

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
