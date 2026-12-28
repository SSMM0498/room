<template>
  <!-- Everything one has made, whatever its type and its status. -->
  <div class="w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 pb-16 flex flex-col gap-6">
    <DsHeading :title="$t('header.menu.creations')" :subtitle="$t('community.dashboard.subtitle')">
      <DsButton icon="i-ri-add-line" :to="localePath('/publish')">{{ $t('header.create') }}</DsButton>
    </DsHeading>

    <div class="flex flex-wrap items-center gap-3">
      <div class="flex gap-2 overflow-x-auto no-scrollbar py-1" role="group" :aria-label="$t('community.dashboard.types')">
        <DsButton
          v-for="one in filters" :key="one.value" size="sm" class="shrink-0" :icon="one.icon" :color="one.value === type ? 'primary' : 'neutral'" :variant="one.value === type ? 'solid' : 'soft'"
          :aria-pressed="one.value === type" :data-testid="`creations-${one.value}`" @click="show(one.value)"
        >{{ one.label }} ({{ one.count }})</DsButton>
      </div>
      <DsSelect v-model="status" :items="statusItems" class="w-44 sm:ml-auto" :aria-label="$t('admin.catalog.status')" />
    </div>

    <DsAlert v-if="problem || error" color="error" :title="problem || $t('community.error')" />
    <p v-if="pending && !data" class="text-muted">{{ $t('community.loading') }}</p>
    <CatalogIdeas v-else-if="!rows.length" :about="type === 'all' ? 'creations' : type" :icon="type === 'all' ? 'i-ri-folder-open-line' : ICONS[type]" :text="$t('community.dashboard.empty')">
      <DsButton :to="localePath(NEW[type])">{{ $t('header.create') }}</DsButton>
    </CatalogIdeas>

    <div v-else class="flex flex-col gap-3">
      <article v-for="row in rows" :key="`${row.type}-${row.id}`" class="flex flex-wrap items-center gap-x-5 gap-y-4 rounded-card bg-default dark:bg-elevated shadow-card p-5" :data-testid="`creation-${row.id}`">
        <span class="grid place-items-center size-12 rounded-full shrink-0" :style="{ backgroundColor: row.style.bg, color: row.style.ink }">
          <Icon :name="row.icon" class="size-6" />
        </span>
        <div class="flex flex-col gap-1.5 grow basis-64 min-w-0">
          <h2 class="text-lg font-extrabold leading-tight break-words">{{ row.title }}</h2>
          <div class="flex flex-wrap items-center gap-2">
            <DsTag variant="outline" color="neutral">{{ $t(`community.dashboard.type.${row.type}`) }}</DsTag>
            <DsTag v-if="row.starts" color="info" icon="i-ri-calendar-line">{{ liveDate(row.starts, locale) }}</DsTag>
            <DsTag v-else-if="row.type === 'live' && !row.status" color="error" variant="solid">{{ $t('catalog.live.now') }}</DsTag>
            <DsTag v-if="row.replay" variant="outline" color="neutral" icon="i-ri-history-line">{{ $t('catalog.type.live') }}</DsTag>
            <DsTag v-if="row.status" :color="statusColor(row.status)">{{ $t(`community.status.${row.status}`) }}</DsTag>
            <span v-if="row.note" class="text-sm text-muted">{{ row.note }}</span>
            <span v-if="row.montage?.originalAuthor" class="text-sm text-muted">
              {{ $t('community.montages.copiedFrom') }} <NuxtLink :to="localePath(`/profile/${row.montage.originalAuthor.username}`)" class="underline">@{{ row.montage.originalAuthor.username }}</NuxtLink>
            </span>
          </div>
        </div>
        <dl v-if="row.stats" class="flex gap-5 text-center text-xs text-muted">
          <div v-for="stat in (['reads', 'completed', 'useful', 'notUseful'] as const)" :key="stat" class="flex flex-col-reverse">
            <dt>{{ $t(`community.dashboard.${stat}`) }}</dt>
            <dd class="text-lg font-extrabold text-default">{{ stat === 'reads' ? row.stats.learners : row.stats[stat] }}</dd>
          </div>
        </dl>
        <div class="flex gap-2">
          <DsButton v-if="row.open" color="neutral" :to="localePath(row.open)">{{ $t(row.openLabel) }}</DsButton>
          <DsMenu v-if="menuOf(row).length" :items="menuOf(row)" align="end">
            <DsButton variant="soft" color="neutral" icon="i-ri-more-2-fill" :aria-label="$t('community.more')" />
          </DsMenu>
        </div>
      </article>
    </div>

    <CommunityMontagePublishModal
      :open="!!publishing" :montage="publishing" :verified="!!user?.verified"
      @update:open="v => { if (!v) publishing = null; }" @published="refresh()" />

    <DsModal :open="!!renaming" :title="$t('community.montages.rename')" @update:open="v => { if (!v) renaming = null; }">
      <template #body>
        <form class="flex gap-2" @submit.prevent="rename">
          <DsInput v-model="newTitle" class="grow" autofocus :maxlength="120" :aria-label="$t('community.fields.title')" />
          <DsButton type="submit" :disabled="!newTitle.trim()">{{ $t('community.save') }}</DsButton>
        </form>
      </template>
    </DsModal>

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
import type { LiveCard } from '#shared/types/live';
import type { ContentStatus, CourseCard, MontageCard, SessionUser } from '#shared/types/school';
import { CONTENT_STATUSES } from '#shared/types/school';
import type { DsMenuItem } from '~/utils/ds';
import type { ThemeStyle } from '~/utils/course-duration';
import { getApiErrorMessage, refusedReasons } from '~/utils/api-error';

