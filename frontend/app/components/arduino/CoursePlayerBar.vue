<template>
  <!-- The viewer has the workshop: say so, and offer the way back. Under the workbench, clear of their tools. -->
  <div
    v-if="trying" class="shrink-0 relative z-40 flex items-center justify-between gap-3 h-11 pl-5 pr-2 text-xs rounded-t-card bg-amber-50 dark:bg-amber-950 text-amber-900 dark:text-amber-200 shadow-card"
    data-testid="course-player" data-shown="true"
  >
    <!-- The course can be taken up again anywhere, from its line. -->
    <div
      ref="trackRef" class="absolute inset-x-5 top-0 h-2.5 cursor-pointer touch-none group" role="slider" tabindex="0"
      :aria-label="fr ? 'Reprendre le cours à un autre moment' : 'Take up the course at another moment'"
      :aria-valuemin="0" :aria-valuemax="Math.round(duration / 1000)" :aria-valuenow="Math.round(shownTime / 1000)" :aria-valuetext="format(shownTime)"
      data-testid="course-timeline" @pointerdown="startScrub" @keydown.left.prevent.stop="emit('skip', -1)" @keydown.right.prevent.stop="emit('skip', 1)" @keydown.home.prevent.stop="emit('seek', 0)" @keydown.end.prevent.stop="emit('seek', duration)"
    >
      <div class="h-1 group-hover:h-1.5 rounded-full overflow-hidden bg-amber-200 dark:bg-amber-900 transition-[height]">
        <div class="h-full bg-primary" :style="{ width: `${percent(shownTime)}%` }" />
      </div>
    </div>
    <span class="flex items-center gap-1.5 min-w-0">
      <Icon name="i-heroicons-hand-raised" class="size-4 shrink-0" />
      <span class="truncate">
        {{ fr
          ? `Vous avez la main : ${simulates ? 'modifiez et simulez librement' : 'modifiez le modèle librement'}. Le cours est en pause à ${format(tryAt)}.`
          : `You have control: ${simulates ? 'edit and simulate freely' : 'change the model freely'}. The course is paused at ${format(tryAt)}.` }}
      </span>
    </span>
    <span class="flex items-center gap-1.5 shrink-0">
      <DsButton v-if="hasComments" size="xs" variant="ghost" color="neutral" icon="i-ri-chat-3-line" :title="fr ? 'Commentaires' : 'Comments'" @click="emit('comments')" />
      <DsButton size="xs" variant="ghost" color="neutral" icon="i-heroicons-bookmark" @click="emit('keep-current')">
        {{ fr ? 'Copier dans Mes créations' : 'Copy to My creations' }}
      </DsButton>
      <DsButton size="xs" color="primary" icon="i-heroicons-play" data-testid="course-return" @click="back">
        {{ fr ? 'Revenir au cours' : 'Back to the course' }}
      </DsButton>
      <DsButton size="xs" variant="ghost" color="neutral" icon="i-heroicons-x-mark" :title="fr ? 'Fermer le cours' : 'Close the course'" data-testid="course-close" @click="emit('close')" />
    </span>
  </div>

  <!-- Over the workshop, never beside it: what is watched keeps the place it was recorded in. -->
  <div v-else class="absolute inset-x-0 bottom-0 z-45 pointer-events-none" data-testid="course-player" :data-shown="shown">
    <!-- Put away, it leaves the progress of the course at the edge of the screen. -->
    <div class="absolute inset-x-0 bottom-0 h-1 bg-accented transition-opacity duration-200 motion-reduce:transition-none" :class="shown ? 'opacity-0' : 'opacity-100'" data-testid="course-progress" aria-hidden="true">
      <div class="h-full bg-primary" :style="{ width: `${percent(time)}%` }" />
    </div>
    <div
      ref="barRef" :inert="!shown"
      class="px-3 lg:px-5 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] flex flex-col gap-1.5 rounded-t-card border-t border-default bg-default shadow-pop transition-[translate,opacity] duration-200 motion-reduce:transition-none"
      :class="shown ? 'pointer-events-auto' : 'translate-y-full opacity-0'"
    >
    <!-- Timeline: chapters, checkpoints and attempts are all centred on the bar, an attempt made at a checkpoint is part of its mark. -->
    <div
      ref="trackRef"
      class="relative h-5 max-lg:h-7 flex items-center cursor-pointer group touch-none"
      role="slider"
      tabindex="0"
      :aria-label="fr ? 'Position dans le cours' : 'Position in the course'"
      :aria-valuemin="0"
      :aria-valuemax="Math.round(duration / 1000)"
      :aria-valuenow="Math.round(shownTime / 1000)"
      :aria-valuetext="format(shownTime)"
      data-testid="course-timeline"
      @pointerdown="startScrub"
      @keydown.left.prevent.stop="emit('skip', -1)"
      @keydown.right.prevent.stop="emit('skip', 1)"
      @keydown.home.prevent.stop="emit('seek', 0)"
      @keydown.end.prevent.stop="emit('seek', duration)"
    >
      <div class="absolute inset-x-0 h-1.5 rounded-full bg-gray-200 dark:bg-gray-700" />
      <div class="absolute left-0 h-1.5 rounded-full bg-primary" :style="{ width: `${percent(shownTime)}%` }" />
      <span
        v-for="(chapter, index) in chapters"
        :key="`c${index}`"
        class="absolute top-1/2 -translate-1/2 w-0.5 h-4 bg-gray-500 dark:bg-gray-300 pointer-events-none"
        :style="{ left: `${percent(chapter.t)}%` }"
        :title="chapter.title"
      />
      <!-- Beyond the free preview of a premium course: shaded, out of reach. -->
      <div
        v-if="previewUntil !== null && previewUntil < duration"
        class="absolute right-0 h-1.5 rounded-r-full bg-gray-400/50 dark:bg-gray-500/50 pointer-events-none"
        :style="{ left: `${percent(previewUntil)}%` }"
        :title="fr ? 'Réservé aux membres premium' : 'For premium members'"
      />
      <arduino-course-checkpoint-mark
        v-for="checkpoint in checkpoints"
        :key="checkpoint.id"
        :checkpoint="checkpoint"
        :attempts="attemptsAt(checkpoint.t)"
        :left="`${percent(checkpoint.t)}%`"
        :locale="locale"
        @seek="emit('seek', $event)"
        @open-attempt="emit('open-attempt', $event)"
      />
      <button
        v-for="attempt in attemptMarks"
        :key="attempt.id"
        class="absolute top-1/2 -translate-1/2 size-3 rounded-full bg-amber-500 ring-2 ring-white dark:ring-gray-900 hover:scale-125 transition-transform"
        :style="{ left: attempt.left }"
        :title="fr ? `Votre essai à ${format(attempt.t)}` : `Your attempt at ${format(attempt.t)}`"
        data-testid="course-attempt"
        @pointerdown.stop
        @click.stop="emit('open-attempt', attempt.id)"
      />
      <div
        class="absolute top-1/2 -translate-1/2 size-3 rounded-full bg-primary ring-2 ring-white dark:ring-gray-900 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity"
        :class="{ 'opacity-100': scrubbing }"
        :style="{ left: `${percent(shownTime)}%` }"
      />
    </div>

    <div class="flex items-center justify-between gap-x-3 gap-y-1 max-sm:flex-wrap" :class="{ 'touch-row': watchOnly }">
      <div class="flex items-center gap-1 min-w-0">
        <DsButton
          size="xs"
          variant="ghost"
          color="neutral"
          icon="i-heroicons-backward"
          :title="fr ? 'Reculer de 10 secondes (←)' : 'Back 10 seconds (←)'"
          @click="emit('skip', -1)"
        />
        <DsButton
          size="sm"
          color="primary"
          :icon="status === 'playing' || status === 'waiting' ? 'i-heroicons-pause' : status === 'ended' ? 'i-heroicons-arrow-path' : 'i-heroicons-play'"
          :title="fr ? 'Lecture / pause (Espace)' : 'Play / pause (Space)'"
          data-testid="course-play"
          @click="emit('toggle')"
          @keydown.space.prevent.stop="!$event.repeat && emit('toggle')"
          @keyup.space.prevent
        />
        <DsButton
          size="xs"
          variant="ghost"
          color="neutral"
          icon="i-heroicons-forward"
          :title="fr ? 'Avancer de 10 secondes (→)' : 'Forward 10 seconds (→)'"
          @click="emit('skip', 1)"
        />
        <span class="font-mono text-xs tabular-nums whitespace-nowrap text-gray-600 dark:text-gray-300 ml-1" data-testid="course-time">
          {{ format(shownTime) }} / {{ format(duration) }}
        </span>
        <span class="text-xs font-medium truncate ml-2 hidden md:inline">{{ title }}</span>
        <!-- The chapter being played: a click shows them all, to go to another -->
        <DsPopover v-if="chapters.length > 0 || canEditChapters">
          <DsButton
            size="xs" variant="ghost" color="neutral" trailing-icon="i-heroicons-chevron-up-20-solid" class="shrink min-w-0 max-w-40 lg:max-w-72"
            :title="fr ? 'Choisir un chapitre' : 'Choose a chapter'" data-testid="course-chapters"
          >
            <span class="truncate">{{ currentChapter?.title ?? (fr ? 'Chapitres' : 'Chapters') }}</span>
          </DsButton>
          <template #content="{ close }">
            <div class="p-2 w-72 max-h-72 overflow-y-auto text-xs space-y-1">
              <p v-if="chapters.length === 0" class="text-gray-400 text-center py-2">
                {{ fr ? 'Ce cours n’a pas de chapitre.' : 'This course has no chapter.' }}
              </p>
              <div
                v-for="(chapter, index) in chapters"
                :key="index"
                class="flex items-center gap-1.5 px-1.5 py-1 rounded"
                :class="index === currentChapterIndex ? 'bg-primary/10 ' : 'hover:bg-gray-100 dark:hover:bg-gray-800'"
              >
                <button class="font-mono text-primary shrink-0" @click="emit('seek', chapter.t); close()">
                  {{ format(chapter.t) }}
                </button>
                <input
                  v-if="canEditChapters"
                  :value="chapter.title"
                  maxlength="80"
                  class="flex-1 min-w-0 bg-transparent border-b border-transparent focus:border-primary outline-none"
                  :aria-label="fr ? 'Titre du chapitre' : 'Chapter title'"
                  @change="emit('rename-chapter', index, ($event.target as HTMLInputElement).value)"
                >
                <button
                  v-else class="flex-1 min-w-0 text-left truncate" :title="chapter.title" :aria-current="index === currentChapterIndex || undefined"
                  :data-testid="`course-chapter-${index}`" @click="emit('seek', chapter.t); close()"
                >
                  {{ chapter.title }}
                </button>
                <DsButton
                  v-if="canEditChapters && chapter.stale"
                  size="xs"
                  variant="soft"
                  color="warning"
                  :title="fr
                    ? 'Un chapitre précédent a été réenregistré et ne finit plus comme celui-ci commence. Cliquez pour le garder tel quel.'
                    : 'An earlier chapter was recorded again and no longer ends as this one begins. Click to keep it as it is.'"
                  :data-testid="`course-chapter-stale-${index}`"
                  @click="emit('keep-chapter', index)"
                >
                  {{ fr ? 'À refaire' : 'To redo' }}
                </DsButton>
                <DsButton
                  v-if="canRetake"
                  size="xs"
                  variant="ghost"
                  color="neutral"
                  icon="i-heroicons-microphone"
                  :title="fr ? 'Réenregistrer ce chapitre' : 'Record this chapter again'"
                  :data-testid="`course-chapter-retake-${index}`"
                  @click="emit('retake-chapter', index); close()"
                />
                <DsButton
                  v-if="canEditChapters"
                  size="xs"
                  variant="ghost"
                  color="error"
                  icon="i-heroicons-trash"
                  :title="fr ? 'Supprimer le chapitre' : 'Delete the chapter'"
                  @click="emit('remove-chapter', index)"
                />
              </div>
              <DsButton
                v-if="canEditChapters"
                size="xs"
                variant="soft"
                color="neutral"
                icon="i-heroicons-plus"
                block
                @click="emit('add-chapter')"
              >
                {{ fr ? `Nouveau chapitre à ${format(shownTime)}` : `New chapter at ${format(shownTime)}` }}
              </DsButton>
            </div>
          </template>
        </DsPopover>
        <span
          v-if="status === 'waiting' || simBehind"
          class="flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400 ml-2 shrink-0"
          data-testid="course-waiting"
        >
          <Icon name="i-heroicons-arrow-path" class="size-3.5 animate-spin" />
          <span v-if="voiceLoading">{{ fr ? 'Chargement de la voix…' : 'Loading the voice…' }}</span>
          <span v-else>{{ fr ? 'Calcul de la simulation…' : 'Computing the simulation…' }}</span>
        </span>
      </div>

      <div class="flex items-center gap-1 shrink-0">
        <!-- Checkpoints: how many are passed, and a click to go to one -->
        <DsPopover v-if="checkpoints.length > 0 || canEditChapters">
          <DsButton
            size="xs" variant="ghost" color="neutral" icon="i-heroicons-flag" trailing-icon="i-heroicons-chevron-up-20-solid"
            :title="fr ? 'Points de contrôle réussis' : 'Checkpoints passed'" :aria-label="`${fr ? 'Points de contrôle réussis' : 'Checkpoints passed'} : ${passedCount}/${checkpoints.length}`"
            data-testid="course-checkpoints"
          >
            <span class="max-xl:hidden">{{ fr ? 'Points de contrôle' : 'Checkpoints' }}</span> ({{ passedCount }}/{{ checkpoints.length }})
          </DsButton>
          <template #content="{ close }">
            <div class="p-2 w-72 max-h-72 overflow-y-auto text-xs space-y-1">
              <p v-if="checkpoints.length === 0" class="text-gray-400 text-center py-2">
                {{ fr ? 'Ce cours n’a pas de point de contrôle.' : 'This course has no checkpoint.' }}
              </p>
              <div v-for="checkpoint in checkpoints" :key="checkpoint.id" class="flex items-center gap-1.5 px-1.5 py-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800">
                <button class="flex-1 min-w-0 flex items-center gap-1.5 text-left" :title="checkpoint.title" :data-testid="`course-checkpoint-go-${checkpoint.id}`" @click="emit('seek', checkpoint.t); close()">
                  <span class="font-mono text-sky-600 dark:text-sky-400 shrink-0">{{ format(checkpoint.t) }}</span>
                  <span class="flex-1 min-w-0 truncate">{{ checkpoint.title }}</span>
                  <DsTag v-if="checkpoint.state === 'passed'" color="success">{{ fr ? 'Validé' : 'Passed' }}</DsTag>
                  <DsTag v-else-if="checkpoint.state === 'skipped'" color="neutral">{{ fr ? 'Passé' : 'Skipped' }}</DsTag>
                </button>
                <DsButton
                  v-if="canEditChapters"
                  size="xs"
                  variant="ghost"
                  color="neutral"
                  icon="i-heroicons-pencil-square"
                  :title="fr ? 'Modifier' : 'Edit'"
                  @click="emit('edit-checkpoint', checkpoint.id); close()"
                />
              </div>
              <DsButton
                v-if="canEditChapters"
                size="xs"
                variant="soft"
                color="info"
                icon="i-heroicons-plus"
                block
                data-testid="course-add-checkpoint"
                @click="emit('add-checkpoint'); close()"
              >
                {{ fr ? `Point de contrôle à ${format(shownTime)}` : `Checkpoint at ${format(shownTime)}` }}
              </DsButton>
            </div>
          </template>
        </DsPopover>

        <!-- Attempts -->
        <DsPopover v-if="attempts.length > 0 && !watchOnly">
          <DsButton size="xs" variant="ghost" color="neutral" icon="i-heroicons-beaker" trailing-icon="i-heroicons-chevron-up-20-solid">
            {{ fr ? 'Essais' : 'Attempts' }} ({{ attempts.length }})
          </DsButton>
          <template #content="{ close }">
            <div class="p-2 w-72 max-h-72 overflow-y-auto text-xs space-y-1">
              <div
                v-for="attempt in attempts"
                :key="attempt.id"
                class="flex items-center gap-1.5 px-1.5 py-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                <button class="flex-1 min-w-0 text-left" @click="emit('open-attempt', attempt.id); close()">
                  <span class="font-mono text-amber-600 dark:text-amber-400">{{ format(attempt.t) }}</span>
                  <span class="text-gray-500 ml-1.5">{{ new Date(attempt.savedAt).toLocaleString(fr ? 'fr-FR' : 'en-US') }}</span>
                </button>
                <DsButton
                  size="xs"
                  variant="ghost"
                  color="neutral"
                  icon="i-heroicons-bookmark"
                  :title="fr ? 'Copier dans Mes créations' : 'Copy to My creations'"
                  @click="emit('keep-attempt', attempt.id)"
                />
                <DsButton
                  size="xs"
                  variant="ghost"
                  color="error"
                  icon="i-heroicons-trash"
                  :title="fr ? 'Supprimer l’essai' : 'Delete the attempt'"
                  @click="emit('remove-attempt', attempt.id)"
                />
              </div>
            </div>
          </template>
        </DsPopover>

        <!-- Comments of a published course -->
        <DsButton
          v-if="hasComments"
          size="xs"
          variant="ghost"
          color="neutral"
          icon="i-ri-chat-3-line"
          data-testid="course-comments"
          :aria-label="fr ? 'Commentaires' : 'Comments'"
          @click="emit('comments')"
        >
          <span class="max-sm:hidden">{{ fr ? 'Commentaires' : 'Comments' }}</span>
        </DsButton>

        <!-- Speed -->
        <DsMenu :items="rateItems">
          <DsButton size="xs" variant="ghost" color="neutral" :title="fr ? 'Vitesse de lecture' : 'Playback speed'">
            {{ rate }}×
          </DsButton>
        </DsMenu>

        <!-- The simulation is being computed up to this instant, to hand it over still running -->
        <span
          v-if="preparing"
          class="flex items-center gap-1 pl-2 rounded-md bg-amber-50 dark:bg-amber-950/40 text-[11px] text-amber-800 dark:text-amber-200"
          data-testid="course-preparing"
        >
          <Icon name="i-heroicons-arrow-path" class="size-3.5 animate-spin" />
          {{ fr ? 'Préparation de la simulation…' : 'Preparing the simulation…' }}
          <span class="font-mono tabular-nums">{{ Math.floor(prepareProgress * 100) }} %</span>
          <DsButton
            size="xs"
            variant="ghost"
            color="neutral"
            data-testid="course-take-control-now"
            :title="fr
              ? 'Recevoir le circuit et le programme tout de suite, et lancer la simulation soi-même'
              : 'Get the circuit and the program right away, and launch the simulation yourself'"
            @click="emit('take-control-now')"
          >
            {{ fr ? 'Sans attendre' : 'Do not wait' }}
          </DsButton>
          <DsButton
            size="xs"
            variant="ghost"
            color="neutral"
            icon="i-heroicons-x-mark"
            :title="fr ? 'Annuler' : 'Cancel'"
            @click="emit('cancel-take-control')"
          />
        </span>
        <DsButton
          v-else-if="!watchOnly"
          size="xs"
          variant="soft"
          :color="canTakeControl ? 'primary' : 'neutral'"
          icon="i-heroicons-hand-raised"
          data-testid="course-take-control"
          :title="canTakeControl
            ? (takeControlTitle ?? (fr ? 'Recevoir une copie du circuit et du programme à cet instant' : 'Get a copy of the circuit and the program at this instant'))
            : (fr ? 'Un compte est nécessaire pour reprendre la main' : 'An account is needed to take control')"
          @click="emit('take-control')"
        >
          {{ fr ? 'Reprendre la main' : 'Take control' }}
        </DsButton>

        <DsButton
          v-if="canFullscreen"
          size="xs"
          variant="ghost"
          color="neutral"
          icon="i-heroicons-arrows-pointing-out"
          :title="fr ? 'Plein écran' : 'Full screen'"
          data-testid="course-fullscreen"
          @click="emit('fullscreen')"
        />
        <DsButton
          size="xs"
          variant="ghost"
          color="neutral"
          icon="i-heroicons-x-mark"
          :title="fr ? 'Fermer le cours' : 'Close the course'"
          data-testid="course-close"
          @click="emit('close')"
        />
      </div>
    </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { placeMarks } from '~/lib/arduino/course/marks';
