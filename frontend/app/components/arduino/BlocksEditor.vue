<template>
  <!-- During a replay it looks the same, toolbox included, and nothing in it answers. -->
  <div :inert="readonly && !bare" class="blocks-editor flex w-full h-full overflow-hidden bg-gray-50 dark:bg-gray-900">
    <!-- Blockly is injected here; the box is measured by a ResizeObserver -->
    <div class="relative flex-1 min-w-0 min-h-0">
      <div ref="host" class="absolute inset-0" />
      <div v-if="loading" class="absolute inset-0 flex items-center justify-center text-xs text-gray-500">
        {{ locale === 'fr' ? 'Chargement des blocs…' : 'Loading blocks…' }}
      </div>
      <DsButton
        v-if="!desk.cpp"
        class="absolute top-2 right-2 z-10"
        size="xs"
        variant="soft"
        color="neutral"
        icon="i-heroicons-code-bracket"
        :title="locale === 'fr' ? 'Afficher le code C++' : 'Show the C++ code'"
        @click="emit('desk', { cpp: true })"
      >
        C++
      </DsButton>
    </div>

    <!-- The generated C++ stays visible, read-only -->
    <aside
      v-if="desk.cpp"
      class="w-80 max-w-[45%] shrink-0 flex flex-col border-l border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800"
    >
      <div class="flex items-center justify-between px-2 py-1 border-b border-gray-200 dark:border-gray-700 text-xs shrink-0">
        <span class="font-medium">{{ locale === 'fr' ? 'Code C++ généré' : 'Generated C++ code' }}</span>
        <DsButton
          size="xs"
          variant="ghost"
          color="neutral"
          icon="i-heroicons-x-mark"
          :title="locale === 'fr' ? 'Masquer' : 'Hide'"
          @click="emit('desk', { cpp: false })"
        />
      </div>
      <pre ref="codeRef" class="flex-1 min-h-0 overflow-auto p-2 text-[12px] leading-snug font-mono text-gray-800 dark:text-gray-200 select-text" data-testid="blocks-code" @scroll.passive="onCodeScroll">{{ generated }}</pre>
    </aside>
  </div>
</template>

<script setup lang="ts">
import type * as BlocklyTypes from 'blockly/core';
import type { CourseDesk } from '~/lib/arduino/course/types';
import { loadBlocks } from '~/lib/arduino/load-blocks';

const props = defineProps<{
  /** The program, as Blockly's JSON serialization (null or empty: a fresh program). */
  modelValue: unknown;
  readonly?: boolean;
  /** A small screen, where courses are only watched: the blocks without their toolbox. */
  bare?: boolean;
  /** How the editor is set (C++ beside the blocks, view, category open): a course records it. */
  desk: CourseDesk;
  locale: 'fr' | 'en';
}>();

const emit = defineEmits<{
  'update:modelValue': [value: unknown];
  /** The C++ text generated from the blocks, after every change. */
  'code': [value: string];
  'desk': [changes: Partial<CourseDesk>];
}>();

const EMIT_DELAY_MS = 300;

const colorMode = useColorMode();
const host = ref<HTMLElement | null>(null);
const loading = ref(true);
const codeRef = ref<HTMLElement | null>(null);
const generated = ref('');

// Blockly is loaded in onMounted only, so it stays out of the server bundle.
// shallowRef: a deep ref would wrap Blockly objects in Vue proxies.
type Lib = typeof import('~/lib/arduino/blocks');
const lib = shallowRef<Lib | null>(null);
const workspace = shallowRef<BlocklyTypes.WorkspaceSvg | null>(null);
let resizeObserver: ResizeObserver | null = null;
let emitTimer: ReturnType<typeof setTimeout> | null = null;
// The last state we loaded or emitted, to tell our own echo from a real outside change.
let lastSerialized = '';
let disposed = false;
/** Where the view is when nobody has moved it yet. */
let firstView: CourseDesk['blocks'] = null;

let themes: { light: BlocklyTypes.Theme; dark: BlocklyTypes.Theme } | null = null;

function currentTheme(): BlocklyTypes.Theme {
  return colorMode.value === 'dark' ? themes!.dark : themes!.light;
}