const TYPES = ['tutorial', 'path', 'live', 'circuit', 'model'] as const;
type RowType = (typeof TYPES)[number];
type Filter = 'all' | RowType;

interface Row {
  type: RowType;
  /** Where it is kept: this says which route changes it. */
  from: 'course' | 'montage' | 'path' | 'live';
  id: string;
  icon: string;
  title: string;
  /** Null for a live, which is in progress or announced. */
  status: ContentStatus | null;
  everPublished: boolean;
  /** Its public page. */
  link: string;
  /** The main button. */
  open: string;
  openLabel: string;
  /** Changed by the administrators only: its author looks at it. */
  locked?: boolean;
  note?: string;
  stats?: CourseCard['stats'];
  starts?: string | null;
  /** A live recorded, which is a course. */
  replay?: boolean;
  updated: string;
  style: ThemeStyle;
  montage?: MontageCard;
  live?: LiveCard;
}

definePageMeta({ middleware: 'auth' });
const { t, locale } = useI18n();
const route = useRoute();
const router = useRouter();
const localePath = useLocalePath();
const toast = useToast();
const user = useAuthUser() as Ref<SessionUser | null>;
const authored = useAuthorContents();
const montagesApi = useMontages();
const pathsApi = usePaths();
const planned = usePlannedLives();
useHead({ title: () => t('header.menu.creations') });

const { data, pending, error, refresh } = await useAsyncData('author-contents', () => authored.contents(), { server: false });

