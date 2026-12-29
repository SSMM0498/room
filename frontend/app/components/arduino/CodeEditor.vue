<template>
  <div class="arduino-editor flex flex-col w-full h-full overflow-hidden bg-default">
    <!-- Tab & Editor Controls Bar -->
    <nav class="flex items-center justify-between px-2 pb-1 max-lg:pt-1 border-b border-default text-xs shrink-0">
      <div class="flex items-center gap-2">
        <div class="flex items-center gap-1.5 h-7 px-3 rounded-pill bg-elevated font-semibold">
          <Icon name="i-vscode-icons:file-type-arduino" class="size-4" />
          <span>sketch.ino</span>
          <span v-if="saving" class="text-[10px] text-primary animate-pulse">●</span>
        </div>
        <span class="text-[11px] text-gray-500 font-mono hidden sm:inline">
          {{ (byteLength / 1024).toFixed(1) }} / 100 Ko
        </span>
      </div>

      <div class="flex items-center gap-1.5">
        <DsButton
          size="xs"
          variant="ghost"
          color="neutral"
          icon="i-heroicons-magnifying-glass"
          :title="locale === 'fr' ? 'Rechercher (Ctrl/Cmd+F)' : 'Find (Ctrl/Cmd+F)'"
          @click="openFind"
        />
        <div class="flex items-center rounded-pill bg-elevated">
          <DsButton size="xs" variant="ghost" color="neutral" @click="changeFontSize(-1)">A-</DsButton>
          <span class="font-mono text-[11px] px-1">{{ fontSize }}</span>
          <DsButton size="xs" variant="ghost" color="neutral" @click="changeFontSize(1)">A+</DsButton>
        </div>
        <DsButton
          size="xs"
          variant="soft"
          color="neutral"
          icon="i-heroicons-arrow-down-tray"
          :title="locale === 'fr' ? 'Télécharger sketch.ino' : 'Download sketch.ino'"
          @click="downloadIno"
        >
          .ino
        </DsButton>
      </div>
    </nav>

    <!-- Monaco Editor -->
    <div class="flex-1 min-h-0 relative">
      <Editor
        v-model:value="localCode"
        language="cpp"
        :theme="theme"
        :options="editorOptions"
        class="monaco w-full h-full"
        :class="{ 'arduino-editor-replay': readOnly }"
        @mount="handleMount"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import Editor from '@guolao/vue-monaco-editor';
import type * as monaco from 'monaco-editor';
import type { ProblemItem, SimTrace } from '~/types/arduino';
import type { CourseFind, CoursePeer } from '~/lib/arduino/course/types';
import { peerColourIndex } from '~/lib/arduino/live/colours';

const props = defineProps<{
  modelValue: string;
  problems: ProblemItem[];
  saving?: boolean;
  locale: 'fr' | 'en';
  fontSize: number;
  /** Lines whose block is folded. */
  folds: number[];
  /** A course is being replayed: the viewer cannot type, and the instructor's caret is drawn. */
  readOnly?: boolean;
  /** The program is run line by line: it cannot change meanwhile, or the lines would no longer be the right ones. */
  locked?: boolean;
  /** The line it is at: stopped before it, or executing it. */
  trace?: SimTrace;
}>();

const emit = defineEmits<{
  'update:modelValue': [value: string];
  'run-shortcut': [];
  /** The selection changed: anchor and head, as offsets in the text. */
  'selection': [anchor: number, head: number];
  /** The last change of the text was undone, or done again. */
  'history': [action: 'undo' | 'redo'];
  /** The size of the letters. */
  'update:fontSize': [size: number];
  /** The search box: what is searched for, or null when it is closed. */
  'find': [find: CourseFind | null];
  /** The lines whose block is folded. */
  'folds': [lines: number[]];
  /** The first visible line changed. */
  'top-line': [line: number];
}>();

