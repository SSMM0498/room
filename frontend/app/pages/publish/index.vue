<template>
  <div class="w-full max-w-3xl mx-auto p-6 flex flex-col gap-6">
    <header>
      <h1 class="text-2xl font-semibold">{{ $t('community.publish.title') }}</h1>
      <p class="text-muted">{{ $t('community.publish.subtitle') }}</p>
    </header>

    <UAlert v-if="!user?.verified" color="warning" variant="subtle" icon="i-ri-mail-line" :title="$t('community.verifyRequired')">
      <template #description>
        {{ $t('community.publish.verifyText') }}
        <NuxtLink :to="localePath('/settings')" class="underline">{{ $t('community.verifyLink') }}</NuxtLink>
      </template>
    </UAlert>

    <nav class="flex flex-wrap gap-2" :aria-label="$t('community.publish.steps')">
      <UButton
v-for="(s, i) in steps" :key="s.id" size="sm" :variant="s.id === step ? 'solid' : 'outline'" :color="s.id === step ? 'primary' : 'neutral'"
        :disabled="i > 0 && !course" :icon="s.done ? 'i-ri-check-line' : undefined" @click="goTo(s.id)">
        {{ i + 1 }}. {{ $t(`community.publish.step.${s.id}`) }}
      </UButton>
    </nav>

    <UAlert v-if="problem" color="error" variant="subtle" :title="problem" />
    <p v-if="loading" class="text-muted">{{ $t('community.loading') }}</p>

    <template v-else>
      <!-- 1. Information -->
      <form v-if="step === 'info'" class="flex flex-col gap-4" @submit.prevent="saveInfo">
        <UFormField v-if="isAdminUser && !course" :label="$t('community.publish.kind')">
          <URadioGroup v-model="form.kind" :items="kindItems" />
        </UFormField>
        <UFormField :label="$t('community.fields.title')" required>
          <UInput v-model="form.title" :maxlength="120" class="w-full" />
        </UFormField>
        <UFormField :label="$t('community.fields.description')">
          <UTextarea v-model="form.description" :rows="5" :maxlength="5000" class="w-full" />
        </UFormField>
        <div class="grid gap-4 sm:grid-cols-2">
          <UFormField :label="$t('community.fields.level')">
            <USelect v-model="form.level" :items="levelItems" class="w-full" />
          </UFormField>
          <UFormField :label="$t('community.fields.language')">
            <USelect v-model="form.language" :items="languageItems" class="w-full" />
          </UFormField>
        </div>
        <UFormField :label="$t('community.fields.themes')" :hint="$t('community.fields.themesHint')">
          <CommunityThemePicker v-model="form.themes" />
        </UFormField>
        <UFormField :label="$t('community.fields.prerequisites')">
          <UTextarea v-model="form.prerequisites" :rows="2" :maxlength="2000" class="w-full" />
        </UFormField>
        <UFormField v-if="isAdminUser && form.kind === 'course'" :label="$t('community.publish.access')">
          <URadioGroup v-model="form.access" :items="accessItems" />
        </UFormField>
        <UFormField v-if="course" :label="$t('community.fields.thumbnail')">
          <div class="flex items-center gap-3">
            <img v-if="course.thumbnail" :src="course.thumbnail" alt="" class="h-16 rounded border border-default">
            <input type="file" accept="image/png,image/jpeg,image/webp" class="text-sm" @change="onThumbnail">
          </div>
        </UFormField>
        <div class="flex justify-end">
          <UButton type="submit" :loading="busy" :disabled="!form.title.trim() || (form.kind === 'tutorial' && !user?.verified)">
            {{ course ? $t('community.publish.saveNext') : $t('community.publish.create') }}
          </UButton>
        </div>
      </form>

      <!-- 2 to 4. Starting montage, recording, checkpoints: all happen in the workshop -->
      <section v-else-if="step === 'montage' || step === 'recording' || step === 'checkpoints'" class="flex flex-col gap-4">
        <p>{{ $t(`community.publish.${step}Text`) }}</p>
        <UCard>
          <dl class="grid gap-2 sm:grid-cols-2 text-sm">
            <div>
              <dt class="text-muted">{{ $t('community.publish.recordingState') }}</dt>
              <dd class="font-medium">{{ course?.hasRecording ? $t('community.publish.uploaded') : $t('community.publish.notYet') }}</dd>
            </div>
            <div>
              <dt class="text-muted">{{ $t('community.publish.audioState') }}</dt>
              <dd class="font-medium">{{ course?.hasAudio ? $t('community.publish.uploaded') : $t('community.publish.notYet') }}</dd>
            </div>
            <div>
              <dt class="text-muted">{{ $t('community.publish.duration') }}</dt>
              <dd class="font-medium">{{ course?.duration ? formatDuration(course.duration) : '-' }}</dd>
            </div>
            <div>
              <dt class="text-muted">{{ $t('community.publish.chapters') }}</dt>
              <dd class="font-medium">{{ course?.chapters.length ?? 0 }}</dd>
            </div>
            <div>
              <dt class="text-muted">{{ $t('community.publish.checkpoints') }}</dt>
              <dd class="font-medium">{{ course?.checkpoints.length ?? 0 }}</dd>
            </div>
            <div v-if="course?.parts.length">
              <dt class="text-muted">{{ $t('community.publish.parts') }}</dt>
              <dd class="font-medium">{{ course.parts.map(p => `${p.count} × ${p.label}`).join(', ') }}</dd>
            </div>
          </dl>
          <ol v-if="course?.chapters.length" class="mt-3 text-sm list-decimal pl-5">
            <li v-for="chapter in course.chapters" :key="`${chapter.at}-${chapter.title}`">{{ chapter.title }} <span class="text-muted">({{ formatDuration(chapter.at) }})</span></li>
          </ol>
        </UCard>
        <div class="flex flex-wrap gap-2 justify-between">
          <UButton :to="localePath(`/arduino?record=${course?.id}`)" icon="i-ri-cpu-line">{{ $t('community.publish.openWorkshop') }}</UButton>
          <div class="flex gap-2">
            <UButton variant="outline" color="neutral" icon="i-ri-refresh-line" :loading="busy" @click="reload">{{ $t('community.publish.refresh') }}</UButton>
            <UButton variant="outline" color="neutral" @click="goTo(nextStep)">{{ $t('community.publish.next') }}</UButton>
          </div>
        </div>
      </section>

      <!-- 5. Publication -->
      <section v-else class="flex flex-col gap-4">
        <UAlert v-if="course?.moderation_note && course.status === 'draft'" color="warning" variant="subtle" :title="$t('community.publish.returned')">
          <template #description><CommunityModerationNote :note="course.moderation_note" /></template>
        </UAlert>

        <template v-if="course?.status === 'public' || course?.status === 'unlisted'">
          <UAlert color="success" variant="subtle" icon="i-ri-checkbox-circle-line" :title="$t('community.publish.alreadyPublished')" />
          <div class="flex gap-2">
            <UButton :to="localePath(`/catalog/course/${course.slug}`)">{{ $t('community.dashboard.view') }}</UButton>
            <UButton variant="outline" color="neutral" :to="localePath('/me/contents')">{{ $t('community.publish.toDashboard') }}</UButton>
          </div>
        </template>

        <UAlert