const isAdminUser = computed(() => user.value?.role === 'admin');
const allRows = computed<Row[]>(() => [
  ...(data.value?.lives ?? []).map<Row>(l => ({
    type: 'live', from: 'live', id: l.id, icon: 'i-ri-live-line', title: l.title, status: null, everPublished: false, live: l, starts: l.starts,
    link: '', open: `${workshopPath(l.workshop)}?live=${l.id}`, openLabel: l.starts ? 'community.live.start' : 'community.montages.openShort', updated: '9', style: themeStyle(l.title),
  })),
  ...(data.value?.courses ?? []).map<Row>(c => ({
    type: c.type === 'live' ? 'live' : 'tutorial', from: 'course', id: c.id, icon: c.type === 'live' ? 'i-ri-live-line' : 'i-ri-slideshow-line', title: c.title, status: c.status, everPublished: !!c.published_at,
    locked: c.kind === 'course' && !isAdminUser.value, replay: c.type === 'live', note: c.kind === 'course' ? t('catalog.shelves.official') : undefined,
    link: `/catalog/course/${c.slug}`, open: c.status === 'removed' ? '' : `/publish?id=${c.id}`, openLabel: 'community.dashboard.edit', stats: c.stats, updated: c.created, style: courseStyle(c),
  })),
  ...(data.value?.paths ?? []).map<Row>((p) => {
    const locked = p.kind === 'course' && !isAdminUser.value;
    const link = `/catalog/path/${p.slug}`;
    return {
      type: 'path', from: 'path', id: p.id, icon: 'i-ri-route-line', title: p.title, status: p.status, everPublished: !!p.published_at || p.status === 'archived', locked,
      note: [p.kind === 'course' && t('catalog.shelves.official'), t('admin.catalog.courseCount', p.courseCount)].filter(Boolean).join(' · '),
      link, open: p.status === 'removed' ? '' : locked ? link : `/publish?type=path&id=${p.id}`, openLabel: locked ? 'community.dashboard.view' : 'community.dashboard.edit',
      updated: p.created, style: themeStyle(p.themes[0] ?? p.title),
    };
  }),
  ...(data.value?.montages ?? []).map<Row>(m => ({
    type: m.workshop === 'design' ? 'model' : 'circuit', from: 'montage', id: m.id, icon: workshopIcon(m.workshop), title: m.title, status: m.status, everPublished: !!m.published_at, montage: m,
    note: t(m.workshop === 'design' ? 'community.montages.objects' : 'community.montages.parts', m.partCount),
    link: `/circuit/${m.id}`, open: montagePath(m), openLabel: 'community.montages.openShort', updated: m.updated, style: themeStyle(m.themes[0] ?? m.title),
  })),
].sort((a, b) => b.updated.localeCompare(a.updated)));

// --- Filters: the type is in the address, so that the workshops can lead to their own
const type = computed<Filter>(() => TYPES.find(one => one === route.query.type) ?? 'all');
const show = (value: Filter) => router.replace({ query: value === 'all' ? {} : { type: value } });
const status = ref<ContentStatus | 'all'>('all');
const statusItems = computed(() => [{ value: 'all' as const, label: t('community.dashboard.anyStatus') }, ...CONTENT_STATUSES.map(s => ({ value: s, label: t(`community.status.${s}`) }))]);
const ICONS: Record<RowType, string> = { tutorial: 'i-ri-slideshow-line', path: 'i-ri-route-line', live: 'i-ri-live-line', circuit: 'i-ri-cpu-line', model: 'i-ri-box-3-line' };
/** Where the button of an empty list leads: straight to the type on show. */
const NEW: Record<Filter, string> = { all: '/publish', circuit: '/arduino', model: '/design', tutorial: '/publish?type=tutorial', path: '/publish?type=path', live: '/publish?type=live' };
const filters = computed(() => [
  { value: 'all' as Filter, label: t('community.dashboard.all'), icon: undefined, count: allRows.value.length },
  ...TYPES.map(one => ({ value: one as Filter, label: t(`community.dashboard.many.${one}`), icon: ICONS[one], count: allRows.value.filter(row => row.type === one).length })),
]);
const rows = computed(() => allRows.value.filter(row => (type.value === 'all' || row.type === type.value) && (status.value === 'all' || row.status === status.value)));

const statusColor = (one: string) => (({ public: 'success', unlisted: 'info', review: 'warning', removed: 'error' }) as Record<string, 'success' | 'info' | 'warning' | 'error'>)[one] ?? 'neutral';

const problem = ref('');
const deleting = ref<Row | null>(null);
const publishing = ref<MontageCard | null>(null);
const renaming = ref<Row | null>(null);
const newTitle = ref('');
const noteOpen = ref(false);
const noteText = ref('');

