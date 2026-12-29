<template>
  <!-- Put away while the learner works on the bench: a small island, a click brings the panel back. -->
  <button
    v-if="folded"
    ref="island"
    type="button"
    class="absolute right-2 top-2 lg:right-3 lg:top-3 z-40 max-w-[min(20rem,calc(100%-1rem))] h-11 pl-3.5 pr-3 flex items-center gap-2 rounded-pill border border-sky-300 dark:border-sky-800 bg-default hover:bg-elevated shadow-pop text-sm transition"
    :style="beside ? { marginRight: `${beside + 8}px` } : undefined"
    aria-expanded="false"
    :title="unfoldLabel"
    :aria-label="unfoldLabel"
    data-testid="checkpoint-island"
    @click="fold(false)"
  >
    <Icon
      :name="state === 'passed' ? 'i-heroicons-check-circle' : 'i-heroicons-flag'"
      class="size-5 shrink-0" :class="state === 'passed' ? 'text-green-600' : 'text-sky-600'"
    />
    <span class="font-semibold truncate">{{ checkpoint.title }}</span>
    <Icon name="i-ri-add-line" class="size-4 shrink-0 text-muted" />
  </button>

  <!-- Playback stopped at a checkpoint: the instruction, the check, the hints, skip. -->
  <div
    v-else
    ref="panel"
    class="absolute inset-x-2 top-2 lg:left-auto lg:right-3 lg:top-3 z-40 lg:w-96 max-h-[calc(100%-1.5rem)] overflow-y-auto rounded-card border border-sky-300 dark:border-sky-800 bg-default shadow-pop text-xs"
    data-testid="checkpoint-panel"
  >
    <div class="px-4 py-3 border-b border-gray-200 dark:border-gray-800 flex items-start gap-2">
      <Icon name="i-heroicons-flag" class="size-5 text-sky-600 shrink-0 mt-0.5" />
      <div class="min-w-0 flex-1">
        <p class="text-[10px] uppercase tracking-wider text-sky-700 dark:text-sky-400 font-semibold">
          {{ fr ? 'Point de contrôle' : 'Checkpoint' }}
        </p>
        <h3 class="font-semibold text-sm">{{ checkpoint.title }}</h3>
      </div>
      <DsTag v-if="state === 'passed'" color="success">{{ fr ? 'Validé' : 'Passed' }}</DsTag>
      <DsTag v-else-if="state === 'skipped'" color="neutral">{{ fr ? 'Passé' : 'Skipped' }}</DsTag>
      <workshop-fold :model-value="false" :what="fr ? 'Point de contrôle' : 'Checkpoint'" class="-mt-1 -mr-2" data-testid="checkpoint-fold" @update:model-value="fold(true)" />
    </div>

    <div class="px-4 py-3 space-y-3">
      <p v-if="checkpoint.instruction" class="whitespace-pre-line text-gray-700 dark:text-gray-300">{{ checkpoint.instruction }}</p>

      <!-- What will be checked -->
      <ul v-if="checkpoint.checks.length > 0 && !result" class="space-y-0.5 text-gray-500">
        <li v-for="(line, i) in plannedChecks" :key="i" class="flex items-center gap-1.5">
          <Icon name="i-heroicons-minus-small" class="size-3.5 shrink-0" />{{ line }}
        </li>
      </ul>

      <!-- The question -->
      <div v-if="checkpoint.quiz && checkpoint.quiz.choices.length > 0" class="space-y-1.5">
        <p class="font-medium">{{ checkpoint.quiz.question }}</p>
        <label
          v-for="(choice, index) in checkpoint.quiz.choices"
          :key="index"
          class="flex items-start gap-2 px-2 py-1.5 rounded border border-gray-200 dark:border-gray-700 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800"
        >
          <input v-model="answers" type="checkbox" :value="index" class="mt-0.5" :disabled="state === 'passed'">
          <span>{{ choice.text }}</span>
        </label>
      </div>

      <!-- The result: passed, or what is still missing -->
      <div v-if="result" class="rounded-lg p-2.5 space-y-1" :class="result.ok ? 'bg-green-50 dark:bg-green-950/40' : 'bg-amber-50 dark:bg-amber-950/40'" data-testid="checkpoint-result">
        <p class="font-semibold" :class="result.ok ? 'text-green-700 dark:text-green-300' : 'text-amber-700 dark:text-amber-300'">
          {{ result.ok ? (fr ? 'Réussi !' : 'Passed!') : (fr ? 'Pas encore : il manque' : 'Not yet: still missing') }}
        </p>
        <ul class="space-y-0.5">
          <li v-for="(outcome, i) in shownOutcomes" :key="i" class="flex items-start gap-1.5">
            <Icon
              :name="outcome.ok ? 'i-heroicons-check-circle' : 'i-heroicons-x-circle'"
              class="size-4 shrink-0"
              :class="outcome.ok ? 'text-green-600' : 'text-amber-600'"
            />
            <span>{{ outcome.message }}</span>
          </li>
          <li v-if="result.quiz" class="flex items-start gap-1.5">
            <Icon
              :name="result.quiz.ok ? 'i-heroicons-check-circle' : 'i-heroicons-x-circle'"
              class="size-4 shrink-0"
              :class="result.quiz.ok ? 'text-green-600' : 'text-amber-600'"
            />
            <span>{{ result.quiz.ok ? (fr ? 'Bonne réponse' : 'Right answer') : (fr ? 'La réponse n’est pas encore juste' : 'The answer is not right yet') }}</span>
          </li>
        </ul>
        <p v-if="result.quiz?.ok && result.quiz.explanation" class="text-gray-600 dark:text-gray-400 pt-1">{{ result.quiz.explanation }}</p>
      </div>

      <!-- Hints, one at a time -->
      <div v-if="checkpoint.hints.length > 0" class="space-y-1">
        <p v-for="(hint, i) in checkpoint.hints.slice(0, hintsShown)" :key="i" class="px-2 py-1.5 rounded bg-primary/10 ">
          <span class="font-semibold">{{ fr ? `Indice ${i + 1}` : `Hint ${i + 1}` }} ·</span> {{ hint }}
        </p>
        <DsButton
          v-if="hintsShown < checkpoint.hints.length && state === 'open'"
          size="xs"
          variant="ghost"
          color="neutral"
          icon="i-heroicons-light-bulb"
          @click="emit('hint')"
        >
          {{ fr ? `Un indice (${hintsShown + 1}/${checkpoint.hints.length})` : `A hint (${hintsShown + 1}/${checkpoint.hints.length})` }}
        </DsButton>
      </div>

      <!-- The hints of the author come first; then the tutor. -->
      <DsButton
        v-if="tutor && trying && state === 'open' && hintsShown >= checkpoint.hints.length" size="xs" variant="soft" icon="i-ri-sparkling-2-line"
        data-testid="checkpoint-tutor" @click="emit('tutor')"
      >
        {{ $t('tutor.help_step') }}
      </DsButton>

      <p v-if="!trying && state === 'open' && needsWork" class="text-gray-500">
        {{ watchOnly
          ? (fr ? 'Cet exercice se fait dans l’atelier, sur un ordinateur. Vous pouvez le passer et voir la suite.' : 'This exercise is done in the workshop, on a computer. You can skip it and watch on.')
          : canTakeControl
          ? (fr ? 'Reprenez la main pour faire l’exercice sur votre copie, puis vérifiez.' : 'Take control to do the exercise on your copy, then check.')
          : (fr ? 'Connectez-vous pour reprendre la main et faire l’exercice.' : 'Sign in to take control and do the exercise.') }}
      </p>
    </div>

    <div class="px-4 py-3 border-t border-gray-200 dark:border-gray-800 flex items-center gap-2 flex-wrap">
      <template v-if="state === 'open'">
        <DsButton
          v-if="!trying && needsWork && !watchOnly"
          size="xs"
          icon="i-heroicons-hand-raised"
          :disabled="!canTakeControl"
          data-testid="checkpoint-take-control"
          @click="emit('take-control')"
        >
          {{ fr ? 'Reprendre la main' : 'Take control' }}
        </DsButton>
        <DsButton
          v-if="!needsWork || !watchOnly"
          size="xs"
          color="info"
          icon="i-heroicons-check-badge"
          :loading="verifying"
          :disabled="needsWork && !trying"
          data-testid="checkpoint-verify"
          @click="emit('verify', [...answers])"
        >
          {{ fr ? 'Vérifier' : 'Check' }}
        </DsButton>
        <DsButton size="xs" variant="ghost" color="neutral" class="ml-auto" data-testid="checkpoint-skip" @click="emit('skip')">
          {{ fr ? 'Passer (voir la solution)' : 'Skip (see the solution)' }}
        </DsButton>
      </template>
      <DsButton v-else size="xs" icon="i-heroicons-play" data-testid="checkpoint-continue" @click="emit('continue')">
        {{ fr ? 'Continuer le cours' : 'Continue the course' }}
      </DsButton>
    </div>
  </div>