function defineThemes(Blockly: typeof BlocklyTypes): void {
  const light = Blockly.Theme.defineTheme('room-light', {
    name: 'room-light',
    base: Blockly.Themes.Classic,
    componentStyles: { workspaceBackgroundColour: '#f9fafb', toolboxBackgroundColour: '#ffffff', flyoutBackgroundColour: '#f3f4f6' },
  });
  const dark = Blockly.Theme.defineTheme('room-dark', {
    name: 'room-dark',
    base: Blockly.Themes.Classic,
    componentStyles: {
      workspaceBackgroundColour: '#111827',
      toolboxBackgroundColour: '#1f2937',
      toolboxForegroundColour: '#e5e7eb',
      flyoutBackgroundColour: '#1f2937',
      flyoutForegroundColour: '#e5e7eb',
      flyoutOpacity: 1,
      scrollbarColour: '#4b5563',
      scrollbarOpacity: 0.5,
      insertionMarkerColour: '#ffffff',
      insertionMarkerOpacity: 0.3,
      markerColour: '#ffffff',
      cursorColour: '#d0d0d0',
    },
  });
  themes = { light, dark };
}

function refreshCode(): void {
  if (!lib.value || !workspace.value) return;
  generated.value = lib.value.arduinoGenerator.workspaceToCode(workspace.value);
  emit('code', generated.value);
}

function flushEmit(): void {
  if (emitTimer) {
    clearTimeout(emitTimer);
    emitTimer = null;
  }
  if (!lib.value || !workspace.value) return;
  const state = lib.value.Blockly.serialization.workspaces.save(workspace.value);
  lastSerialized = JSON.stringify(state);
  emit('update:modelValue', state);
}

function onWorkspaceEvent(event: BlocklyTypes.Events.Abstract): void {
  if (!lib.value) return;
  const { VIEWPORT_CHANGE, TOOLBOX_ITEM_SELECT } = lib.value.Blockly.Events;
  if (!props.readonly && event.type === VIEWPORT_CHANGE) emit('desk', { blocks: viewNow() });
  if (!props.readonly && event.type === TOOLBOX_ITEM_SELECT) emit('desk', { blocksTray: openCategory() });
  // Scrolling, selecting and opening the flyout change nothing in the program.
  if (event.isUiEvent) return;
  if (event.type === lib.value.Blockly.Events.FINISHED_LOADING) return;
  refreshCode();
  if (props.readonly) return;
  if (emitTimer) clearTimeout(emitTimer);
  emitTimer = setTimeout(flushEmit, EMIT_DELAY_MS);
}

/** The corner of what is seen and its zoom, in the coordinates of the blocks. */
function viewNow(): CourseDesk['blocks'] {
  const ws = workspace.value;
  if (!ws) return null;
  const { left, top } = ws.getMetricsManager().getViewMetrics(true);
  return { x: Math.round(left), y: Math.round(top), s: Math.round(ws.scale * 1000) / 1000 };
}

function openCategory(): number {
  const toolbox = workspace.value?.getToolbox() as BlocklyTypes.Toolbox | null | undefined;
  const item = toolbox?.getSelectedItem();
  return item ? toolbox!.getToolboxItems().indexOf(item) : -1;
}

/** Puts the view and the category where the desk says: at the start, and all along a replay. */
function showDesk(): void {
  const ws = workspace.value;
  if (!ws) return;
  const { blocks, blocksTray } = props.desk;
  const view = blocks ?? firstView;
  if (view && JSON.stringify(view) !== JSON.stringify(viewNow())) {
    ws.setScale(view.s);
    ws.scroll(-view.x * ws.scale, -view.y * ws.scale);
  }
  const toolbox = ws.getToolbox() as BlocklyTypes.Toolbox | null;
  if (toolbox && openCategory() !== blocksTray) {
    if (blocksTray < 0) toolbox.clearSelection();
    else toolbox.selectItemByPosition(blocksTray);
  }
}

