<template>
  <div class="flex flex-col w-full h-full bg-default max-lg:border-t border-default overflow-hidden">
    <!-- Tab Header -->
    <div class="flex items-center justify-between gap-2 h-11 px-1.5 shrink-0 text-xs">
      <div class="flex items-center gap-0.5 p-0.5 rounded-pill bg-elevated">
        <button
          class="h-7 px-3 rounded-pill font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors outline-none focus-visible:ring-3 focus-visible:ring-primary/35"
          :class="activeTab === 'problems'
            ? 'bg-inverted text-inverted'
            : 'text-muted hover:text-default'"
          @click="show('problems')"
        >
          <Icon name="i-heroicons-exclamation-triangle" class="size-3.5" />
          <span>{{ locale === 'fr' ? 'Problèmes' : 'Problems' }}</span>
          <span
            v-if="errorCount > 0"
            class="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300"
          >{{ errorCount }}</span>
          <span
            v-if="warningCount > 0"
            class="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300"
          >{{ warningCount }}</span>
        </button>

        <button
          class="h-7 px-3 rounded-pill font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors outline-none focus-visible:ring-3 focus-visible:ring-primary/35"
          :class="activeTab === 'serial'
            ? 'bg-inverted text-inverted'
            : 'text-muted hover:text-default'"
          @click="show('serial')"
        >
          <Icon name="i-ph-terminal-window-duotone" class="size-3.5" />
          <span>{{ locale === 'fr' ? (showsVars ? 'Moniteur' : 'Moniteur série') : (showsVars ? 'Monitor' : 'Serial Monitor') }}</span>
        </button>

        <button
          v-if="showsVars" data-testid="tab-vars"
          class="h-7 px-3 rounded-pill font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors outline-none focus-visible:ring-3 focus-visible:ring-primary/35"
          :class="activeTab === 'vars'
            ? 'bg-inverted text-inverted'
            : 'text-muted hover:text-default'"
          @click="show('vars')"
        >
          <Icon name="i-ri-braces-line" class="size-3.5" />
          <span>Variables</span>
        </button>
      </div>

      <!-- Tab-specific quick controls -->
      <div v-if="activeTab === 'serial' && !folded" class="ml-auto flex items-center gap-0.5 min-w-0">
        <span v-if="serialLines.length > 0 && !showsVars" class="max-xl:hidden truncate text-muted">{{ baudRate }} baud</span>
        <label class="flex items-center gap-1 px-1 text-muted cursor-pointer">
          <input :checked="desk.auto" type="checkbox" class="accent-primary" :disabled="replaying" data-testid="serial-auto" @change="setAuto(($event.target as HTMLInputElement).checked)">
          <span :class="{ 'sr-only': showsVars }">{{ locale === 'fr' ? 'Défilement' : 'Autoscroll' }}</span>
        </label>
        <DsButton size="sm" variant="ghost" color="neutral" icon="i-heroicons-clipboard" :title="locale === 'fr' ? 'Copier' : 'Copy'" @click="copySerial" />
        <DsButton size="sm" variant="ghost" color="neutral" icon="i-heroicons-trash" :disabled="replaying" :title="locale === 'fr' ? 'Effacer' : 'Clear'" @click="emit('clear-serial')" />
      </div>
      <div v-else-if="activeTab === 'problems' && compileInfo?.flash.used && !folded && !showsVars" class="ml-auto truncate text-[11px] font-mono text-muted">
        Flash: {{ compileInfo.flash.used }}/{{ compileInfo.flash.max }} B · RAM: {{ compileInfo.ram.used }}/{{ compileInfo.ram.max }} B
        <span v-if="compileInfo.cached" class="ml-1 text-emerald-600 dark:text-emerald-400">(cache)</span>
      </div>
      <workshop-fold class="max-lg:hidden" :model-value="folded" :what="locale === 'fr' ? 'Problèmes et moniteur' : 'Problems and monitor'" @update:model-value="emit('update:folded', $event)" />
    </div>

    <!-- Problems Body -->
    <div v-if="activeTab === 'problems'" v-show="!folded" ref="problemsRef" data-testid="problems-list" class="flex-1 overflow-y-auto p-2 text-xs space-y-1.5" @scroll.passive="onProblemsScroll">
      <div v-if="problems.length === 0" class="h-full flex items-center justify-center text-gray-400">
        {{ locale === 'fr' ? 'Aucun problème détecté.' : 'No problems detected.' }}
      </div>
      <div
        v-for="item in problems"
        :key="item.id"
        class="flex items-start justify-between gap-2 p-2 rounded-md border cursor-pointer transition-colors"
        :class="item.severity === 'error'
          ? 'bg-red-50/70 dark:bg-red-950/30 border-red-200 dark:border-red-900 hover:bg-red-100/70 dark:hover:bg-red-950/50'
          : 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900 hover:bg-amber-100/70 dark:hover:bg-amber-950/50'"
        @click="handleProblemClick(item)"
      >
        <div class="flex items-start gap-2 min-w-0">
          <Icon
            :name="item.severity === 'error' ? 'i-heroicons-x-circle' : 'i-heroicons-exclamation-triangle'"
            class="size-4 shrink-0 mt-0.5"
            :class="item.severity === 'error' ? 'text-red-600' : 'text-amber-600'"
          />
          <div class="min-w-0">
            <p class="font-medium text-gray-800 dark:text-gray-100">
              <span v-if="item.line" class="font-mono text-[11px] mr-1.5 px-1 py-0.5 rounded bg-black/10 dark:bg-white/10">
                L{{ item.line }}
              </span>
              {{ item.message }}
            </p>
            <p
              v-if="item.rawMessage && desk.raw.includes(item.id)"
              class="mt-1 font-mono text-[11px] text-gray-600 dark:text-gray-400 break-all"
            >
              {{ item.rawMessage }}
            </p>
          </div>
        </div>
        <button
          v-if="tutor"
          class="ml-auto shrink-0 text-[11px] font-semibold underline text-primary cursor-pointer"
          data-testid="problem-explain"
          @click.stop="emit('explain', item)"
        >
          {{ $t('tutor.explain') }}
        </button>
        <button
          v-if="item.rawMessage"
          class="shrink-0 text-[11px] underline text-gray-500 hover:text-gray-800 dark:hover:text-gray-200 cursor-pointer"
          @click.stop="toggleRaw(item.id)"
        >
          {{ desk.raw.includes(item.id)
            ? (locale === 'fr' ? 'Masquer brut' : 'Hide raw')
            : (locale === 'fr' ? 'Message brut' : 'Raw error') }}
        </button>
      </div>
    </div>

    <arduino-variables-list v-else-if="activeTab === 'vars'" v-show="!folded" :trace="trace" :vars="vars" :locale="locale" />

    <!-- Serial Monitor Body -->
    <div v-else v-show="!folded" class="flex-1 flex flex-col min-h-0">
      <div
        ref="serialContainerRef"
        data-testid="serial-output"
        class="flex-1 overflow-y-auto mx-1.5 rounded-2xl px-3 py-2 font-mono text-xs bg-slate-950 text-emerald-300 whitespace-pre-wrap break-all leading-relaxed"
        @scroll.passive="onSerialScroll"
      >
        <template v-if="serialLines.length === 0">
          <span class="text-slate-500 italic">
            {{ locale === 'fr' ? 'En attente de données Serial...' : 'Waiting for Serial output...' }}
          </span>
        </template>
        <template v-else>{{ serialText }}</template>
      </div>

      <!-- Serial Send Bar -->
      <form class="flex items-center gap-1.5 p-1.5 shrink-0" @submit.prevent="sendInput">
        <DsInput
          :model-value="desk.input"
          size="xs"
          class="flex-1 font-mono"
          :disabled="!isRunning && !replaying"
          :readonly="replaying"
          data-testid="serial-input"
          :placeholder="locale === 'fr' ? 'Envoyer vers Serial...' : 'Send to Serial...'"
          @update:model-value="emit('desk', { input: String($event ?? '') })"
        />
        <select
          :value="desk.ending"
          :disabled="replaying"
          data-testid="serial-ending"
          class="max-w-32 h-7 text-xs px-2 rounded-lg border border-field bg-default"
          @change="emit('desk', { ending: ($event.target as HTMLSelectElement).value as CourseDesk['ending'] })"
        >
          <option value="none">{{ locale === 'fr' ? 'Aucune fin' : 'No line ending' }}</option>
          <option value="nl">{{ locale === 'fr' ? 'Nouvelle ligne (\\n)' : 'Newline (\\n)' }}</option>
          <option value="cr">{{ locale === 'fr' ? 'Retour chariot (\\r)' : 'Carriage return (\\r)' }}</option>
          <option value="both">{{ locale === 'fr' ? 'Les deux (\\r\\n)' : 'Both NL & CR' }}</option>
        </select>
        <DsButton size="xs" type="submit" :disabled="!isRunning || replaying">
          {{ locale === 'fr' ? 'Envoyer' : 'Send' }}
        </DsButton>
      </form>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { ProblemItem, SimTrace, TraceVar } from '~/types/arduino';
