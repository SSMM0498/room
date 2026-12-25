<template>
  <div class="w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
    <DsHeading :title="$t('community.publish.title')" :subtitle="$t('community.publish.subtitle')" />

    <DsAlert v-if="!user?.verified" color="warning" icon="i-ri-mail-line" :title="$t('community.verifyRequired')">
      <template #description>
        {{ $t('community.publish.verifyText') }}
        <NuxtLink :to="localePath('/settings')" class="underline">{{ $t('community.verifyLink') }}</NuxtLink>
      </template>
    </DsAlert>

    <!-- The five steps: a tick when done, dark when open. They scroll sideways on a phone. -->
    <nav class="flex lg:grid lg:grid-cols-5 gap-2 overflow-x-auto no-scrollbar" :aria-label="$t('community.publish.steps')">
      <button
        v-for="(s, i) in steps" :key="s.id" type="button" :disabled="i > 0 && !course" :aria-current="s.id === step ? 'step' : undefined"
        class="flex items-center gap-2.5 shrink-0 rounded-2xl p-3 pr-4 text-left text-sm font-semibold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-primary/35"
        :class="s.id === step ? 'bg-inverted text-inverted' : 'bg-elevated enabled:hover:bg-accented'"
        @click="goTo(s.id)"
      >
        <span class="grid place-items-center size-7 shrink-0 rounded-full text-xs" :class="s.done ? 'bg-success text-white' : 'bg-default text-default'">
          <Icon v-if="s.done" name="i-ri-check-line" class="size-4" /><template v-else>{{ i + 1 }}</template>
        </span>
        {{ $t(`community.publish.step.${s.id}`) }}
      </button>
    </nav>

    <DsAlert v-if="problem" color="error" :title="problem" />
    <p v-if="loading" class="text-muted">{{ $t('community.loading') }}</p>

    <div v-else class="grid gap-6 lg:grid-cols-[1fr_340px] items-start">
      <DsCard>
      <!-- 1. Information -->
      <form v-if="step === 'info'" class="flex flex-col gap-5" @submit.prevent="saveInfo">
        <DsField v-if="isAdminUser && !course" :label="$t('community.publish.kind')">
          <DsRadioGroup v-model="form.kind" :items="kindItems" />
        </DsField>
        <DsField :label="$t('community.fields.title')" required>
          <DsInput v-model="form.title" :maxlength="120" class="w-full" />
        </DsField>
        <DsField :label="$t('community.fields.description')">
          <DsTextarea v-model="form.description" :rows="5" :maxlength="5000" class="w-full" />
        </DsField>
        <div class="grid gap-4 sm:grid-cols-2">
          <DsField :label="$t('community.fields.level')">
            <DsSelect v-model="form.level" :items="levelItems" class="w-full" />
          </DsField>
          <DsField :label="$t('community.fields.language')">
            <DsSelect v-model="form.language" :items="languageItems" class="w-full" />
          </DsField>
        </div>
        <DsField :label="$t('community.fields.themes')" :hint="$t('community.fields.themesHint')">
          <CommunityThemePicker v-model="form.themes" />
        </DsField>
        <DsField :label="$t('community.fields.prerequisites')">
          <DsTextarea v-model="form.prerequisites" :rows="2" :maxlength="2000" class="w-full" />
        </DsField>
        <DsField v-if="isAdminUser && form.kind === 'course'" :label="$t('community.publish.access')">
          <DsRadioGroup v-model="form.access" :items="accessItems" />
        </DsField>
        <DsField :label="$t('community.fields.color')">
          <CatalogColorPicker v-model="form.color" :fallback="themeColor" />
        </DsField>
        <div class="flex justify-end">
          <DsButton type="submit" :loading="busy" :disabled="!form.title.trim() || (form.kind === 'tutorial' && !user?.verified)">
            {{ course ? $t('community.publish.saveNext') : $t('community.publish.create') }}
          </DsButton>
        </div>
      </form>

      <!-- 2 to 4. Starting montage, recording, checkpoints: all happen in the workshop -->
      <section v-else-if="step === 'montage' || step === 'recording' || step === 'checkpoints'" class="flex flex-col gap-4">
        <h2 class="text-xl font-semibold">{{ $t(`community.publish.step.${step}`) }}</h2>
        <p class="text-muted leading-relaxed">{{ $t(`community.publish.${step}Text`) }}</p>
        <div>
          <dl class="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
            <div class="rounded-2xl bg-elevated px-4 py-3">
              <dt class="text-muted">{{ $t('community.publish.recordingState') }}</dt>
              <dd class="mt-0.5 text-base font-bold">{{ course?.hasRecording ? $t('community.publish.uploaded') : $t('community.publish.notYet') }}</dd>
            </div>
            <div class="rounded-2xl bg-elevated px-4 py-3">
              <dt class="text-muted">{{ $t('community.publish.audioState') }}</dt>
              <dd class="mt-0.5 text-base font-bold">{{ course?.hasAudio ? $t('community.publish.uploaded') : $t('community.publish.notYet') }}</dd>
            </div>
            <div class="rounded-2xl bg-elevated px-4 py-3">
              <dt class="text-muted">{{ $t('community.publish.duration') }}</dt>
              <dd class="mt-0.5 text-base font-bold">{{ course?.duration ? formatDuration(course.duration) : '-' }}</dd>
            </div>
            <div class="rounded-2xl bg-elevated px-4 py-3">
              <dt class="text-muted">{{ $t('community.publish.chapters') }}</dt>
              <dd class="mt-0.5 text-base font-bold">{{ course?.chapters.length ?? 0 }}</dd>
            </div>
            <div class="rounded-2xl bg-elevated px-4 py-3">
              <dt class="text-muted">{{ $t('community.publish.checkpoints') }}</dt>
              <dd class="mt-0.5 text-base font-bold">{{ course?.checkpoints.length ?? 0 }}</dd>
            </div>
            <div v-if="course?.parts.length" class="col-span-full rounded-2xl bg-elevated px-4 py-3">
              <dt class="text-muted">{{ $t('community.publish.parts') }}</dt>
              <dd class="mt-0.5 text-base font-bold">{{ course.parts.map(p => `${p.count} × ${course!.workshop === 'design' ? $t(`community.shapes.${p.type}`) : p.label}`).join(', ') }}</dd>
            </div>
          </dl>
          <ol v-if="course?.chapters.length" class="mt-4 text-sm list-decimal pl-5 space-y-1">
            <li v-for="chapter in course.chapters" :key="`${chapter.at}-${chapter.title}`">{{ chapter.title }} <span class="text-muted">({{ formatDuration(chapter.at) }})</span></li>
          </ol>
        </div>
        <div class="flex flex-wrap gap-2 justify-between">
          <!-- Until there is a recording, the course may be made in either workshop. -->
          <div class="flex flex-wrap gap-2">
            <DsButton v-if="!course?.hasRecording || course.workshop === 'arduino'" :to="localePath(`/arduino?record=${course?.id}`)" icon="i-ri-cpu-line">
              {{ $t(course?.hasRecording ? 'community.publish.openWorkshop' : 'community.publish.openArduino') }}
            </DsButton>
            <DsButton
              v-if="!course?.hasRecording || course.workshop === 'design'" :to="localePath(`/design?record=${course?.id}`)" icon="i-ri-box-3-line"
              :variant="course?.hasRecording ? 'solid' : 'soft'" data-testid="publish-open-design"
            >
              {{ $t(course?.hasRecording ? 'community.publish.openWorkshop' : 'community.publish.openDesign') }}
            </DsButton>
          </div>
          <div class="flex gap-2">
            <DsButton variant="outline" color="neutral" icon="i-ri-refresh-line" :loading="busy" @click="reload">{{ $t('community.publish.refresh') }}</DsButton>
            <DsButton variant="outline" color="neutral" @click="goTo(nextStep)">{{ $t('community.publish.next') }}</DsButton>
          </div>
        </div>
      </section>

      <!-- 5. Publication -->
      <section v-else class="flex flex-col gap-4">
        <h2 class="text-xl font-semibold">{{ $t('community.publish.step.publish') }}</h2>
        <DsAlert v-if="course?.moderation_note && course.status === 'draft'" color="warning" :title="$t('community.publish.returned')">
          <template #description><CommunityModerationNote :note="course.moderation_note" /></template>
        </DsAlert>

        <template v-if="course?.status === 'public' || course?.status === 'unlisted'">
          <DsAlert color="success" icon="i-ri-checkbox-circle-line" :title="$t('community.publish.alreadyPublished')" />
          <div class="flex gap-2">
            <DsButton :to="localePath(`/catalog/course/${course.slug}`)">{{ $t('community.dashboard.view') }}</DsButton>
            <DsButton variant="outline" color="neutral" :to="localePath('/me/contents')">{{ $t('community.publish.toDashboard') }}</DsButton>
          </div>
        </template>

        <DsAlert