</template>

<script setup lang="ts">
import { formatFarads } from '~/lib/arduino/analog';
import {
  BEHAVIOUR_KINDS,
  MONTAGE_KINDS,
  PROGRAM_KINDS,
  type CheckpointCheck,
  type CheckpointResult,
  type CourseCheckpoint,
} from '~/lib/arduino/course/checkpoints';
import { getCatalogItem } from '~/lib/arduino/parts';

/** What the panel reads of a checkpoint, in either workshop. */
interface ShownCheckpoint {
  id: string;
  title: string;
  instruction: string;
  checks: unknown[];
  quiz?: CourseCheckpoint['quiz'];
  hints: string[];
}

const props = defineProps<{
  checkpoint: ShownCheckpoint;
  state: 'open' | 'passed' | 'skipped';
  result: { ok: boolean; outcomes: Array<{ ok: boolean; message: string }>; quiz?: CheckpointResult['quiz'] } | null;
  /** What will be checked, in plain words. Left out, it is read from the checks of an Arduino course. */
  planned?: string[];
  verifying: boolean;
  hintsShown: number;
  trying: boolean;
  canTakeControl: boolean;
  /** Small screen: the exercise cannot be done here. */
  watchOnly: boolean;
  locale: 'fr' | 'en';
  /** The tutor can help. */
  tutor?: boolean;
  /** Width already taken in the top right corner (the minimap): the island stands beside it. */
  beside?: number;
}>();

