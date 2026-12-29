<template>
  <!-- The author writes a checkpoint: instruction, checks, question, hints. -->
  <DsModal :open="true" :dismissible="false" size="lg">
    <template #header>
      <div class="flex items-center gap-2">
        <Icon name="i-heroicons-flag" class="size-5 text-sky-600" />
        <h3 class="font-bold text-sm flex-1">{{ fr ? 'Point de contrôle' : 'Checkpoint' }} · {{ clock(draft.t) }}</h3>
      </div>
    </template>
    <template #body>
      <div class="space-y-4 text-xs">
        <DsField :label="fr ? 'Titre' : 'Title'">
          <DsInput v-model="draft.title" size="sm" class="w-full" maxlength="80" data-testid="checkpoint-title" />
        </DsField>
        <DsField :label="fr ? 'Consigne' : 'Instruction'">
          <DsTextarea v-model="draft.instruction" :rows="3" class="w-full" maxlength="1000" :placeholder="fr ? 'Ce que l’apprenant doit faire' : 'What the learner has to do'" />
        </DsField>

        <!-- Checks -->
        <div class="space-y-2">
          <div class="flex items-center justify-between">
            <h4 class="font-semibold">{{ fr ? 'Vérifications' : 'Checks' }}</h4>
            <DsMenu :items="addCheckItems">
              <DsButton size="xs" variant="soft" color="neutral" icon="i-heroicons-plus" data-testid="checkpoint-add-check">
                {{ fr ? 'Ajouter' : 'Add' }}
              </DsButton>
            </DsMenu>
          </div>
          <p v-if="draft.checks.length === 0" class="text-gray-400">
            {{ fr ? 'Aucune vérification : seule la question compte, ou le point se valide d’un clic.' : 'No check: only the question counts, or the checkpoint passes in one click.' }}
          </p>
          <div v-for="(check, index) in draft.checks" :key="index" class="flex items-center gap-1.5 flex-wrap p-2 rounded border border-gray-200 dark:border-gray-700">
            <span class="font-medium w-28 shrink-0">{{ kindLabel(check.kind) }}</span>

            <template v-if="check.kind === 'part'">
              <DsSelect v-model="check.partType" :items="partItems" size="xs" class="w-44" />
              <span>≥</span>
              <DsNumberInput v-model="check.min" :min="1" :max="20" size="xs" class="w-20" />
            </template>

            <template v-else-if="check.kind === 'link'">
              <DsSelect v-model="check.a.partType" :items="partItems" size="xs" class="w-36" @update:model-value="check.a.pin = firstPin(check.a.partType)" />
              <DsSelect v-model="check.a.pin" :items="pinItems(check.a.partType)" size="xs" class="w-28" />
              <span>↔</span>
              <DsSelect v-model="check.b.partType" :items="partItems" size="xs" class="w-36" @update:model-value="check.b.pin = firstPin(check.b.partType)" />
              <DsSelect v-model="check.b.pin" :items="pinItems(check.b.partType)" size="xs" class="w-28" />
            </template>

            <template v-else-if="check.kind === 'resistor'">
              <DsNumberInput v-model="check.minOhms" :min="0" size="xs" class="w-28" />
              <span>–</span>
              <DsNumberInput v-model="check.maxOhms" :min="0" size="xs" class="w-28" />
              <span>Ω</span>
            </template>

            <template v-else-if="check.kind === 'code'">
              <DsInput v-model="check.pattern" size="xs" class="w-48 font-mono" :placeholder="'digitalWrite(13, HIGH)'" />
              <DsInput v-model="check.label" size="xs" class="w-36" :placeholder="fr ? 'Nom affiché' : 'Shown as'" />
              <DsCheckbox :model-value="!!check.regex" :label="fr ? 'expression régulière' : 'regular expression'" @update:model-value="check.regex = $event" />
            </template>

            <template v-else-if="check.kind === 'pin'">
              <DsSelect v-model="check.pin" :items="unoPins" size="xs" class="w-24" />
              <DsSelect v-model="check.expect" :items="expectItems" size="xs" class="w-32" />
              <template v-if="check.expect === 'blinking'">
                <DsNumberInput v-model="check.minHz" :min="0" :step="0.1" size="xs" class="w-24" />
                <span>–</span>
                <DsNumberInput v-model="check.maxHz" :min="0" :step="0.1" size="xs" class="w-24" />
                <span>Hz</span>
              </template>
            </template>

            <template v-else-if="check.kind === 'serial'">
              <DsInput v-model="check.contains" size="xs" class="w-64 font-mono" :placeholder="fr ? 'Texte attendu' : 'Expected text'" />
            </template>

            <template v-else-if="check.kind === 'servo'">
              <DsNumberInput v-model="check.angle" :min="0" :max="180" size="xs" class="w-24" />
              <span>° ±</span>
              <DsNumberInput v-model="check.tolerance" :min="0" :max="90" size="xs" class="w-20" />
            </template>

            <template v-else-if="check.kind === 'meter'">
              <DsNumberInput v-model="check.min" :min="0" :step="0.1" size="xs" class="w-24" />
              <span>–</span>
              <DsNumberInput v-model="check.max" :min="0" :step="0.1" size="xs" class="w-24" />
              <DsSelect v-model="check.mode" :items="[{ label: 'V', value: 'V' }, { label: 'mA', value: 'mA' }, { label: 'Ω', value: 'ohm' }]" size="xs" class="w-20" />
            </template>

            <template v-else-if="check.kind === 'lit'">
              <DsNumberInput v-model="check.min" :min="1" :max="60" size="xs" class="w-20" />
            </template>

            <template v-else-if="check.kind === 'capacitor'">
              <DsNumberInput v-model="check.minUf" :min="0" size="xs" class="w-28" />
              <span>–</span>
              <DsNumberInput v-model="check.maxUf" :min="0" size="xs" class="w-28" />
              <span>µF</span>
            </template>

            <template v-else-if="check.kind === 'press'">
              <DsSelect v-model="check.color" :items="buttonItems" size="xs" class="w-40" :aria-label="fr ? 'Quel bouton' : 'Which button'" />
              <span>×</span>
              <DsNumberInput v-model="check.times" :min="1" :max="MAX_PRESSES" size="xs" class="w-20" />
              <span>→</span>
              <DsSelect v-model="check.then" :items="pressItems" size="xs" class="w-40" />
              <DsInput v-if="check.then === 'serial'" v-model="check.contains" size="xs" class="w-40 font-mono" :placeholder="fr ? 'Texte attendu' : 'Expected text'" />
              <DsSelect v-else v-model="check.pin" :items="unoPins" size="xs" class="w-24" />
            </template>

            <DsButton size="xs" variant="ghost" color="error" icon="i-heroicons-trash" class="ml-auto" @click="draft.checks.splice(index, 1)" />
          </div>
          <DsField v-if="hasBehaviour" :label="fr ? 'Durée observée (secondes de simulation)' : 'Observed time (simulated seconds)'">
            <DsNumberInput v-model="seconds" :min="1" :max="20" size="xs" class="w-24" />
          </DsField>
        </div>

        <!-- Question -->
        <div class="space-y-2">
          <div class="flex items-center justify-between">
            <h4 class="font-semibold">{{ fr ? 'Question à choix' : 'Multiple-choice question' }}</h4>
            <DsButton v-if="!draft.quiz" size="xs" variant="soft" color="neutral" icon="i-heroicons-plus" @click="addQuiz">
              {{ fr ? 'Ajouter' : 'Add' }}
            </DsButton>
            <DsButton v-else size="xs" variant="ghost" color="error" icon="i-heroicons-trash" @click="draft.quiz = undefined" />
          </div>
          <template v-if="draft.quiz">
            <DsInput v-model="draft.quiz.question" size="xs" class="w-full" :placeholder="fr ? 'La question' : 'The question'" />
            <div v-for="(choice, index) in draft.quiz.choices" :key="index" class="flex items-center gap-1.5">
              <DsCheckbox v-model="choice.correct" :title="fr ? 'Bonne réponse' : 'Right answer'" />
              <DsInput v-model="choice.text" size="xs" class="flex-1" :placeholder="`${fr ? 'Réponse' : 'Answer'} ${index + 1}`" />
              <DsButton size="xs" variant="ghost" color="neutral" icon="i-heroicons-x-mark" :disabled="draft.quiz.choices.length <= 2" @click="draft.quiz.choices.splice(index, 1)" />
            </div>
            <DsButton v-if="draft.quiz.choices.length < 6" size="xs" variant="ghost" color="neutral" icon="i-heroicons-plus" @click="draft.quiz.choices.push({ text: '', correct: false })">
              {{ fr ? 'Une réponse' : 'An answer' }}
            </DsButton>
            <DsTextarea v-model="draft.quiz.explanation" :rows="2" class="w-full" :placeholder="fr ? 'Explication, montrée après une bonne réponse' : 'Explanation, shown after a right answer'" />
          </template>
        </div>

        <!-- Hints -->
        <div class="space-y-2">
          <h4 class="font-semibold">{{ fr ? 'Indices (du plus vague au plus précis)' : 'Hints (vaguest first)' }}</h4>
          <DsInput v-for="i in 3" :key="i" v-model="hints[i - 1]" size="xs" class="w-full" :placeholder="`${fr ? 'Indice' : 'Hint'} ${i}`" maxlength="300" />
        </div>

        <p v-if="error" class="text-red-600">{{ error }}</p>
      </div>
    </template>
    <template #footer>
      <div class="flex items-center gap-2">
        <DsButton size="xs" variant="ghost" color="error" icon="i-heroicons-trash" @click="emit('remove', draft.id)">
          {{ fr ? 'Supprimer' : 'Delete' }}
        </DsButton>
        <DsButton size="xs" variant="ghost" color="neutral" class="ml-auto" @click="emit('cancel')">
          {{ fr ? 'Annuler' : 'Cancel' }}
        </DsButton>
        <DsButton size="xs" icon="i-heroicons-check" data-testid="checkpoint-save" @click="save">
          {{ fr ? 'Enregistrer' : 'Save' }}
        </DsButton>
      </div>
    </template>
  </DsModal>