v-else-if="course?.status === 'review'" color="warning" icon="i-ri-time-line" :title="$t('community.verdict.review.title')"
          :description="$t('community.verdict.review.text')" />

        <!-- Official catalog course: an administrator sets the status directly. -->
        <template v-else-if="course?.kind === 'course'">
          <p>{{ $t('community.publish.officialText') }}</p>
          <div class="flex gap-2">
            <DsButton :loading="busy" :disabled="!course.hasRecording" @click="adminPublish">{{ $t('community.publish.officialPublish') }}</DsButton>
          </div>
          <p v-if="!course.hasRecording" class="text-sm text-muted">{{ $t('community.publish.needsRecording') }}</p>
        </template>

        <template v-else>
          <p v-if="!course?.hasRecording" class="text-sm text-error">{{ $t('community.publish.needsRecording') }}</p>
          <DsField :label="$t('community.visibility.label')">
            <DsRadioGroup v-model="visibility" :items="visibilityItems" />
          </DsField>
          <div class="flex justify-end">
            <DsButton :loading="busy" :disabled="!course?.hasRecording || !user?.verified" @click="submit">{{ $t('community.publish.submit') }}</DsButton>
          </div>
        </template>

        <CommunityPublishVerdict v-if="verdict" :result="verdict" />
      </section>
      </DsCard>

      <!-- What the learners will see in the catalog, as it is being filled in. -->
      <aside class="flex flex-col gap-3 lg:sticky lg:top-20">
        <h2 class="text-sm font-semibold text-muted">{{ $t('community.publish.preview') }}</h2>
        <div inert><CatalogCourseCardDS :course="preview" /></div>
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { CourseCard, CourseColor, CourseEdit, Language, Level, PreSortResponse, SessionUser, Theme } from '#shared/types/school';
import { COURSE_COLORS, LANGUAGES, LEVELS } from '#shared/types/school';
import { getApiErrorMessage, refusedReasons } from '~/utils/api-error';

