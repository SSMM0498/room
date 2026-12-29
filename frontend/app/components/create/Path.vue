<template>
  <!-- A path: its text, its courses in order, then its publication. -->
  <div class="flex flex-col gap-6">
    <CreateSteps :steps="steps" :current="step" @go="goTo" />

    <DsAlert v-if="problem" color="error" :title="problem" />
    <p v-if="loading" class="text-muted">{{ $t('community.loading') }}</p>

    <div v-else class="grid gap-6 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] items-start">
      <DsCard>
        <form v-if="step === 'info'" class="flex flex-col gap-5" @submit.prevent="saveInfo">
          <DsField :label="$t('community.fields.title')" required>
            <DsInput v-model="form.title" :maxlength="120" class="w-full" data-testid="path-title" />
          </DsField>
          <DsField :label="$t('community.fields.description')">
            <DsTextarea v-model="form.description" :rows="5" :maxlength="5000" class="w-full" data-testid="path-description" />
          </DsField>
          <DsField :label="$t('community.fields.level')"><DsSelect v-model="form.level" :items="levelItems" class="w-full sm:w-72" /></DsField>
          <DsField :label="$t('community.fields.themes')" :hint="$t('community.fields.themesHint')"><CommunityThemePicker v-model="form.themes" /></DsField>
          <template v-if="isAdminUser">
            <DsSeparator />
            <div class="grid gap-4 sm:grid-cols-2">
              <DsField v-if="path" :label="$t('community.path.shelf')"><DsSelect v-model="form.kind" :items="kindItems" class="w-full" /></DsField>
              <DsField v-if="form.kind === 'course'" :label="$t('community.publish.access')"><DsSelect v-model="form.access" :items="accessItems" class="w-full" /></DsField>
              <DsField :label="$t('admin.themes.order')"><DsInput v-model.number="form.order" type="number" class="w-full" /></DsField>
              <DsField :label="$t('admin.catalog.author')" :hint="$t('admin.catalog.authorHint')" :error="authorProblem">
                <DsInput v-model="form.author" :maxlength="60" placeholder="@" class="w-full" data-testid="path-author" @update:model-value="authorProblem = ''" />
              </DsField>
            </div>
          </template>
          <div class="flex justify-end">
            <DsButton type="submit" :loading="busy" :disabled="!form.title.trim() || (form.kind === 'tutorial' && !user?.verified && !isAdminUser)">
              {{ path ? $t('community.publish.saveNext') : $t('community.publish.create') }}
            </DsButton>
          </div>
        </form>

        <form v-else-if="step === 'courses'" class="flex flex-col gap-5" @submit.prevent="saveCourses">
          <div class="flex flex-col gap-1">
            <h2 class="text-xl font-semibold">{{ $t('admin.catalog.pathCourses') }}</h2>
            <p class="flex items-start gap-1.5 text-sm text-muted">
              <span>{{ $t('community.path.coursesHint') }}</span>
              <DsInfoHint class="mt-0.5">{{ $t('admin.catalog.exclusiveHint') }}</DsInfoHint>
            </p>
          </div>
          <DsEmpty v-if="!chosen.length" icon="i-ri-route-line" :text="$t('community.path.noCourses')" :cards="proposed" @choose="id => add(offered.find(course => course.id === id)!)" />
          <ol v-else class="flex flex-col gap-2">
            <li v-for="(course, i) in chosen" :key="course.id" class="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-elevated px-4 py-3" data-testid="path-course">
              <span class="w-5 text-muted font-semibold">{{ i + 1 }}</span>
              <span class="grow basis-40 min-w-0">
                <span class="block font-bold leading-tight">{{ course.title }}</span>
                <span class="block text-sm text-muted">@{{ course.author }}<template v-if="course.duration"> · {{ formatDuration(course.duration) }}</template><template v-if="!isOnline(course)"> · {{ $t(`community.status.${course.status}`) }}</template></span>
              </span>
              <DsSwitch
                v-if="course.mine || isAdminUser || exclusive.includes(course.id)" :model-value="exclusive.includes(course.id)" :label="$t('admin.catalog.exclusive')"
                data-testid="path-exclusive" @update:model-value="(on: boolean) => setExclusive(course.id, on)" />
              <span class="flex">
                <DsButton size="sm" variant="ghost" color="neutral" icon="i-ri-arrow-up-line" :disabled="i === 0" :aria-label="$t('admin.catalog.up')" @click="move(i, -1)" />
                <DsButton size="sm" variant="ghost" color="neutral" icon="i-ri-arrow-down-line" :disabled="i === chosen.length - 1" :aria-label="$t('admin.catalog.down')" @click="move(i, 1)" />
                <DsButton size="sm" variant="ghost" color="error" icon="i-ri-close-line" :aria-label="$t('admin.catalog.removeFromPath')" @click="drop(course.id)" />
              </span>
            </li>
          </ol>

          <DsField :label="$t('admin.catalog.addCourse')">
            <DsInput v-model="search" icon="i-ri-search-line" class="w-full" :placeholder="$t('community.path.search')" data-testid="path-search" @keydown.enter.prevent />
            <ul class="mt-2 flex flex-col max-h-72 overflow-y-auto divide-y divide-default rounded-2xl border border-default">
              <li v-if="!offered.length" class="px-4 py-3 text-sm text-muted">{{ $t('community.path.noneFound') }}</li>
              <li v-for="course in offered" :key="course.id">
                <button type="button" class="w-full flex items-center gap-3 px-4 py-2.5 text-left cursor-pointer hover:bg-elevated outline-none focus-visible:bg-elevated" data-testid="path-add" @click="add(course)">
                  <Icon :name="workshopIcon(course.workshop)" class="size-4 shrink-0 text-muted" />
                  <span class="grow min-w-0 truncate"><span class="font-semibold">{{ course.title }}</span> <span class="text-sm text-muted">@{{ course.author }}</span></span>
                  <DsTag v-if="!isOnline(course)" variant="outline" color="neutral">{{ $t(`community.status.${course.status}`) }}</DsTag>
                  <Icon name="i-ri-add-line" class="size-5 shrink-0 text-primary" />
                </button>
              </li>
            </ul>
          </DsField>

          <DsField v-if="chosen.length > 1" :label="$t('admin.catalog.finalProject')" :hint="$t('admin.catalog.finalProjectHint')">
            <DsSelect v-model="final" :items="finalItems" class="w-full" />
          </DsField>
          <div class="flex items-center gap-1.5">
            <DsSwitch v-model="inOrder" :label="$t('catalog.paths.inOrder')" data-testid="path-in-order" />
            <DsInfoHint>{{ $t('admin.catalog.inOrderHint') }}</DsInfoHint>
          </div>
          <div class="flex justify-end"><DsButton type="submit" :loading="busy">{{ $t('community.publish.saveNext') }}</DsButton></div>
        </form>

        <section v-else-if="path" class="flex flex-col gap-4">
          <h2 class="text-xl font-semibold">{{ $t('community.publish.step.publish') }}</h2>
          <DsAlert v-if="path.moderation_note && path.status === 'draft'" color="warning" :title="$t('community.publish.returned')">
            <template #description><CommunityModerationNote :note="path.moderation_note" /></template>
          </DsAlert>

          <template v-if="path.status === 'public' || path.status === 'unlisted'">
            <DsAlert color="success" icon="i-ri-checkbox-circle-line" :title="$t('community.publish.alreadyPublished')" />
            <div class="flex gap-2">
              <DsButton :to="localePath(`/catalog/path/${path.slug}`)">{{ $t('community.dashboard.view') }}</DsButton>
              <DsButton variant="outline" color="neutral" :to="localePath('/me/creations')">{{ $t('community.publish.toDashboard') }}</DsButton>
            </div>
          </template>
          <DsAlert v-else-if="path.status === 'review'" color="warning" icon="i-ri-time-line" :title="$t('community.verdict.review.title')" :description="$t('community.verdict.review.text')" />
          <template v-else>
            <p v-if="!ready" class="text-sm text-error">{{ $t('community.path.tooFew') }}</p>
            <template v-if="path.kind === 'course'">
              <p>{{ $t('community.path.officialText') }}</p>
              <div><DsButton :loading="busy" :disabled="!ready" @click="publishOfficial">{{ $t('community.publish.officialPublish') }}</DsButton></div>
            </template>
            <template v-else>
              <DsField :label="$t('community.visibility.label')"><DsRadioGroup v-model="visibility" :items="visibilityItems" /></DsField>
              <div class="flex justify-end"><DsButton :loading="busy" :disabled="!ready || !user?.verified" data-testid="path-submit" @click="submit">{{ $t('community.publish.submit') }}</DsButton></div>
            </template>
          </template>
          <CommunityPublishVerdict v-if="verdict" :result="verdict" />
        </section>
      </DsCard>

      <aside class="flex flex-col gap-3 lg:sticky lg:top-20">
        <h2 class="text-sm font-semibold text-muted">{{ $t('community.publish.preview') }}</h2>
        <div inert><CatalogPathCard :path="preview" /></div>
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { Access, CourseKind, Level, PathCard, PathEdit, PathMember, PreSortResponse, SessionUser, Theme } from '#shared/types/school';
import { LEVELS, MAX_PATH_COURSES, MIN_PATH_COURSES } from '#shared/types/school';
import { getApiErrorMessage, refusedReasons } from '~/utils/api-error';
import type { DsEmptyCard } from '~/utils/ds';