const colorMode = useColorMode();
// shallowRef: a deep ref would wrap Monaco in Vue proxies, which freezes the page when markers are set.
const editorRef = shallowRef<monaco.editor.IStandaloneCodeEditor | null>(null);
const monacoRef = shallowRef<typeof monaco | null>(null);

const theme = computed(() => (colorMode.value === 'dark' ? 'vs-dark' : 'vs-light'));

const localCode = computed({
  get: () => props.modelValue,
  set: (v: string) => emit('update:modelValue', v),
});

const byteLength = computed(() => new TextEncoder().encode(props.modelValue).length);

const editorOptions = computed<monaco.editor.IStandaloneEditorConstructionOptions>(() => ({
  minimap: { enabled: false },
  automaticLayout: true,
  tabSize: 2,
  insertSpaces: true,
  autoClosingBrackets: 'always',
  autoClosingQuotes: 'always',
  lineNumbers: 'on',
  fontSize: props.fontSize,
  scrollBeyondLastLine: false,
  wordWrap: 'on',
  readOnly: props.readOnly === true || props.locked === true,
  readOnlyMessage: { value: props.locale === 'fr' ? 'Arrêtez la simulation pour modifier le programme.' : 'Stop the simulation to change the program.' },
  // The arrow of the line in progress goes there.
  lineDecorationsWidth: 18,
  domReadOnly: props.readOnly === true,
}));