v-else-if="course?.status === 'review'" color="warning" variant="subtle" icon="i-ri-time-line" :title="$t('community.verdict.review.title')"
          :description="$t('community.verdict.review.text')" />

        <!-- Official catalog course: an administrator sets the status directly. -->
        <template v-else-if="course?.kind === 'course'">
          <p>{{ $t('community.publish.officialText') }}</p>
          <div class="flex gap-2">
            <UButton :loading="busy" :disabled="!course.hasRecording" @click="adminPublish">{{ $t('community.publish.officialPublish') }}</UButton>
          </div>
          <p v-if="!course.hasRecording" class="text-sm text-muted">{{ $t('community.publish.needsRecording') }}</p>
        </template>

        <template v-else>
          <p v-if="!course?.hasRecording" class="text-sm text-error">{{ $t('community.publish.needsRecording') }}</p>
          <UFormField :label="$t('community.visibility.label')">
            <URadioGroup v-model="visibility" :items="visibilityItems" />
          </UFormField>
          <div class="flex justify-end">
            <UButton :loading="busy" :disabled="!course?.hasRecording || !user?.verified" @click="submit">{{ $t('community.publish.submit') }}</UButton>
          </div>
        </template>

        <CommunityPublishVerdict v-if="verdict" :result="verdict" />
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
import type { CourseEdit, PreSortResponse } from '#shared/types/school';
import { LANGUAGES, LEVELS } from '#shared/types/school';
import { getApiErrorMessage } from '~/utils/api-error';

type StepId = 'info' | 'montage' | 'recording' | 'checkpoints' | 'publish';
const STEP_IDS: StepId[] = ['info', 'montage', 'recording', 'checkpoints', 'publish'];

definePageMeta({ middleware: 'auth' });
const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const localePath = useLocalePath();
const user = useAuthUser() as Ref<{ verified?: boolean; role?: string } | null>;
const api = useAuthorContents();
useHead({ title: t('community.publish.title') });

const isAdminUser = computed(() => user.value?.role === 'admin');
const course = ref<CourseEdit | null>(null);
const loading = ref(false);
const busy = ref(false);
const problem = ref('');
const verdict = ref<PreSortResponse | null>(null);
const visibility = ref<'public' | 'unlisted'>('public');
const form = reactive({
  kind: 'tutorial' as 'tutorial' | 'course',
  title: '',
  description: '',
  level: 'none',
  language: 'none',
  themes: [] as string[],
  prerequisites: '',
  access: 'free' as 'free' | 'premium',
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
    themes: [...c.themeIds], prerequisites: c.prerequisites, access: c.access,
  });
}

async function run(action: () => Promise<void>) {
  busy.value = true;
  problem.value = '';
  try {
    await action();
  } catch (error) {
    problem.value = getApiErrorMessage(error, t('community.error'));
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
      themes: form.themes, prerequisites: form.prerequisites,
      ...(isAdminUser.value && form.kind === 'course' ? { access: form.access } : {}),
    };
    if (course.value) {
      course.value = await api.update(course.value.id, body);
      await goTo('montage');
    } else {
      const created = await api.create({ ...body, kind: form.kind });
      course.value = await api.edit(created.id);
      await router.replace({ query: { id: created.id, step: 'montage' } });
    }
  });
}

async function onThumbnail(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file || !course.value) return;
  await run(async () => {
    const data = new FormData();
    data.append('thumbnail', file);
    course.value = await $fetch<CourseEdit>(`/api/courses/${course.value!.id}`, { method: 'PATCH', body: data });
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