type StepId = 'type' | 'info' | 'courses' | 'publish';
const STEP_IDS: StepId[] = ['type', 'info', 'courses', 'publish'];

/** For a new one: a path of the official catalog, made by an administrator. */
const { official } = defineProps<{ official: boolean }>();
const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const localePath = useLocalePath();
const user = useAuthUser() as Ref<SessionUser | null>;
const isAdminUser = computed(() => user.value?.role === 'admin');
const api = usePaths();
const toast = useToast();

const path = ref<PathEdit | null>(null);
const loading = ref(false);
const busy = ref(false);
const problem = ref('');
const authorProblem = ref('');
const verdict = ref<PreSortResponse | null>(null);
const visibility = ref<'public' | 'unlisted'>('public');
const form = reactive({
  // An idea taken from an empty list comes with its title.
  title: String(route.query.title ?? '').slice(0, 120), description: '', level: 'none', themes: [] as string[],
  // For the administrators only.
  kind: (official ? 'course' : 'tutorial') as CourseKind, access: 'free' as Access, order: undefined as number | undefined, author: '',
});

// --- Its courses: one list, the final project being one of them
const chosen = ref<PathMember[]>([]);
const exclusive = ref<string[]>([]);
const final = ref('none');
const inOrder = ref(false);
const search = ref('');
const found = ref<PathMember[]>([]);
const isOnline = (course: PathMember) => course.status === 'public' || course.status === 'unlisted';
const offered = computed(() => found.value.filter(course => !chosen.value.some(one => one.id === course.id)));
/** The first ones, to press on an empty path; a tutorial to make when there are not three. */
const proposed = computed<DsEmptyCard[]>(() => [
  ...offered.value.map((course) => {
    const { bg, ink } = themeStyle(course.title);
    return { id: course.id, title: course.title, text: `@${course.author}`, icon: workshopIcon(course.workshop), bg, ink };
  }),
  ...(['tutorial', 'live', 'circuit'] as const).map(type => ({
    id: type, title: t(`community.create.types.${type}.title`), text: t(`community.create.types.${type}.text`), icon: 'i-ri-add-line', bg: 'var(--color-primary)', ink: 'white',
    to: localePath(type === 'circuit' ? '/arduino' : `/publish?type=${type}`),
  })),
].slice(0, 3));
const ready = computed(() => chosen.value.filter(isOnline).length >= MIN_PATH_COURSES);
const finalItems = computed(() => [{ value: 'none', label: '-' }, ...chosen.value.map(course => ({ value: course.id, label: course.title }))]);