</template>

<script setup lang="ts">
import type { DsMenuItem } from '~/utils/ds';
import type { ArduinoPartType } from '~/types/arduino';
import { BEHAVIOUR_KINDS, MAX_PRESSES, type CheckKind, type CheckpointCheck, type CourseCheckpoint } from '~/lib/arduino/course/checkpoints';
import { COMPONENT_CATALOG, getPartPins } from '~/lib/arduino/parts';

const props = defineProps<{ checkpoint: CourseCheckpoint; locale: 'fr' | 'en' }>();
const emit = defineEmits<{ save: [checkpoint: CourseCheckpoint]; remove: [id: string]; cancel: [] }>();

const fr = computed(() => props.locale === 'fr');
const draft = reactive<CourseCheckpoint>(JSON.parse(JSON.stringify(props.checkpoint)) as CourseCheckpoint);
const hints = ref<string[]>([0, 1, 2].map(i => props.checkpoint.hints[i] ?? ''));
const seconds = ref(props.checkpoint.seconds ?? 3);
const error = ref('');

const clock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

const KINDS: Array<{ kind: CheckKind; fr: string; en: string }> = [
  { kind: 'part', fr: 'Composant présent', en: 'Component present' },
  { kind: 'link', fr: 'Liaison entre deux points', en: 'Connection between two points' },
  { kind: 'resistor', fr: 'Valeur de résistance', en: 'Resistor value' },
  { kind: 'compiles', fr: 'Le programme compile', en: 'The program compiles' },
  { kind: 'code', fr: 'Le programme contient', en: 'The program contains' },
  { kind: 'pin', fr: 'État d’une broche', en: 'State of a pin' },
  { kind: 'serial', fr: 'Texte sur la liaison série', en: 'Text on the serial link' },
  { kind: 'servo', fr: 'Angle du servo', en: 'Servo angle' },
  { kind: 'meter', fr: 'Mesure au multimètre', en: 'Multimeter reading' },
  { kind: 'lit', fr: 'LED allumées', en: 'LEDs on' },
  { kind: 'capacitor', fr: 'Valeur de condensateur', en: 'Capacitor value' },
  { kind: 'nightlight', fr: 'Allumée la nuit seulement', en: 'On at night only' },
  { kind: 'press', fr: 'Appui sur un bouton', en: 'Button pressed' },
];
const kindLabel = (kind: CheckKind) => {
  const k = KINDS.find(item => item.kind === kind);
  return (fr.value ? k?.fr : k?.en) ?? kind;
};

