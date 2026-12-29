<template>
  <!-- A live: its title and its workshop, then now or on an announced date. It starts from the workshop. -->
  <div class="flex flex-col gap-6">
    <CreateSteps :steps="steps" :current="step" @go="goTo" />

    <div class="grid gap-6 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] items-start">
      <DsCard>
        <form v-if="step === 'info'" class="flex flex-col gap-5" @submit.prevent="step = 'start'">
          <DsField :label="$t('community.fields.title')" required>
            <DsInput v-model="title" :maxlength="80" class="w-full" autofocus data-testid="live-title" />
          </DsField>
          <DsField :label="$t('community.live.workshop')"><DsRadioGroup v-model="workshop" :items="workshops" /></DsField>
          <DsCheckbox v-model="voice" :label="$t('community.live.voice')" />
          <div class="flex justify-end"><DsButton type="submit" :disabled="!title.trim() || !user?.verified">{{ $t('community.publish.next') }}</DsButton></div>
        </form>

        <form v-else class="flex flex-col gap-5" @submit.prevent="submit">
          <DsField :label="$t('community.live.when')"><DsRadioGroup v-model="when" :items="moments" /></DsField>
          <DsField v-if="when === 'later'" :label="$t('community.live.date')" required>
            <DsInput v-model="at" type="datetime-local" :min="localTime(new Date())" class="w-full sm:w-72" data-testid="live-at" />
          </DsField>
          <div class="flex justify-end">
            <DsButton type="submit" :icon="when === 'now' ? workshopIcon(workshop) : 'i-ri-calendar-line'" :loading="busy" :disabled="!user?.verified || (when === 'later' && !at)" data-testid="live-go">
              {{ $t(when === 'now' ? 'community.live.toWorkshop' : 'community.live.plan') }}
            </DsButton>
          </div>
        </form>
      </DsCard>

      <aside v-if="planned.lives.value.length" class="flex flex-col gap-3 lg:sticky lg:top-20">
        <h2 class="text-sm font-semibold text-muted">{{ $t('community.live.mine') }}</h2>
        <article v-for="live in planned.lives.value" :key="live.id" class="flex flex-col gap-3 rounded-card bg-default dark:bg-elevated shadow-card p-4" :data-testid="`planned-${live.id}`">
          <div class="flex items-center gap-3">
            <Icon :name="workshopIcon(live.workshop)" class="size-5 shrink-0 text-muted" />
            <div class="min-w-0">
              <p class="font-bold truncate">{{ live.title }}</p>
              <p class="text-sm text-muted">{{ liveDate(live.starts!, locale) }}</p>
            </div>
          </div>
          <div class="flex gap-1">
            <DsButton size="sm" color="error" icon="i-ri-live-line" :to="planned.pathOf(live)">{{ $t('community.live.start') }}</DsButton>
            <DsButton size="sm" variant="ghost" color="neutral" icon="i-ri-link" :aria-label="$t('community.live.copyLink')" :title="$t('community.live.copyLink')" @click="planned.copyLink(live)" />
            <DsButton size="sm" variant="ghost" color="error" icon="i-ri-delete-bin-line" :aria-label="$t('catalog.live.cancel')" :title="$t('catalog.live.cancel')" @click="planned.cancel(live)" />
          </div>
        </article>
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { SessionUser, Workshop } from '#shared/types/school';

type Step = 'type' | 'info' | 'start';

const { t, locale } = useI18n();
const route = useRoute();
const router = useRouter();
const localePath = useLocalePath();
const user = useAuthUser() as Ref<SessionUser | null>;
const planned = usePlannedLives();
const draft = useLiveDraft();
onMounted(planned.refresh);

const step = ref<Step>('info');
// An idea taken from an empty list comes with its title and its workshop.
const title = ref(String(route.query.title ?? '').slice(0, 80));
const workshop = ref<Workshop>(route.query.workshop === 'design' ? 'design' : 'arduino');
const voice = ref(true);
const when = ref<'now' | 'later'>('now');
const at = ref('');
const busy = ref(false);

const steps = computed(() => [
  { id: 'type' as const, done: true },
  { id: 'info' as const, done: step.value === 'start' },
  { id: 'start' as const, disabled: !title.value.trim() },
]);
const workshops = computed(() => [
  { value: 'arduino' as const, label: t('community.live.arduino') },
  { value: 'design' as const, label: t('community.live.design') },
]);
const moments = computed(() => [
  { value: 'now' as const, label: t('community.live.now'), description: t('community.live.nowText') },
  { value: 'later' as const, label: t('community.live.later'), description: t('community.live.laterText') },
]);

const goTo = (id: Step) => (id === 'type' ? router.replace({ query: {} }) : step.value = id);

async function submit() {
  const name = title.value.trim();
  if (!name || busy.value) return;
  if (when.value === 'now') {
    draft.value = { title: name, voice: voice.value };
    await navigateTo(localePath({ path: workshopPath(workshop.value), query: { teach: '1' } }));
    return;
  }
  busy.value = true;
  if (await planned.announce(name, workshop.value, at.value)) {
    title.value = at.value = '';
    when.value = 'now';
    step.value = 'info';
  }
  busy.value = false;
}
</script>