function add(course: PathMember) {
  if (chosen.value.length < MAX_PATH_COURSES) chosen.value.push(course);
}
function drop(id: string) {
  chosen.value = chosen.value.filter(course => course.id !== id);
  setExclusive(id, false);
  if (final.value === id) final.value = 'none';
}
function move(i: number, delta: number) {
  const [course] = chosen.value.splice(i, 1);
  chosen.value.splice(i + delta, 0, course!);
}
function setExclusive(id: string, on: boolean) {
  exclusive.value = [...exclusive.value.filter(other => other !== id), ...(on ? [id] : [])];
}

let asked = 0;
async function lookFor() {
  const turn = ++asked;
  const list = await api.addable(search.value.trim(), path.value?.id).catch(() => null);
  if (list && turn === asked) found.value = list;
}
let timer: ReturnType<typeof setTimeout> | undefined;
watch(search, () => { clearTimeout(timer); timer = setTimeout(lookFor, 250); });
onBeforeUnmount(() => clearTimeout(timer));

// --- What the learners will see
const { data: themes } = await useFetch<Theme[]>('/api/themes', { default: () => [] });
const preview = computed<PathCard>(() => ({
  id: path.value?.id ?? '', slug: path.value?.slug ?? '', status: path.value?.status ?? 'draft', kind: form.kind,
  title: form.title.trim() || t('community.path.untitled'), description: form.description, access: form.access,
  level: form.level === 'none' ? null : form.level as Level, themes: form.themes.flatMap(id => themes.value.find(theme => theme.id === id) ?? []),
  featured: false, courseCount: chosen.value.length, inOrder: inOrder.value, published_at: null, created: '',
  author: path.value?.author ?? user.value,
}));

const levelItems = computed(() => [{ value: 'none', label: '-' }, ...LEVELS.map(l => ({ value: l, label: t(`community.levels.${l}`) }))]);
const accessItems = computed(() => [{ value: 'free', label: t('community.publish.free') }, { value: 'premium', label: t('community.publish.premium') }]);
const kindItems = computed(() => [{ value: 'course', label: t('catalog.shelves.official') }, { value: 'tutorial', label: t('catalog.shelves.community') }]);
const visibilityItems = computed(() => [
  { value: 'public', label: t('community.visibility.public'), description: t('community.visibility.publicText') },
  { value: 'unlisted', label: t('community.visibility.unlisted'), description: t('community.visibility.unlistedText') },
]);