function onCodeScroll(): void {
  if (!props.readonly && codeRef.value) emit('desk', { cppTop: Math.round(codeRef.value.scrollTop) });
}
function showCodeTop(): void {
  if (codeRef.value) codeRef.value.scrollTop = props.desk.cppTop;
}

/** Replaces the workspace content without firing change events (they would echo back). */
function loadState(state: unknown): void {
  const L = lib.value;
  const ws = workspace.value;
  if (!L || !ws) return;
  const { Blockly } = L;
  const usable = state && typeof state === 'object' ? state : L.emptyBlocksProgram();
  Blockly.Events.disable();
  try {
    ws.clear();
    try {
      Blockly.serialization.workspaces.load(usable as object, ws);
    } catch {
      ws.clear();
      Blockly.serialization.workspaces.load(L.emptyBlocksProgram() as object, ws);
    }
  } finally {
    Blockly.Events.enable();
  }
  lastSerialized = JSON.stringify(Blockly.serialization.workspaces.save(ws));
  refreshCode();
}

async function build(state: unknown): Promise<void> {
  const L = lib.value;
  if (!L || !host.value || disposed) return;
  const { Blockly } = L;
  L.applyBlocksLocale(props.locale);
  if (disposed || !host.value) return;
  defineThemes(Blockly);

  const ws = Blockly.inject(host.value, {
    readOnly: props.bare === true,
    ...(props.bare ? {} : { toolbox: L.buildToolbox() }),
    theme: currentTheme(),
    renderer: 'zelos',
    sounds: false,
    trashcan: !props.bare,
    maxInstances: { arduino_program: 1 },
    zoom: { controls: true, wheel: true, startScale: 0.9, minScale: 0.4, maxScale: 1.6 },
    grid: { spacing: 24, length: 2, colour: colorMode.value === 'dark' ? '#374151' : '#d1d5db', snap: true },
    move: { scrollbars: true, drag: true, wheel: false },
  });
  ws.registerToolboxCategoryCallback('ARDU_VARIABLES', (w) => L.variablesFlyout(w) as never);
  workspace.value = ws;
  loadState(state);
  Blockly.svgResize(ws);
  firstView = viewNow();
  showDesk();
  void nextTick(showCodeTop);
  ws.addChangeListener(onWorkspaceEvent as (e: BlocklyTypes.Events.Abstract) => void);
}

function destroy(): void {
  const ws = workspace.value;
  workspace.value = null;
  ws?.dispose();
}

/** Language and toolbox are fixed at injection: rebuild, keeping the program. */
async function rebuild(): Promise<void> {
  if (!workspace.value || !lib.value) return;
  if (emitTimer) flushEmit();
  const state = lib.value.Blockly.serialization.workspaces.save(workspace.value);
  destroy();
  await build(state);
}

onMounted(async () => {
  lib.value = await loadBlocks();
  if (disposed) return;
  await build(props.modelValue);
  loading.value = false;
  if (host.value) {
    resizeObserver = new ResizeObserver(() => {
      if (workspace.value && lib.value) lib.value.Blockly.svgResize(workspace.value);
    });
    resizeObserver.observe(host.value);
  }
});

watch(
  () => props.modelValue,
  (value) => {
    if (!workspace.value) return;
    const serialized = JSON.stringify(value ?? null);
    if (serialized === lastSerialized) return;
    if (emitTimer) {
      clearTimeout(emitTimer);
      emitTimer = null;
    }
    loadState(value);
    if (props.readonly) showDesk();
  },
);

watch(() => [props.locale, props.bare], rebuild);
watch(() => [props.desk.blocks, props.desk.blocksTray], () => { if (props.readonly) showDesk(); });
watch(() => [props.desk.cppTop, props.desk.cpp, generated.value], () => { if (props.readonly) showCodeTop(); }, { flush: 'post' });

watch(
  () => colorMode.value,
  () => {
    if (workspace.value && themes) workspace.value.setTheme(currentTheme());
  },
);

onBeforeUnmount(() => {
  disposed = true;
  resizeObserver?.disconnect();
  // A change made less than 300 ms ago must not be lost.
  if (emitTimer && !props.readonly) flushEmit();
  destroy();
});
</script>