import type { CourseDesk, CourseTab } from '~/lib/arduino/course/types';

const props = defineProps<{
  activeTab: CourseTab;
  problems: ProblemItem[];
  serialLines: string[];
  baudRate: number;
  isRunning: boolean;
  compileInfo?: { flash: { used: number; max: number }; ram: { used: number; max: number }; cached: boolean } | null;
  locale: 'fr' | 'en';
  /** What is typed, ticked and scrolled here. */
  desk: CourseDesk;
  /** A course is watched: the panel shows how the instructor has it. */
  replaying?: boolean;
  /** Only the tabs are shown. */
  folded?: boolean;
  /** The tutor can explain a problem. */
  tutor?: boolean;
  /** The program is run line by line: where it is, and what its variables hold. */
  trace?: SimTrace;
  vars?: Record<string, TraceVar>;
}>();

const emit = defineEmits<{
  'update:activeTab': [tab: CourseTab];
  'update:folded': [folded: boolean];
  'jump-to-line': [line: number, column?: number];
  'send-serial': [text: string];
  'clear-serial': [];
  'explain': [item: ProblemItem];
  'desk': [changes: Partial<CourseDesk>];
}>();

const toast = useToast();
/** The variables are only known when the program is run line by line. */
const showsVars = computed(() => props.trace !== undefined || props.activeTab === 'vars');
const serialContainerRef = ref<HTMLElement | null>(null);
const problemsRef = ref<HTMLElement | null>(null);