type StepId = 'info' | 'montage' | 'recording' | 'checkpoints' | 'publish';
const STEP_IDS: StepId[] = ['info', 'montage', 'recording', 'checkpoints', 'publish'];

definePageMeta({ middleware: 'auth' });
const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const localePath = useLocalePath();
const user = useAuthUser() as Ref<SessionUser | null>;
const api = useAuthorContents();
const toast = useToast();
useHead({ title: t('community.publish.title') });

const isAdminUser = computed(() => user.value?.role === 'admin');
const course = ref<CourseEdit | null>(null);
const loading = ref(false);
const busy = ref(false);
const problem = ref('');
const verdict = ref<PreSortResponse | null>(null);
const visibility = ref<'public' | 'unlisted'>('public');
const form = reactive({
  kind: (route.query.kind === 'course' && isAdminUser.value ? 'course' : 'tutorial') as 'tutorial' | 'course',
  title: '',
  description: '',
  level: 'none',
  language: 'none',
  themes: [] as string[],
  prerequisites: '',
  access: 'free' as 'free' | 'premium',
  color: null as CourseColor | null,
});

// The card of the catalog, drawn from the form before anything is saved.
const { data: themes } = await useFetch<Theme[]>('/api/themes', { default: () => [] });
const preview = computed<CourseCard>(() => ({
  id: course.value?.id ?? '', slug: course.value?.slug ?? '', status: course.value?.status ?? 'draft',
  title: form.title.trim() || t('community.publish.untitled'), description: form.description,
  kind: form.kind, type: course.value?.type ?? 'single', workshop: course.value?.workshop ?? 'arduino', access: form.access, board: 'uno',
  level: form.level === 'none' ? null : form.level as Level, language: form.language === 'none' ? null : form.language as Language,
  themes: form.themes.flatMap(id => themes.value.find(theme => theme.id === id) ?? []),
  duration: course.value?.duration ?? 0, color: form.color, featured: false,
  author: course.value?.author ?? { id: user.value?.id ?? '', username: user.value?.username ?? '', name: user.value?.name ?? '', face: user.value?.face ?? defaultFace(''), bio: '' },
  published_at: course.value?.published_at ?? null, created: course.value?.created ?? new Date().toISOString(),
  stats: course.value?.stats ?? { learners: 0, completed: 0, useful: 0, notUseful: 0 },
}));

/** The colour the card has as long as the author picks none. */
const themeColor = computed(() => {
  const { bg } = courseStyle({ ...preview.value, color: null });
  return COURSE_COLORS.find(color => COURSE_COLOR_STYLES[color].bg === bg) ?? 'peach';
});