const emit = defineEmits<{
  'tutor': [];
  'verify': [answers: number[]];
  'hint': [];
  'skip': [];
  'continue': [];
  'take-control': [];
}>();

const fr = computed(() => props.locale === 'fr');
const answers = ref<number[]>([]);

/** Put away in its island. */
const folded = defineModel<boolean>('folded', { default: false });
const island = ref<HTMLElement | null>(null);
const panel = ref<HTMLElement | null>(null);
const unfoldLabel = computed(() => `${fr.value ? 'Afficher l’exercice' : 'Show the exercise'} : ${props.checkpoint.title}`);
async function fold(away: boolean) {
  folded.value = away;
  // The button just used is gone: the keyboard goes on from the one that takes its place.
  await nextTick();
  (away ? island.value : panel.value?.querySelector<HTMLElement>('[data-testid="checkpoint-fold"]'))?.focus({ preventScroll: true });
}

watch(() => props.checkpoint.id, () => { answers.value = []; });

/** A question alone needs no work in the workshop: it is answered right here. */
const needsWork = computed(() => props.checkpoint.checks.length > 0);

/** When it fails, what is missing comes first. */
const shownOutcomes = computed(() => {
  const outcomes = props.result?.outcomes ?? [];
  return props.result?.ok ? outcomes : [...outcomes.filter(o => !o.ok), ...outcomes.filter(o => o.ok)];
});