const errorCount = computed(() => props.problems.filter(p => p.severity === 'error').length);
const warningCount = computed(() => props.problems.filter(p => p.severity === 'warning').length);
const serialText = computed(() => props.serialLines.join(''));

// The scroll of the monitor is kept in lines: the end of the text moves while the program prints.
const AT_END = -1;
/** What this panel last said of its own scrolls: only what comes from elsewhere has to be applied. */
let saidOut = props.desk.out;
let saidProblems = props.desk.problems;

const lineHeight = (el: HTMLElement) => Number.parseFloat(getComputedStyle(el).lineHeight) || 20;

function placeOf(el: HTMLElement, auto: boolean): number {
  if (auto && el.scrollHeight - el.scrollTop - el.clientHeight < 4) return AT_END;
  return Math.round(el.scrollTop / lineHeight(el) * 10) / 10;
}

function placeSerial() {
  const el = serialContainerRef.value;
  if (!el) return;
  saidOut = props.desk.out;
  el.scrollTop = saidOut === AT_END ? el.scrollHeight : saidOut * lineHeight(el);
}

function onSerialScroll() {
  const el = serialContainerRef.value;
  // Folded, the panel has no height and says nothing of where it was.
  if (!el || props.replaying || el.clientHeight === 0) return;
  const out = placeOf(el, props.desk.auto);
  if (out === saidOut) return;
  saidOut = out;
  emit('desk', { out });
}

function onProblemsScroll() {
  const el = problemsRef.value;
  if (!el || props.replaying || el.clientHeight === 0) return;
  saidProblems = Math.round(el.scrollTop);
  if (saidProblems !== props.desk.problems) emit('desk', { problems: saidProblems });
}

function setAuto(auto: boolean) {
  const el = serialContainerRef.value;
  saidOut = el ? placeOf(el, auto) : props.desk.out;
  emit('desk', { auto, out: saidOut });
}

// New text: the monitor follows it, unless the instructor of the course had scrolled away.
watch(serialText, () => {
  const el = serialContainerRef.value;
  if (!el || !props.desk.auto) return;
  if (props.replaying && props.desk.out !== AT_END) placeSerial();
  else el.scrollTop = el.scrollHeight;
}, { flush: 'post' });
watch(() => props.desk.out, (out) => { if (out !== saidOut) placeSerial(); }, { flush: 'post' });
watch(() => props.desk.problems, (top) => {
  if (top === saidProblems) return;
  saidProblems = top;
  if (problemsRef.value) problemsRef.value.scrollTop = top;
}, { flush: 'post' });
// Shown again, or for the first time: a new list starts at its top.
watch(serialContainerRef, (el) => { if (el) placeSerial(); }, { flush: 'post' });
watch(problemsRef, (el) => { if (el) el.scrollTop = props.desk.problems; }, { flush: 'post' });

function show(tab: CourseTab) {
  emit('update:activeTab', tab);
  if (props.folded) emit('update:folded', false);
}

function toggleRaw(id: string) {
  const { raw } = props.desk;
  emit('desk', { raw: raw.includes(id) ? raw.filter(open => open !== id) : [...raw, id] });
}

function handleProblemClick(item: ProblemItem) {
  if (item.line) {
    emit('jump-to-line', item.line, item.column ?? 1);
  }
}

function sendInput() {
  if (!props.isRunning || props.replaying) return;
  const lineEnding = props.desk.ending;
  const suffix =
    lineEnding === 'nl' ? '\n'
    : lineEnding === 'cr' ? '\r'
    : lineEnding === 'both' ? '\r\n'
    : '';
  emit('send-serial', props.desk.input + suffix);
  emit('desk', { input: '' });
}

async function copySerial() {
  try {
    await navigator.clipboard.writeText(serialText.value);
    toast.add({
      title: props.locale === 'fr' ? 'Copié' : 'Copied',
      color: 'success',
    });
  } catch {
    // ignore clipboard failures
  }
}
</script>