async function run(action: () => Promise<unknown>) {
  problem.value = '';
  try {
    await action();
    await refresh();
  } catch (e) {
    const reasons = refusedReasons(e);
    problem.value = reasons
      ? [t('community.changeRefused'), ...reasons.map(reason => t(`community.reasons.${reason}`))].join(' ')
      : (e as { data?: { data?: { code?: string } } }).data?.data?.code === 'too-few-courses' ? t('community.path.tooFew') : getApiErrorMessage(e, t('community.error'));
  }
}

const clientOf = (row: Row) => (row.from === 'course' ? authored : row.from === 'path' ? pathsApi : montagesApi);
const move = (row: Row, to: string) => run(() => clientOf(row).setStatus(row.id, to));

/** What may be done with a creation besides opening it, by its type and its status. */
function menuOf(row: Row): DsMenuItem[][] {
  const item = (shown: boolean, label: string, icon: string, onSelect: () => void): DsMenuItem[] => (shown ? [{ label: t(label), icon, onSelect }] : []);
  if (row.live) {
    const live = row.live;
    return row.starts
      ? [item(true, 'community.live.copyLink', 'i-ri-link', () => { void planned.copyLink(live); }), item(true, 'catalog.live.cancel', 'i-ri-delete-bin-line', () => { void planned.cancel(live).then(() => refresh()); })]
      : [];
  }
  if (row.locked) return [];
  const online = row.status === 'public' || row.status === 'unlisted';
  const offline = row.status === 'draft' || row.status === 'archived';
  const montage = row.montage;
  return [
    [
      ...(online ? [{ label: t('community.dashboard.view'), icon: 'i-ri-eye-line', to: localePath(row.link) }] : []),
      ...item(!!montage && row.status !== 'removed', 'community.montages.rename', 'i-ri-edit-line', () => { renaming.value = row; newTitle.value = row.title; }),
      ...item(!!montage && row.status !== 'removed', 'community.montages.duplicate', 'i-ri-file-copy-line', () => { void run(() => montagesApi.copy(row.id)); }),
      ...item(!!montage && row.status !== 'removed', 'community.montages.share', 'i-ri-share-line', () => { void share(row); }),
      ...item(!!montage && offline, 'community.montages.publish', 'i-ri-upload-2-line', () => { publishing.value = montage!; }),
      ...item(!montage && row.everPublished && offline, 'community.dashboard.publishAgain', 'i-ri-upload-2-line', () => { void move(row, 'public'); }),
      ...item(online, 'community.unpublish', 'i-ri-eye-off-line', () => { void move(row, 'draft'); }),
      ...item(online || row.status === 'draft', 'community.dashboard.archive', 'i-ri-archive-line', () => { void move(row, 'archived'); }),
      ...item(row.status === 'draft' || row.status === 'review' || row.status === 'removed', 'community.dashboard.note', 'i-ri-chat-1-line', () => { void showNote(row); }),
    ],
    item(row.status !== 'removed', 'community.delete', 'i-ri-delete-bin-line', () => { deleting.value = row; }),
  ].filter(group => group.length);
}

async function rename() {
  const row = renaming.value;
  const title = newTitle.value.trim();
  renaming.value = null;
  if (row && title && title !== row.title) await run(() => montagesApi.rename(row.id, title));
}

async function share(row: Row) {
  const link = `${window.location.origin}${localePath(row.link)}`;
  const copied = await navigator.clipboard.writeText(link).then(() => true, () => false);
  toast.add(copied ? { title: t('community.montages.linkCopied'), description: link, color: 'success' } : { title: link });
}

async function confirmDelete() {
  const row = deleting.value;
  deleting.value = null;
  if (row) await run(() => clientOf(row).remove(row.id));
}

// The note is private to the author, so it is fetched on demand rather than listed.
async function showNote(row: Row) {
  noteText.value = '';
  noteOpen.value = true;
  try {
    noteText.value = (row.from === 'montage' ? await montagesApi.get(row.id) : row.from === 'path' ? await pathsApi.edit(row.id) : await authored.edit(row.id)).moderation_note ?? '';
  } catch (e) {
    problem.value = getApiErrorMessage(e, t('community.error'));
  }
}
</script>