const ARDUINO_COMPLETIONS: Array<{ label: string; detail: string; doc: string; insertText: string }> = [
  { label: 'pinMode', detail: 'void pinMode(uint8_t pin, uint8_t mode)', doc: 'Configure une broche en INPUT, OUTPUT ou INPUT_PULLUP.', insertText: 'pinMode(${1:13}, ${2:OUTPUT});' },
  { label: 'digitalWrite', detail: 'void digitalWrite(uint8_t pin, uint8_t val)', doc: 'Écrit HIGH ou LOW sur une broche numérique.', insertText: 'digitalWrite(${1:13}, ${2:HIGH});' },
  { label: 'digitalRead', detail: 'int digitalRead(uint8_t pin)', doc: 'Lit l’état HIGH ou LOW d’une broche numérique.', insertText: 'digitalRead(${1:2})' },
  { label: 'analogRead', detail: 'int analogRead(uint8_t pin)', doc: 'Lit une tension analogique (0..1023) sur A0..A5.', insertText: 'analogRead(${1:A0})' },
  { label: 'analogWrite', detail: 'void analogWrite(uint8_t pin, int val)', doc: 'Génère un signal PWM (0..255) sur 3, 5, 6, 9, 10, 11.', insertText: 'analogWrite(${1:9}, ${2:128});' },
  { label: 'delay', detail: 'void delay(unsigned long ms)', doc: 'Met le programme en pause pendant ms millisecondes.', insertText: 'delay(${1:500});' },
  { label: 'delayMicroseconds', detail: 'void delayMicroseconds(unsigned int us)', doc: 'Pause précise en microsecondes.', insertText: 'delayMicroseconds(${1:10});' },
  { label: 'millis', detail: 'unsigned long millis()', doc: 'Temps écoulé depuis le démarrage en millisecondes.', insertText: 'millis()' },
  { label: 'micros', detail: 'unsigned long micros()', doc: 'Temps écoulé depuis le démarrage en microsecondes.', insertText: 'micros()' },
  { label: 'tone', detail: 'void tone(uint8_t pin, unsigned int freq, unsigned long dur)', doc: 'Produit une note (Hz) sur une broche pour un buzzer.', insertText: 'tone(${1:8}, ${2:440}, ${3:500});' },
  { label: 'noTone', detail: 'void noTone(uint8_t pin)', doc: 'Arrête le son généré par tone().', insertText: 'noTone(${1:8});' },
  { label: 'pulseIn', detail: 'unsigned long pulseIn(uint8_t pin, uint8_t state)', doc: 'Mesure la durée d’une impulsion en microsecondes.', insertText: 'pulseIn(${1:6}, HIGH)' },
  { label: 'attachInterrupt', detail: 'void attachInterrupt(uint8_t intPin, void (*ISR)(), int mode)', doc: 'Attache une fonction à un front sur la broche 2 ou 3.', insertText: 'attachInterrupt(digitalPinToInterrupt(${1:2}), ${2:onChange}, ${3:FALLING});' },
  { label: 'digitalPinToInterrupt', detail: 'int digitalPinToInterrupt(uint8_t pin)', doc: 'Convertit un numéro de broche (2 ou 3) en interruption.', insertText: 'digitalPinToInterrupt(${1:2})' },
  { label: 'Serial.begin', detail: 'void Serial.begin(unsigned long baud)', doc: 'Initialise la liaison série à la vitesse donnée.', insertText: 'Serial.begin(${1:9600});' },
  { label: 'Serial.print', detail: 'size_t Serial.print(val)', doc: 'Envoie une valeur sur le moniteur série.', insertText: 'Serial.print(${1:"hello"});' },
  { label: 'Serial.println', detail: 'size_t Serial.println(val)', doc: 'Envoie une valeur suivie d’un saut de ligne.', insertText: 'Serial.println(${1:val});' },
  { label: 'Serial.available', detail: 'int Serial.available()', doc: 'Nombre d’octets disponibles en lecture série.', insertText: 'Serial.available()' },
  { label: 'Serial.read', detail: 'int Serial.read()', doc: 'Lit le prochain octet reçu sur le port série.', insertText: 'Serial.read()' },
  { label: 'map', detail: 'long map(x, in_min, in_max, out_min, out_max)', doc: 'Convertit proportionnellement une plage vers une autre.', insertText: 'map(${1:val}, 0, 1023, 0, 180)' },
  { label: 'constrain', detail: 'T constrain(x, a, b)', doc: 'Borne une valeur entre a et b.', insertText: 'constrain(${1:x}, ${2:0}, ${3:255})' },
  { label: 'Servo', detail: 'class Servo (#include <Servo.h>)', doc: 'Pilote un servomoteur SG90 via attach/write.', insertText: 'Servo ${1:myservo};' },
  { label: 'LiquidCrystal_I2C', detail: 'class LiquidCrystal_I2C(addr, cols, rows)', doc: 'Pilote un écran LCD 16×2 sur I2C.', insertText: 'LiquidCrystal_I2C ${1:lcd}(0x27, 16, 2);' },
  { label: 'EEPROM.read', detail: 'uint8_t EEPROM.read(int address)', doc: 'Lit un octet en EEPROM (0..1023).', insertText: 'EEPROM.read(${1:0})' },
  { label: 'EEPROM.write', detail: 'void EEPROM.write(int address, uint8_t value)', doc: 'Écrit un octet en EEPROM.', insertText: 'EEPROM.write(${1:0}, ${2:val});' },
  { label: 'HIGH', detail: 'constant 1 (5V)', doc: 'Niveau logique haut.', insertText: 'HIGH' },
  { label: 'LOW', detail: 'constant 0 (0V)', doc: 'Niveau logique bas.', insertText: 'LOW' },
  { label: 'INPUT', detail: 'pin mode', doc: 'Broche en entrée.', insertText: 'INPUT' },
  { label: 'OUTPUT', detail: 'pin mode', doc: 'Broche en sortie.', insertText: 'OUTPUT' },
  { label: 'INPUT_PULLUP', detail: 'pin mode', doc: 'Entrée avec résistance de rappel interne.', insertText: 'INPUT_PULLUP' },
];

let completionDisposable: monaco.IDisposable | null = null;

