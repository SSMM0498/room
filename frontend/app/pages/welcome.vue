<template>
  <!-- The guide of a new account: its face, a door, the questions of that door, then the right page.
       Each step is an address, so the arrows of the browser go through them. -->
  <div class="w-full max-w-5xl mx-auto px-5 sm:px-8 pt-24 pb-12 flex flex-col gap-8" data-testid="welcome">
    <DsButton :to="exit" variant="ghost" color="neutral" class="absolute top-5 right-4 sm:right-8 z-10" data-testid="welcome-skip">{{ $t('welcome.skip') }}</DsButton>

    <div class="flex items-center gap-3 h-10">
      <DsButton v-if="previous" :to="previous" variant="ghost" color="neutral" icon="i-ri-arrow-left-line" :aria-label="$t('welcome.back')" data-testid="welcome-back" />
      <div role="img" :aria-label="$t('welcome.progress', { step: position, total: way.length })" class="flex gap-1.5" data-testid="welcome-steps">
        <span v-for="n in way.length" :key="n" class="h-[7px] w-8 rounded-pill transition-colors" :class="n <= position ? 'bg-primary' : 'bg-accented'" />
      </div>
    </div>

    <form v-if="step === 'hello'" class="grid gap-8 md:grid-cols-2 md:gap-12 items-center" @submit.prevent="keepFace">
      <WelcomeArt scene="hello" :face="face" cover class="w-full rounded-card max-md:aspect-[16/11] md:order-last" />
      <div class="flex flex-col gap-7">
        <header class="flex flex-col gap-2">
          <h1 ref="heading" tabindex="-1" :class="TITLE">{{ title }}</h1>
          <p class="text-lg text-muted">{{ text }}</p>
        </header>
        <WidgetFaceEditor v-slot="{ shuffle }" v-model="face" bare>
          <div class="flex flex-wrap gap-3 mt-3">
            <DsButton type="submit" size="lg" :loading="saving" data-testid="welcome-next">{{ $t('welcome.hello.next') }}</DsButton>
            <DsButton size="lg" variant="outline" color="neutral" icon="i-ri-shuffle-line" @click="shuffle">{{ $t('settings.face.random') }}</DsButton>
          </div>
        </WidgetFaceEditor>
      </div>
    </form>

    <WelcomeAdvice v-else-if="step === 'advice'" :key="`${subject}-${level}`" :subject="subject!" :level="level!" :face="face" />

    <template v-else>
      <header class="flex flex-col gap-2">
        <h1 ref="heading" tabindex="-1" :class="TITLE">{{ title }}</h1>
        <p class="text-lg text-muted">{{ text }}</p>
      </header>

      <div v-if="step === 'doors' && from" class="flex flex-wrap items-center justify-between gap-3 rounded-card bg-elevated p-4 pl-6" data-testid="welcome-resume">
        <p class="font-semibold">{{ $t('welcome.resume.text') }}</p>
        <DsButton :to="from">{{ $t('welcome.resume.button') }}</DsButton>
      </div>
      <DsAlert v-if="step === 'build'" class="lg:hidden" color="info" icon="i-ri-computer-line" :title="$t('welcome.build.small')" />
      <DsAlert v-if="step === 'teach' && !user?.verified" color="warning" icon="i-ri-mail-line" :title="$t('welcome.teach.verify', { email: user?.email })" />

      <div class="grid gap-3.5 sm:gap-5 sm:grid-cols-2" :class="made ? 'max-w-3xl' : 'lg:grid-cols-3'">
        <template v-if="made">
          <CreateCard
            v-for="type in made" :key="type" row :to="localePath(CREATE_ELSEWHERE[type] ?? `/publish?type=${type}`)" :data-testid="`welcome-${type}`"
            :title="$t(`community.create.types.${type}.title`)" :text="$t(`community.create.types.${type}.text`)"
          ><CreateArt :type="type" :face="face" /></CreateCard>
        </template>
        <CreateCard
          v-for="answer in answers" v-else :key="answer.id" row :to="at(answer.to)" :data-testid="`welcome-${answer.id}`"
          :title="$t(`welcome.${step}.${answer.id}.title`)" :text="$t(`welcome.${step}.${answer.id}.text`)"
        ><WelcomeArt :scene="answer.id" :face="face" /></CreateCard>
      </div>
    </template>

    <p v-if="!user?.verified && step !== 'teach'" class="flex items-start gap-2 text-sm text-muted">
      <Icon name="i-ri-mail-line" class="size-4 shrink-0 mt-0.5" />{{ $t('welcome.verify', { email: user?.email }) }}
    </p>
  </div>
</template>