const levelItems = computed(() => [{ value: 'none', label: '-' }, ...LEVELS.map(l => ({ value: l, label: t(`community.levels.${l}`) }))]);
const languageItems = computed(() => [{ value: 'none', label: '-' }, ...LANGUAGES.map(l => ({ value: l, label: t(`community.languages.${l}`) }))]);
const kindItems = computed(() => [
  { value: 'tutorial', label: t('community.publish.kindTutorial') },
  { value: 'course', label: t('community.publish.kindCourse') },
]);
const accessItems = computed(() => [
  { value: 'free', label: t('community.publish.free') },
  { value: 'premium', label: t('community.publish.premium') },
]);
const visibilityItems = computed(() => [
  { value: 'public', label: t('community.visibility.public'), description: t('community.visibility.publicText') },
  { value: 'unlisted', label: t('community.visibility.unlisted'), description: t('community.visibility.unlistedText') },
]);

// What the server says is done tells where a draft resumes.
const steps = computed(() => {
  const c = course.value;
  const done: Record<StepId, boolean> = {
    info: !!c,
    montage: !!c?.hasRecording,
    recording: !!c?.hasRecording,
    checkpoints: !!c?.checkpoints.length,
    publish: c?.status === 'public' || c?.status === 'unlisted',
  };
  return STEP_IDS.map(id => ({ id, done: done[id] }));
});

function resumeStep(c: CourseEdit | null): StepId {
  if (!c) return 'info';
  if (!c.hasRecording) return 'montage';
  return c.checkpoints.length ? 'publish' : 'checkpoints';
}

const step = computed<StepId>(() => {
  const asked = String(route.query.step ?? '');
  if (STEP_IDS.includes(asked as StepId) && (course.value || asked === 'info')) return asked as StepId;
  return resumeStep(course.value);
});
const nextStep = computed(() => STEP_IDS[Math.min(STEP_IDS.indexOf(step.value) + 1, STEP_IDS.length - 1)]!);

const goTo = (id: StepId) => router.replace({ query: { ...route.query, id: course.value?.id ?? route.query.id, step: id } });

function fillForm(c: CourseEdit) {
  Object.assign(form, {
    kind: c.kind, title: c.title, description: c.description, level: c.level ?? 'none', language: c.language ?? 'none',
    themes: [...c.themeIds], prerequisites: c.prerequisites, access: c.access, color: c.color,
  });
}

async function run(action: () => Promise<void>) {
  busy.value = true;
  problem.value = '';
  try {
    await action();
  } catch (error) {
    const reasons = refusedReasons(error);
    problem.value = reasons
      ? [t('community.changeRefused'), ...reasons.map(reason => t(`community.reasons.${reason}`))].join(' ')
      : getApiErrorMessage(error, t('community.error'));
  } finally {
    busy.value = false;
  }
}

async function load(id: string) {
  loading.value = true;
  problem.value = '';
  try {
    course.value = await api.edit(id);
    fillForm(course.value);
  } catch (error) {
    problem.value = getApiErrorMessage(error, t('community.error'));
  } finally {
    loading.value = false;
  }
}

const reload = () => run(async () => { if (course.value) course.value = await api.edit(course.value.id); });

onMounted(async () => {
  const id = String(route.query.id ?? '');
  if (id) await load(id);
});

async function saveInfo() {
  await run(async () => {
    const body = {
      title: form.title, description: form.description,
      level: form.level === 'none' ? '' : form.level, language: form.language === 'none' ? '' : form.language,
      themes: form.themes, prerequisites: form.prerequisites, color: form.color ?? '',
      ...(isAdminUser.value && form.kind === 'course' ? { access: form.access } : {}),
    };
    if (course.value) {
      const before = course.value.status;
      course.value = await api.update(course.value.id, body);
      if (course.value.status === 'review' && before !== 'review') {
        toast.add({ title: t('community.changeHeld.title'), description: t('community.changeHeld.text'), color: 'warning' });
      }
      await goTo('montage');
    } else {
      const created = await api.create({ ...body, kind: form.kind });
      course.value = await api.edit(created.id);
      await router.replace({ query: { id: created.id, step: 'montage' } });
    }
  });
}

async function submit() {
  if (!course.value) return;
  await run(async () => {
    verdict.value = await api.submit(course.value!.id, visibility.value);
    course.value = await api.edit(course.value!.id);
  });
}

async function adminPublish() {
  if (!course.value) return;
  await run(async () => {
    course.value = await api.setStatus(course.value!.id, 'public');
  });
}

const formatDuration = (ms: number) => {
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};
</script>