import type { DsMenuItem } from '~/utils/ds';
import { chapterIndexAt, PLAYBACK_RATES, type PlayerStatus } from '~/lib/arduino/course/player';
import type { StoredAttempt } from '~/lib/arduino/course/store';
import type { CourseChapter } from '~/lib/arduino/course/types';

const props = withDefaults(defineProps<{
  title: string;
  time: number;
  duration: number;
  status: PlayerStatus;
  rate: number;
  simBehind: boolean;
  /** The course is held until the voice of this instant arrives. */
  voiceLoading: boolean;
  chapters: CourseChapter[];
  attempts: Array<Pick<StoredAttempt, 'id' | 't' | 'savedAt'>>;
  canEditChapters: boolean;
  /** Its chapters can be recorded again one by one. */
  canRetake: boolean;
  /** Small screen: the course is watched, the workshop is not handed over. */
  watchOnly: boolean;
  canTakeControl: boolean;
  /** Control was asked for and the simulation is still being computed up to that instant (0 to 1). */
  preparing: boolean;
  prepareProgress: number;
  /** The viewer took control and works on their own copy. */
  trying: boolean;
  tryAt: number;
  locale: 'fr' | 'en';
  /** Where playback stops until the learner acts, and where they stand on each. */
  checkpoints: Array<{ id: string; t: number; title: string; state: 'open' | 'passed' | 'skipped' }>;
  /** End of the free part of a premium course, or null. */
  previewUntil: number | null;
  /** A course of the school has comments; a recording kept in this browser has none. */
  hasComments: boolean;
  /** What taking control gives, when it is not a circuit and a program. */
  takeControlTitle?: string;
  /** The workshop runs a simulation (the Arduino one). */
  simulates?: boolean;
}>(), { simulates: true, takeControlTitle: undefined });