const partItems = computed(() => [
  { label: 'Arduino Uno', value: 'arduino-uno' },
  ...COMPONENT_CATALOG.filter(item => item.type !== 'breadboard-400').map(item => ({ label: fr.value ? item.nameFr : item.nameEn, value: item.type })),
]);
const pinItems = (type: ArduinoPartType) => getPartPins(type).map(pin => ({ label: pin.label, value: pin.name }));
const firstPin = (type: ArduinoPartType) => getPartPins(type)[0]?.name ?? '';
const unoPins = [...Array.from({ length: 14 }, (_, i) => String(i)), 'A0', 'A1', 'A2', 'A3', 'A4', 'A5'].map(pin => ({ label: /^\d+$/.test(pin) ? `D${pin}` : pin, value: pin }));
const expectItems = computed(() => [
  { label: fr.value ? 'clignote' : 'blinking', value: 'blinking' },
  { label: fr.value ? 'état haut' : 'HIGH', value: 'high' },
  { label: fr.value ? 'état bas' : 'LOW', value: 'low' },
]);
const buttonItems = computed(() => [
  { label: fr.value ? 'premier bouton' : 'first button', value: 'any' },
  { label: fr.value ? 'bleu' : 'blue', value: 'blue' },
  { label: fr.value ? 'vert' : 'green', value: 'green' },
  { label: fr.value ? 'rouge' : 'red', value: 'red' },
  { label: fr.value ? 'jaune' : 'yellow', value: 'yellow' },
]);
const pressItems = computed(() => [
  { label: fr.value ? 'passe à l’état haut' : 'goes HIGH', value: 'high' },
  { label: fr.value ? 'passe à l’état bas' : 'goes LOW', value: 'low' },
  { label: fr.value ? 'le moniteur affiche' : 'the monitor shows', value: 'serial' },
]);