function handleMount(editor: monaco.editor.IStandaloneCodeEditor, monacoInstance?: typeof monaco) {
  editorRef.value = editor;
  // @guolao/vue-monaco-editor attaches window.monaco when mount runs
  const m = monacoInstance || (window as unknown as { monaco?: typeof monaco }).monaco || null;
  monacoRef.value = m;
  watchEditorForCourses(editor);
  watchFind();
  showFind(wantedFind);
  showFolds(props.folds);
  editor.onDidChangeModel(() => { void applyFolds(); });

  if (m) {
    // Ctrl/Cmd + Enter runs the simulator
    editor.addCommand(m.KeyMod.CtrlCmd | m.KeyCode.Enter, () => {
      emit('run-shortcut');
    });

    // Register static Arduino C++ completion once
    if (!completionDisposable) {
      completionDisposable = m.languages.registerCompletionItemProvider('cpp', {
        provideCompletionItems: (model, position) => {
          const word = model.getWordUntilPosition(position);
          const range = {
            startLineNumber: position.lineNumber,
            endLineNumber: position.lineNumber,
            startColumn: word.startColumn,
            endColumn: word.endColumn,
          };
          return {
            suggestions: ARDUINO_COMPLETIONS.map(item => ({
              label: item.label,
              kind: m.languages.CompletionItemKind.Function,
              detail: item.detail,
              documentation: item.doc,
              insertText: item.insertText,
              insertTextRules: m.languages.CompletionItemInsertTextRule.InsertAsSnippet,
              range,
            })),
          };
        },
      });
    }
  }

  applyProblemMarkers();
  showTrace();
}

function applyProblemMarkers() {
  const m = monacoRef.value;
  const ed = editorRef.value;
  if (!m || !ed) return;
  const model = ed.getModel();
  if (!model) return;

  const markers: monaco.editor.IMarkerData[] = props.problems
    .filter(p => p.source === 'compiler' && typeof p.line === 'number')
    .map((p) => {
      const line = Math.max(1, Math.min(model.getLineCount(), p.line ?? 1));
      const endColumn = model.getLineMaxColumn(line);
      // A problem reported at the end of its line (a missing semicolon) would
      // underline nothing: underline the whole statement instead.
      const startColumn = (p.column ?? 1) >= endColumn
        ? Math.max(1, model.getLineFirstNonWhitespaceColumn(line))
        : Math.max(1, p.column ?? 1);
      return {
        severity: p.severity === 'error' ? m.MarkerSeverity.Error : m.MarkerSeverity.Warning,
        message: p.message,
        startLineNumber: line,
        startColumn,
        endLineNumber: line,
        endColumn,
      };
    });

  m.editor.setModelMarkers(model, 'arduino-compiler', markers);
}

watch(() => props.problems, () => {
  applyProblemMarkers();
}, { deep: true });

let traceLine: monaco.editor.IEditorDecorationsCollection | null = null;

/** Marks the line the program is at, and brings it into view. */
function showTrace() {
  const ed = editorRef.value;
  const m = monacoRef.value;
  const model = ed?.getModel();
  if (!ed || !m || !model) return;
  const { line = 0, held = false } = props.trace ?? {};
  if (line < 1 || line > model.getLineCount()) {
    traceLine?.clear();
    return;
  }
  traceLine ??= ed.createDecorationsCollection();
  traceLine.set([{
    range: new m.Range(line, 1, line, 1),
    options: { isWholeLine: true, className: held ? 'arduino-trace-line' : 'arduino-trace-line arduino-trace-running', linesDecorationsClassName: 'arduino-trace-arrow' },
  }]);
  ed.revealLineInCenterIfOutsideViewport(line);
}
watch(() => [props.trace?.line, props.trace?.held, props.fontSize], showTrace, { flush: 'post' });

function changeFontSize(delta: number) {
  emit('update:fontSize', Math.min(22, Math.max(10, props.fontSize + delta)));
}

function openFind() {
  editorRef.value?.trigger('toolbar', 'actions.find', null);
}