const emit = defineEmits<{
  'toggle': [];
  'seek': [time: number];
  'skip': [direction: 1 | -1];
  'rate': [rate: number];
  'take-control': [];
  'take-control-now': [];
  'cancel-take-control': [];
  'return': [];
  'open-attempt': [id: string];
  'remove-attempt': [id: string];
  'keep-attempt': [id: string];
  'keep-current': [];
  'add-chapter': [];
  'rename-chapter': [index: number, title: string];
  'remove-chapter': [index: number];
  'retake-chapter': [index: number];
  'keep-chapter': [index: number];
  'add-checkpoint': [];
  'edit-checkpoint': [id: string];
  'comments': [];
  'fullscreen': [];
  'close': [];
}>();

const fr = computed(() => props.locale === 'fr');
const trackRef = ref<HTMLElement | null>(null);
/** Not on an iPhone, where only a video can fill the screen. */
const canFullscreen = document.fullscreenEnabled === true;
const scrubbing = ref(false);
const scrubTime = ref(0);

/** While the viewer drags along the bar, the bar follows the pointer; the course jumps on release. */
const shownTime = computed(() => (scrubbing.value ? scrubTime.value : props.time));
const currentChapterIndex = computed(() => chapterIndexAt(props.chapters, shownTime.value));
const currentChapter = computed(() => props.chapters[currentChapterIndex.value] ?? null);

