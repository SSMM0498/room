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

            <template v-if="check.kind === 'shape'">
              <DsSelect v-model="check.shape" :items="shapeItems" size="xs" class="w-36" />
              <span>≥</span>
              <DsNumberInput v-model="check.min" :min="1" :max="50" size="xs" class="w-20" />
              <DsSelect :model-value="check.hole === undefined ? 'any' : check.hole ? 'hole' : 'solid'" :items="asItems" size="xs" class="w-36" @update:model-value="check.hole = $event === 'any' ? undefined : $event === 'hole'" />
            </template>

            <template v-else-if="check.kind === 'hole'">
              <span>≥</span>
              <DsNumberInput v-model="check.min" :min="1" :max="50" size="xs" class="w-20" />
              <span class="text-gray-500">{{ fr ? 'trou(s) groupé(s) avec un solide' : 'hole(s) grouped with a solid' }}</span>
            </template>

            <template v-else-if="check.kind === 'size'">
              <template v-for="(axis, a) in ['X', 'Y', 'Z']" :key="axis">
                <span>{{ axis }}</span>
                <DsNumberInput
                  :model-value="check.size[a] ?? undefined" :min="0.1" :max="1000" :step="0.1" size="xs" class="w-20"
                  :placeholder="fr ? 'libre' : 'free'" @update:model-value="check.size[a] = typeof $event === 'number' && $event > 0 ? $event : null"
                />
              </template>
              <span>mm ±</span>
              <DsNumberInput v-model="check.tolerance" :min="0.1" :max="50" :step="0.1" size="xs" class="w-20" />
              <DsButton size="xs" variant="ghost" color="neutral" :title="fr ? 'Prendre les dimensions de la pièce à cet instant du cours' : 'Take the dimensions of the part at this instant of the course'" @click="check.size = measured?.size ?? check.size">
                {{ fr ? 'Mesurer' : 'Measure' }}
              </DsButton>
            </template>

            <template v-else-if="check.kind === 'volume'">
              <DsNumberInput v-model="check.min" :min="0" :step="100" size="xs" class="w-28" />
              <span>–</span>
              <DsNumberInput v-model="check.max" :min="0" :step="100" size="xs" class="w-28" />
              <span>mm³</span>
              <DsButton size="xs" variant="ghost" color="neutral" :title="fr ? 'Prendre le volume de la pièce à cet instant du cours, à 5 % près' : 'Take the volume of the part at this instant of the course, within 5%'" @click="measureVolume(check)">
                {{ fr ? 'Mesurer' : 'Measure' }}
              </DsButton>
            </template>

            <template v-else-if="check.kind === 'fits'">
              <DsSelect v-model="check.ref" :items="templateItems" size="xs" class="w-56" />
            </template>

            <DsButton size="xs" variant="ghost" color="error" icon="i-heroicons-trash" class="ml-auto" @click="draft.checks.splice(index, 1)" />
          </div>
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
import { DESIGN_KINDS } from '~/types/design';
import type { DesignCheck, DesignCheckKind, DesignCheckpoint } from '~/lib/design/course/checkpoints';
import { shapeOf } from '~/lib/design/model';
import { TEMPLATES } from '~/lib/design/templates';

const props = defineProps<{
  checkpoint: DesignCheckpoint;
  locale: 'fr' | 'en';
  /** What would be printed at the checkpoint's instant, to fill a check from the course itself. */
  measured: { size: [number, number, number]; volume: number } | null;
}>();
const emit = defineEmits<{ save: [checkpoint: DesignCheckpoint]; remove: [id: string]; cancel: [] }>();

const fr = computed(() => props.locale === 'fr');
const draft = reactive<DesignCheckpoint>(JSON.parse(JSON.stringify(props.checkpoint)) as DesignCheckpoint);
const hints = ref<string[]>([0, 1, 2].map(i => props.checkpoint.hints[i] ?? ''));
const error = ref('');

const clock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

const KINDS: Array<{ kind: DesignCheckKind; fr: string; en: string }> = [
  { kind: 'shape', fr: 'Forme présente', en: 'Shape present' },
  { kind: 'hole', fr: 'Pièce creusée', en: 'Part dug' },
  { kind: 'size', fr: 'Dimensions de la pièce', en: 'Dimensions of the part' },
  { kind: 'volume', fr: 'Volume de matière', en: 'Volume of matter' },
  { kind: 'fits', fr: 'Un gabarit rentre', en: 'A template fits' },
];
const kindLabel = (kind: DesignCheckKind) => {
  const k = KINDS.find(item => item.kind === kind);
  return (fr.value ? k?.fr : k?.en) ?? kind;
};

const shapeItems = computed(() => DESIGN_KINDS.filter(kind => kind !== 'template').map((kind) => {
  const shape = kind === 'group' ? null : shapeOf(kind);
  return { label: shape ? (fr.value ? shape.nameFr : shape.nameEn) : (fr.value ? 'Groupe' : 'Group'), value: kind };
}));
const asItems = computed(() => [
  { label: fr.value ? 'solide ou trou' : 'solid or hole', value: 'any' },
  { label: fr.value ? 'solide' : 'solid', value: 'solid' },
  { label: fr.value ? 'trou' : 'hole', value: 'hole' },
]);
const templateItems = computed(() => TEMPLATES.map(template => ({ label: fr.value ? template.nameFr : template.nameEn, value: template.ref })));

function blankCheck(kind: DesignCheckKind): DesignCheck {
  switch (kind) {
    case 'shape': return { kind, shape: 'box', min: 1 };
    case 'hole': return { kind, min: 1 };
    case 'size': return { kind, size: props.measured?.size ?? [20, 20, 20], tolerance: 0.5 };
    case 'volume': {
      const volume = props.measured?.volume ?? 8000;
      return { kind, min: Math.round(volume * 0.95), max: Math.round(volume * 1.05) };
    }
    case 'fits': return { kind, ref: TEMPLATES[0]?.ref ?? '' };
  }
}

function measureVolume(check: Extract<DesignCheck, { kind: 'volume' }>) {
  if (!props.measured) return;
  check.min = Math.round(props.measured.volume * 0.95);
  check.max = Math.round(props.measured.volume * 1.05);
}

const addCheckItems = computed<DsMenuItem[][]>(() => [KINDS.map(k => ({
  label: fr.value ? k.fr : k.en,
  onSelect: () => draft.checks.push(blankCheck(k.kind)),
}))]);

function addQuiz() {
  draft.quiz = { question: '', choices: [{ text: '', correct: true }, { text: '', correct: false }], explanation: '' };
}

function save() {
  error.value = '';
  if (!draft.title.trim()) {
    error.value = fr.value ? 'Donnez un titre au point de contrôle.' : 'Give the checkpoint a title.';
    return;
  }
  if (draft.checks.some(check => (check.kind === 'volume' && check.max < check.min) || (check.kind === 'size' && check.size.every(side => side === null)))) {
    error.value = fr.value ? 'Une vérification est incomplète.' : 'A check is incomplete.';
    return;
  }
  if (draft.quiz && (!draft.quiz.question.trim() || draft.quiz.choices.some(c => !c.text.trim()) || !draft.quiz.choices.some(c => c.correct))) {
    error.value = fr.value ? 'La question a besoin d’un énoncé, de réponses et d’au moins une bonne réponse.' : 'The question needs a text, answers and at least one right answer.';
    return;
  }
  emit('save', {
    ...JSON.parse(JSON.stringify(draft)) as DesignCheckpoint,
    title: draft.title.trim(),
    hints: hints.value.map(h => h.trim()).filter(Boolean),
  });
}
</script>