function downloadIno() {
  const blob = new Blob([props.modelValue], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'sketch.ino';
  a.click();
  URL.revokeObjectURL(url);
}

// ---- Course recording and replay

let replayCaret: monaco.editor.IEditorDecorationsCollection | null = null;
let lastTopLine = 0;
/** Replay: the line last put at the top. */
let shownTop = 0;

function watchEditorForCourses(ed: monaco.editor.IStandaloneCodeEditor) {
  // The line in progress stays in view when the panel becomes smaller.
  ed.onDidLayoutChange(() => { if (props.trace?.held) ed.revealLineInCenterIfOutsideViewport(props.trace.line); });
  ed.onDidChangeModelContent((event) => {
    if (event.isUndoing) emit('history', 'undo');
    else if (event.isRedoing) emit('history', 'redo');
  });
  ed.onDidChangeCursorSelection((event) => {
    const model = ed.getModel();
    if (!model || props.readOnly) return;
    const selection = event.selection;
    emit(
      'selection',
      model.getOffsetAt({ lineNumber: selection.selectionStartLineNumber, column: selection.selectionStartColumn }),
      model.getOffsetAt({ lineNumber: selection.positionLineNumber, column: selection.positionColumn }),
    );
  });
  ed.onDidScrollChange(() => {
    if (props.readOnly) return;
    const line = ed.getVisibleRanges()[0]?.startLineNumber ?? 1;
    if (line === lastTopLine) return;
    lastTopLine = line;
    emit('top-line', line);
  });
}

/** What is used of Monaco's search box, which has no public API to be read or set. */
interface FindState { searchString: string; isRevealed: boolean; isRegex: boolean; wholeWord: boolean; matchCase: boolean; onFindReplaceStateChange: (changed: () => void) => unknown }
interface FindController { getState: () => FindState; start: (options: object, state: object) => unknown; closeFindWidget: () => void }

const findController = () => (editorRef.value?.getContribution('editor.contrib.findController') ?? null) as unknown as FindController | null;
let wantedFind: CourseFind | null = null;
let saidFind = 'null';

function watchFind() {
  const state = findController()?.getState();
  state?.onFindReplaceStateChange(() => {
    if (props.readOnly) return;
    const find = state.isRevealed ? { text: state.searchString, regex: state.isRegex, word: state.wholeWord, case: state.matchCase } : null;
    if (JSON.stringify(find) === saidFind) return;
    saidFind = JSON.stringify(find);
    wantedFind = find;
    emit('find', find);
  });
}

/** Opens the search box on this search, or closes it, without taking the keyboard. */
function showFind(find: CourseFind | null) {
  wantedFind = find;
  if (JSON.stringify(find) === saidFind) return;
  const controller = findController();
  if (!controller) return;
  saidFind = JSON.stringify(find);
  if (!find) return controller.closeFindWidget();
  void controller.start({
    forceRevealReplace: false, seedSearchStringFromSelection: 'none', seedSearchStringFromNonEmptySelection: false, seedSearchStringFromGlobalClipboard: false,
    shouldFocus: 0, shouldAnimate: false, updateSearchScope: false, loop: true,
  }, { searchString: find.text, isRegex: find.regex, wholeWord: find.word, matchCase: find.case });
}

/** What is used of Monaco's folding, which has no public API either. */
interface FoldRegions { length: number; isCollapsed: (index: number) => boolean; getStartLineNumber: (index: number) => number; toRegion: (index: number) => object }
interface FoldModel { regions: FoldRegions; onDidChange: (changed: () => void) => unknown; toggleCollapseState: (regions: object[]) => void }
interface FoldController { getFoldingModel: () => Promise<FoldModel | null> | null }

let foldModel: FoldModel | null = null;
/** The folds asked for. Kept during a replay; elsewhere, until the editor has them and its user takes over. */
let wantedFolds: number[] | null = null;

function foldedLines({ regions }: FoldModel): number[] {
  return Array.from({ length: regions.length }, (_, index) => index).filter(index => regions.isCollapsed(index)).map(index => regions.getStartLineNumber(index));
}

function showFolds(lines: number[]) {
  if (!wantedFolds && foldModel && JSON.stringify(foldedLines(foldModel)) === JSON.stringify(lines)) return;
  wantedFolds = [...lines];
  void applyFolds();
}

/** The blocks of a program are only known a moment after its text: wait for them. */
async function applyFolds() {
  const controller = editorRef.value?.getContribution('editor.contrib.folding') as unknown as FoldController | null;
  const model = await controller?.getFoldingModel();
  if (!model) return;
  if (model !== foldModel) {
    foldModel = model;
    model.onDidChange(() => {
      if (wantedFolds) return matchFolds(model);
      const lines = foldedLines(model);
      if (JSON.stringify(lines) !== JSON.stringify(props.folds)) emit('folds', lines);
    });
  }
  matchFolds(model);
  if (!props.readOnly) wantedFolds = null;
}

function matchFolds(model: FoldModel) {
  if (!wantedFolds) return;
  const { regions } = model;
  const wrong = Array.from({ length: regions.length }, (_, index) => index).filter(index => regions.isCollapsed(index) !== wantedFolds!.includes(regions.getStartLineNumber(index)));
  if (wrong.length === 0) return;
  model.toggleCollapseState(wrong.map(index => regions.toRegion(index)));
  if (props.readOnly && shownTop) setTopLine(shownTop);
}

/** Replay: applies one recorded edit where it was made, without moving the view. */
function applyEdit(offset: number, deleteCount: number, text: string, undoable = false): boolean {
  const model = editorRef.value?.getModel();
  if (!model) return false;
  const start = model.getPositionAt(offset);
  const end = model.getPositionAt(offset + deleteCount);
  const edits = [{
    range: {
      startLineNumber: start.lineNumber,
      startColumn: start.column,
      endLineNumber: end.lineNumber,
      endColumn: end.column,
    },
    text,
    forceMoveMarkers: true,
  }];
  if (undoable) model.pushEditOperations(null, edits, () => null);
  else model.applyEdits(edits);
  return true;
}

/** Replay: draws the instructor's caret and selection, and brings the caret into view. */
function showSelection(anchor: number | null, head: number | null, reveal = true) {
  const ed = editorRef.value;
  const m = monacoRef.value;
  const model = ed?.getModel();
  if (!ed || !m || !model) return;
  replayCaret ??= ed.createDecorationsCollection();
  if (anchor === null || head === null) {
    replayCaret.clear();
    return;
  }
  const from = model.getPositionAt(Math.min(anchor, head));
  const to = model.getPositionAt(Math.max(anchor, head));
  const caret = model.getPositionAt(head);
  const decorations: monaco.editor.IModelDeltaDecoration[] = [{
    range: new m.Range(caret.lineNumber, caret.column, caret.lineNumber, caret.column),
    options: { beforeContentClassName: 'arduino-replay-caret', stickiness: 1 },
  }];
  if (anchor !== head) {
    decorations.push({
      range: new m.Range(from.lineNumber, from.column, to.lineNumber, to.column),
      options: { className: 'arduino-replay-selection' },
    });
  }
  replayCaret.set(decorations);
  if (reveal) ed.revealPositionInCenterIfOutsideViewport(caret);
}

/** Replay: scrolls so that this line is the first visible one. */
function setTopLine(line: number) {
  const ed = editorRef.value;
  shownTop = line;
  if (!ed) return;
  ed.setScrollTop(ed.getTopForLineNumber(Math.max(1, line)));
}

/** The current selection and first visible line, for the start of a recording. */
function getViewState(): { anchor: number; head: number; top: number } | null {
  const ed = editorRef.value;
  const model = ed?.getModel();
  const selection = ed?.getSelection();
  if (!ed || !model || !selection) return null;
  return {
    anchor: model.getOffsetAt({ lineNumber: selection.selectionStartLineNumber, column: selection.selectionStartColumn }),
    head: model.getOffsetAt({ lineNumber: selection.positionLineNumber, column: selection.positionColumn }),
    top: ed.getVisibleRanges()[0]?.startLineNumber ?? 1,
  };
}

watch(() => props.readOnly, (readOnly) => {
  if (readOnly) return;
  replayCaret?.clear();
  void applyFolds();
});

function jumpToLine(line: number, column = 1) {
  const ed = editorRef.value;
  if (!ed) return;
  ed.focus();
  ed.setPosition({ lineNumber: line, column });
  ed.revealLineInCenter(line);
}

onUnmounted(() => {
  completionDisposable?.dispose();
  completionDisposable = null;
});

let peerCarets: monaco.editor.IEditorDecorationsCollection | null = null;

/** Live: the carets and selections of the other people, each in their colour. */
function showPeers(peers: CoursePeer[]) {
  const ed = editorRef.value;
  const m = monacoRef.value;
  const model = ed?.getModel();
  if (!ed || !m || !model) return;
  peerCarets ??= ed.createDecorationsCollection();
  peerCarets.set(peers.flatMap(({ sel, n }) => {
    if (!sel) return [];
    const colour = peerColourIndex(n);
    const from = model.getPositionAt(Math.min(...sel));
    const to = model.getPositionAt(Math.max(...sel));
    const caret = model.getPositionAt(sel[1]);
    return [
      { range: new m.Range(caret.lineNumber, caret.column, caret.lineNumber, caret.column), options: { beforeContentClassName: `arduino-peer-caret arduino-peer-${colour}`, stickiness: 1 } },
      ...(sel[0] === sel[1] ? [] : [{ range: new m.Range(from.lineNumber, from.column, to.lineNumber, to.column), options: { className: `arduino-peer-selection arduino-peer-${colour}` } }]),
    ];
  }));
}

defineExpose({ jumpToLine, applyEdit, showSelection, showPeers, setTopLine, getViewState, showFind, showFolds });
</script>

<style>
/* The instructor's caret and selection while a course is replayed. */
.arduino-replay-caret {
  border-left: 2px solid #155dfc;
  margin-left: -1px;
  animation: arduino-replay-caret-blink 1.1s steps(1) infinite;
}
.arduino-replay-selection {
  background: rgba(124, 58, 237, 0.28);
}
/* A program run line by line: the line it is at. */
.arduino-trace-line { background: color-mix(in srgb, #facc15 34%, transparent); }
.arduino-trace-running { background: color-mix(in srgb, #facc15 16%, transparent); }
.arduino-trace-arrow::before {
  content: '';
  display: block;
  width: 0;
  height: 0;
  margin: 5px 0 0 5px;
  border-block: 5px solid transparent;
  border-left: 8px solid #eab308;
}
/* The carets of the others in a live: same colours as lib/arduino/live/colours.ts. */
.arduino-peer-0 { --peer: #c2410c; }
.arduino-peer-1 { --peer: #047857; }
.arduino-peer-2 { --peer: #be185d; }
.arduino-peer-3 { --peer: #7e22ce; }
.arduino-peer-4 { --peer: #a16207; }
.arduino-peer-5 { --peer: #0e7490; }
.arduino-peer-caret {
  border-left: 2px solid var(--peer);
  margin-left: -1px;
}
.arduino-peer-selection { background: color-mix(in srgb, var(--peer) 28%, transparent); }
/* The viewer's own caret would be a second one. */
.arduino-editor-replay .monaco-editor .cursors-layer {
  display: none;
}
@keyframes arduino-replay-caret-blink {
  50% { border-left-color: transparent; }
}
</style>