// --- The steps
const steps = computed(() => {
  const done: Record<StepId, boolean> = {
    type: true, info: !!path.value, courses: (path.value?.members.length ?? 0) >= MIN_PATH_COURSES,
    publish: path.value?.status === 'public' || path.value?.status === 'unlisted',
  };
  return STEP_IDS.map(id => ({ id, done: done[id], disabled: id === 'type' ? !!path.value : id !== 'info' && !path.value }));
});
const step = computed<StepId>(() => {
  const wanted = String(route.query.step ?? '') as StepId;
  if (wanted !== 'type' && STEP_IDS.includes(wanted) && (path.value || wanted === 'info')) return wanted;
  if (!path.value) return 'info';
  return path.value.members.length ? 'publish' : 'courses';
});
const goTo = (id: StepId) => router.replace({ query: id === 'type' ? {} : { ...route.query, id: path.value?.id, step: id } });
watch(step, (now) => { if (now === 'courses') void lookFor(); }, { immediate: true });

function fill(p: PathEdit) {
  path.value = p;
  Object.assign(form, {
    title: p.title, description: p.description, level: p.level ?? 'none', themes: p.themes.map(theme => theme.id),
    kind: p.kind, access: p.access, order: p.order, author: p.author?.username ?? '',
  });
  const byId = new Map(p.members.map(course => [course.id, course]));
  const ids = [...new Set([...p.courseIds, ...(p.finalProjectId ? [p.finalProjectId] : [])])];
  chosen.value = ids.flatMap(id => byId.get(id) ?? []);
  exclusive.value = [...p.exclusiveIds];
  final.value = p.finalProjectId ?? 'none';
  inOrder.value = p.inOrder;
}

async function run(action: () => Promise<void>) {
  busy.value = true;
  problem.value = '';
  authorProblem.value = '';
  try {
    await action();
  } catch (error) {
    const detail = (error as { data?: { data?: { code?: string; titles?: string[] } } }).data?.data;
    const reasons = refusedReasons(error);
    if (detail?.code === 'unknown_author') authorProblem.value = t('admin.catalog.authorUnknown');
    else if (detail?.code === 'course_exclusive') problem.value = t('community.path.keptElsewhere', { titles: detail.titles?.join(', ') });
    else if (detail?.code === 'course_in_paths') problem.value = t('community.path.inSeveral');
    else if (detail?.code === 'too-few-courses') problem.value = t('community.path.tooFew');
    else if (reasons) problem.value = [t('community.changeRefused'), ...reasons.map(reason => t(`community.reasons.${reason}`))].join(' ');
    else problem.value = getApiErrorMessage(error, t('community.error'));
  } finally {
    busy.value = false;
  }
}

onMounted(async () => {
  const id = String(route.query.id ?? '');
  if (!id) return;
  loading.value = true;
  await run(async () => fill(await api.edit(id)));
  loading.value = false;
});

function told(before: PathEdit | null, now: PathEdit) {
  if (now.status === 'review' && before?.status !== 'review') {
    toast.add({ title: t('community.changeHeld.title'), description: t('community.changeHeld.text'), color: 'warning' });
  }
}

const saveInfo = () => run(async () => {
  const author = form.author.trim().replace(/^@/, '');
  const body = {
    title: form.title, description: form.description, level: form.level === 'none' ? '' : form.level, themes: form.themes,
    ...(isAdminUser.value ? {
      kind: form.kind, access: form.kind === 'course' ? form.access : 'free',
      ...(typeof form.order === 'number' ? { order: form.order } : {}),
      // Said only when it changes: the account may have been closed since.
      ...(author && author !== path.value?.author?.username ? { author } : {}),
    } : {}),
  };
  if (path.value) {
    const before = path.value;
    fill(await api.update(before.id, body));
    told(before, path.value);
    await goTo('courses');
  } else {
    const created = await api.create({ ...body, kind: form.kind });
    fill(await api.edit(created.id));
    await router.replace({ query: { type: route.query.type, id: created.id, step: 'courses' } });
  }
});

const saveCourses = () => run(async () => {
  fill(await api.update(path.value!.id, {
    courses: chosen.value.map(course => course.id).filter(id => id !== final.value),
    final_project: final.value === 'none' ? '' : final.value,
    exclusive: exclusive.value, in_order: inOrder.value,
  }));
  await goTo('publish');
});

const submit = () => run(async () => {
  verdict.value = await api.submit(path.value!.id, visibility.value);
  fill(await api.edit(path.value!.id));
});
const publishOfficial = () => run(async () => { fill(await api.setStatus(path.value!.id, 'public')); });
</script>