const passedCount = computed(() => props.checkpoints.filter(checkpoint => checkpoint.state === 'passed').length);

const rateItems = computed<DsMenuItem[][]>(() => [
  PLAYBACK_RATES.map(value => ({
    label: `${value}×`,
    icon: value === props.rate ? 'i-heroicons-check' : undefined,
    onSelect: () => emit('rate', value),
  })),
]);

// The bar comes when the viewer does something, and goes once they only watch.
const IDLE_MS = 2500;
const barRef = ref<HTMLElement | null>(null);
const active = ref(true);
/** The mouse, or the keyboard, is on the bar. */
const onBar = () => !!barRef.value?.matches(':hover, :focus-within:has(:focus-visible)') || !!barRef.value?.querySelector('[data-state="open"]');
const shown = computed(() => active.value || scrubbing.value || props.preparing || props.status !== 'playing');

const { start: hideLater } = useTimeoutFn(() => {
  if (onBar()) hideLater();
  else active.value = false;
}, IDLE_MS);
function show() {
  active.value = true;
  hideLater();
}
watch(() => [props.status, props.trying, scrubbing.value], show);

/** This button comes where “Take control” was: the second click of a double click is not for it. */
let triedAt = -Infinity;
watch(() => props.trying, (trying) => { if (trying) triedAt = performance.now(); });
function back() {
  if (performance.now() - triedAt > 500) emit('return');
}