<script setup lang="ts">
import type { Face } from '#shared/types/school';
import type { CreateType } from '~/utils/create';
import { CREATE_ELSEWHERE } from '~/utils/create';
import type { WelcomeDoor, WelcomeLevel, WelcomeSubject } from '~/utils/welcome';

definePageMeta({
  layout: 'auth',
  // Not the middleware "auth": back from Google or GitHub, the page does not know the account yet.
  middleware: async (to) => {
    const { $localePath } = useNuxtApp();
    const user = useAuthUser();
    if (!user.value) await useAuth().checkAuth();
    if (!user.value) return navigateTo({ path: $localePath('/login'), query: { redirect: to.fullPath } }, { replace: true });
  },
});

const { t } = useI18n();
const route = useRoute();
const localePath = useLocalePath();
const user = useAuthUser();
const { updateProfile } = useAuth();
const { message } = useAccountErrors();
useHead({ title: () => t('welcome.page_title') });

const TITLE = 'text-3xl md:text-4xl font-extrabold tracking-tight leading-tight text-balance outline-none';

// ── The step, read from the address ─────────────────────────────────────────
interface Answers { step?: 'doors'; door?: WelcomeDoor; subject?: WelcomeSubject; level?: WelcomeLevel }
const known = <T extends string>(values: readonly T[], key: string) => values.find(value => value === route.query[key]);
const door = computed(() => known(WELCOME_DOORS, 'door'));
const subject = computed(() => known(WELCOME_SUBJECTS, 'subject'));
const level = computed(() => known(WELCOME_LEVELS, 'level'));
const step = computed(() => {
  if (!door.value) return route.query.step === 'doors' ? 'doors' : 'hello';
  if (door.value !== 'learn') return door.value;
  if (!subject.value) return 'subject';
  return level.value ? 'advice' : 'level';
});

/** The page the account was created from, to go back to. */
const from = computed(() => safeRedirect(route.query.redirect, '') || null);
const exit = computed(() => from.value ?? localePath('/catalog'));
const at = (answers: Answers) => localePath({ path: '/welcome', query: { ...answers, ...(from.value ? { redirect: from.value } : {}) } });

/** The steps of each door; those of "Learn" until one is chosen. */
const WAYS = { learn: ['hello', 'doors', 'subject', 'level', 'advice'], build: ['hello', 'doors', 'build'], teach: ['hello', 'doors', 'teach'] };
const way = computed(() => WAYS[door.value ?? 'learn']);
const position = computed(() => way.value.indexOf(step.value) + 1);

/** The answers of the step, each with the address it leads to. */
const answers = computed<{ id: WelcomeDoor | WelcomeSubject | WelcomeLevel; to: Answers }[]>(() => {
  if (step.value === 'subject') return WELCOME_SUBJECTS.map(id => ({ id, to: { door: 'learn', subject: id } }));
  if (step.value === 'level') return WELCOME_LEVELS.map(id => ({ id, to: { door: 'learn', subject: subject.value, level: id } }));
  return WELCOME_DOORS.map(id => ({ id, to: { door: id } }));
});
/** What the doors "Build" and "Teach" lead to: they are made from the page "Create". */
const MADE: Partial<Record<string, CreateType[]>> = { build: ['circuit', 'model'], teach: ['tutorial', 'live'] };
const made = computed(() => MADE[step.value]);

const previous = computed(() => {
  switch (step.value) {
    case 'hello': return null;
    case 'doors': return at({});
    case 'level': return at({ door: 'learn' });
    case 'advice': return at({ door: 'learn', subject: subject.value });
    default: return at({ step: 'doors' });
  }
});

const title = computed(() => t(`welcome.${step.value}.title`, { name: user.value?.name || user.value?.username || '' }));
const text = computed(() => (step.value === 'advice' ? '' : t(`welcome.${step.value}.text`)));

// A new step is a new page for a screen reader: its title takes the focus.
const heading = useTemplateRef<HTMLElement>('heading');
watch(step, () => heading.value?.focus(), { flush: 'post' });
// The guide is the greeting: the header does not add its own on the next page.
onMounted(takeArrival);

// ── The face ────────────────────────────────────────────────────────────────
const face = ref<Face>(user.value?.face ?? defaultFace(user.value?.id ?? ''));
const saving = ref(false);
async function keepFace() {
  const now = user.value?.face;
  const changed = !now || (['color', 'eyes', 'mouth'] as const).some(part => now[part] !== face.value[part]);
  saving.value = true;
  try {
    if (changed) await updateProfile({ face: face.value });
    await navigateTo(at({ step: 'doors' }));
  } catch (error) {
    useToast().add({ title: message(error), color: 'error' });
  } finally {
    saving.value = false;
  }
}
</script>