function blankCheck(kind: CheckKind): CheckpointCheck {
  switch (kind) {
    case 'part': return { kind, partType: 'led', min: 1 };
    case 'link': return { kind, a: { partType: 'arduino-uno', pin: '13' }, b: { partType: 'led', pin: 'A' } };
    case 'resistor': return { kind, minOhms: 200, maxOhms: 330 };
    case 'compiles': return { kind };
    case 'code': return { kind, pattern: '', label: '' };
    case 'pin': return { kind, pin: '13', expect: 'blinking', minHz: 0.5, maxHz: 2 };
    case 'serial': return { kind, contains: '' };
    case 'servo': return { kind, angle: 90, tolerance: 5 };
    case 'meter': return { kind, mode: 'V', min: 4.5, max: 5.5 };
    case 'lit': return { kind, min: 1 };
    case 'capacitor': return { kind, minUf: 100, maxUf: 1000 };
    case 'nightlight': return { kind };
    case 'press': return { kind, color: 'any', times: 1, then: 'high', pin: '13', contains: '' };
  }
}

const addCheckItems = computed<DsMenuItem[][]>(() => [KINDS.map(k => ({
  label: fr.value ? k.fr : k.en,
  onSelect: () => draft.checks.push(blankCheck(k.kind)),
}))]);

const hasBehaviour = computed(() => draft.checks.some(check => BEHAVIOUR_KINDS.includes(check.kind)));

function addQuiz() {
  draft.quiz = { question: '', choices: [{ text: '', correct: true }, { text: '', correct: false }], explanation: '' };
}

function save() {
  error.value = '';
  if (!draft.title.trim()) {
    error.value = fr.value ? 'Donnez un titre au point de contrôle.' : 'Give the checkpoint a title.';
    return;
  }
  if (draft.checks.some(check => (check.kind === 'code' && !check.pattern.trim()) || (check.kind === 'serial' && !check.contains) || (check.kind === 'press' && check.then === 'serial' && !check.contains))) {
    error.value = fr.value ? 'Une vérification est incomplète.' : 'A check is incomplete.';
    return;
  }
  if (draft.quiz && (!draft.quiz.question.trim() || draft.quiz.choices.some(c => !c.text.trim()) || !draft.quiz.choices.some(c => c.correct))) {
    error.value = fr.value ? 'La question a besoin d’un énoncé, de réponses et d’au moins une bonne réponse.' : 'The question needs a text, answers and at least one right answer.';
    return;
  }
  emit('save', {
    ...JSON.parse(JSON.stringify(draft)) as CourseCheckpoint,
    title: draft.title.trim(),
    hints: hints.value.map(h => h.trim()).filter(Boolean),
    seconds: hasBehaviour.value ? seconds.value : undefined,
  });
}
</script>