const partName = (type: string) => {
  if (type === 'arduino-uno') return 'Arduino Uno';
  const item = getCatalogItem(type as never);
  return (fr.value ? item?.nameFr : item?.nameEn) ?? type;
};

function describe(check: CheckpointCheck): string {
  const f = fr.value;
  switch (check.kind) {
    case 'part': return f ? `Circuit : ${check.min > 1 ? `${check.min} × ` : ''}${partName(check.partType)}` : `Circuit: ${check.min > 1 ? `${check.min} × ` : ''}${partName(check.partType)}`;
    case 'link': return f ? `Liaison : ${partName(check.a.partType)} (${check.a.pin}) ↔ ${partName(check.b.partType)} (${check.b.pin})` : `Connection: ${partName(check.a.partType)} (${check.a.pin}) ↔ ${partName(check.b.partType)} (${check.b.pin})`;
    case 'resistor': return f ? `Résistance entre ${check.minOhms} et ${check.maxOhms} Ω` : `Resistor between ${check.minOhms} and ${check.maxOhms} Ω`;
    case 'compiles': return f ? 'Le programme compile' : 'The program compiles';
    case 'code': return f ? `Le programme contient ${check.label || check.pattern}` : `The program contains ${check.label || check.pattern}`;
    case 'pin': return f ? `Broche ${check.pin} : ${check.expect === 'blinking' ? 'clignote' : check.expect === 'high' ? 'état haut' : 'état bas'}` : `Pin ${check.pin}: ${check.expect}`;
    case 'serial': return f ? `Moniteur série : « ${check.contains} »` : `Serial monitor: "${check.contains}"`;
    case 'servo': return f ? `Servo à ${check.angle}°` : `Servo at ${check.angle}°`;
    case 'meter': return f ? `Multimètre entre ${check.min} et ${check.max} ${check.mode === 'ohm' ? 'Ω' : check.mode}`.replace(/(\d)\.(\d)/g, '$1,$2') : `Multimeter between ${check.min} and ${check.max} ${check.mode === 'ohm' ? 'Ω' : check.mode}`;
    case 'capacitor': return f ? `Condensateur entre ${formatFarads(check.minUf)} et ${formatFarads(check.maxUf)}` : `Capacitor between ${formatFarads(check.minUf)} and ${formatFarads(check.maxUf)}`;
    case 'nightlight': return f ? 'La LED s’allume seulement dans le noir' : 'The LED lights in the dark only';
    case 'press': {
      const presses = check.times > 1 ? (f ? `${check.times} appuis rapides` : `${check.times} quick presses`) : (f ? 'un appui' : 'one press');
      const effect = check.then === 'serial'
        ? (f ? `le moniteur affiche « ${check.contains} »` : `the monitor shows "${check.contains}"`)
        : (f ? `la broche ${check.pin} passe à l’état ${check.then === 'high' ? 'haut' : 'bas'}` : `pin ${check.pin} goes ${check.then}`);
      return f ? `Après ${presses} : ${effect}` : `After ${presses}: ${effect}`;
    }
    case 'lit': return f ? `${check.min} LED allumée${check.min > 1 ? 's' : ''}` : `${check.min} LED${check.min > 1 ? 's' : ''} on`;
  }
}

const plannedChecks = computed(() => {
  if (props.planned) return props.planned;
  const checks = props.checkpoint.checks as CheckpointCheck[];
  const order = [...MONTAGE_KINDS, ...PROGRAM_KINDS, ...BEHAVIOUR_KINDS];
  return [...checks].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)).map(describe);
});
</script>