let lastPlace = '';
useEventListener(window, 'pointermove', (event: PointerEvent) => {
  // The browser also says so when it is the page that moved under a still mouse.
  const place = `${event.screenX},${event.screenY}`;
  if (place === lastPlace) return;
  lastPlace = place;
  show();
}, { capture: true, passive: true });
useEventListener(window, 'keydown', show, { capture: true });
/** A finger gives no sign before it touches: the first touch only brings the bar. */
let bringing = false;
useEventListener(window, 'pointerdown', (event: PointerEvent) => {
  bringing = event.pointerType === 'touch' && !shown.value && !props.trying;
  show();
}, { capture: true, passive: true });
useEventListener(window, 'click', (event: MouseEvent) => {
  if (bringing && (event.target as Element | null)?.closest('[data-testid="course-watch-shield"]')) event.stopPropagation();
  bringing = false;
}, { capture: true });

function percent(t: number): number {
  if (props.duration <= 0) return 0;
  return Math.min(100, Math.max(0, (t / props.duration) * 100));
}

/** The attempts made at a checkpoint have its instant, or a few milliseconds more: they share its mark. */
const isAt = (attempt: { t: number }, t: number) => Math.abs(attempt.t - t) < 1000;
const attemptsAt = (t: number) => (props.watchOnly ? [] : props.attempts.filter(attempt => isAt(attempt, t)));
/** The other attempts have a mark of their own, clear of the checkpoints and of one another. */
const { width: trackWidth } = useElementSize(trackRef);
const attemptMarks = computed(() => {
  if (props.watchOnly) return [];
  const own = props.attempts.filter(attempt => !props.checkpoints.some(checkpoint => isAt(attempt, checkpoint.t)));
  const at = (t: number) => percent(t) / 100 * trackWidth.value;
  const places = placeMarks(own.map(attempt => at(attempt.t)), props.checkpoints.map(checkpoint => at(checkpoint.t)), trackWidth.value, 18);
  return own.map((attempt, i) => ({ id: attempt.id, t: attempt.t, left: trackWidth.value > 0 ? `${places[i]}px` : `${percent(attempt.t)}%` }));
});

function format(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function timeAt(clientX: number): number {
  const rect = trackRef.value?.getBoundingClientRect();
  if (!rect || rect.width === 0) return 0;
  return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)) * props.duration;
}

function startScrub(event: PointerEvent) {
  if (event.button !== 0) return;
  scrubbing.value = true;
  scrubTime.value = timeAt(event.clientX);
  const move = (ev: PointerEvent) => {
    scrubTime.value = timeAt(ev.clientX);
  };
  const up = (ev: PointerEvent) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
    scrubbing.value = false;
    if (ev.type === 'pointerup') emit('seek', timeAt(ev.clientX));
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
}
</script>

<style scoped>
/* On a phone the buttons are pressed with a finger. */
.touch-row :deep(button) {
  min-width: 2.5rem;
  height: 2.5rem;
}
</style>
