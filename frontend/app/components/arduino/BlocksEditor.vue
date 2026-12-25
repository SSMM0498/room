<template>
  <div class="blocks-editor flex w-full h-full overflow-hidden bg-gray-50 dark:bg-gray-900">
    <!-- Blockly is injected here; the box is measured by a ResizeObserver -->
    <div class="relative flex-1 min-w-0 min-h-0">
      <div ref="host" class="absolute inset-0" />
      <div v-if="loading" class="absolute inset-0 flex items-center justify-center text-xs text-gray-500">
        {{ locale === 'fr' ? 'Chargement des blocs…' : 'Loading blocks…' }}
      </div>
      <DsButton
        v-if="!showCode"
        class="absolute top-2 right-2 z-10"
        size="xs"
        variant="soft"
        color="neutral"
        icon="i-heroicons-code-bracket"
        :title="locale === 'fr' ? 'Afficher le code C++' : 'Show the C++ code'"
        @click="showCode = true"
      >
        C++
      </DsButton>
    </div>

    <!-- The generated C++ stays visible, read-only -->
    <aside
      v-if="showCode"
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
          @click="showCode = false"
        />
      </div>
      <pre class="flex-1 min-h-0 overflow-auto p-2 text-[12px] leading-snug font-mono text-gray-800 dark:text-gray-200 select-text">{{ generated }}</pre>
    </aside>
  </div>
</template>

<script setup lang="ts">
import type * as BlocklyTypes from 'blockly/core';
import { loadBlocks } from '~/lib/arduino/load-blocks';

const props = defineProps<{
  /** The program, as Blockly's JSON serialization (null or empty: a fresh program). */
  modelValue: unknown;
  readonly?: boolean;
  locale: 'fr' | 'en';
}>();

const emit = defineEmits<{
  'update:modelValue': [value: unknown];
  /** The C++ text generated from the blocks, after every change. */
  'code': [value: string];
}>();

const EMIT_DELAY_MS = 300;

const colorMode = useColorMode();
const host = ref<HTMLElement | null>(null);
const loading = ref(true);
const showCode = ref(true);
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
  // Scrolling, selecting and opening the flyout change nothing in the program.
  if (event.isUiEvent || !lib.value) return;
  if (event.type === lib.value.Blockly.Events.FINISHED_LOADING) return;
  refreshCode();
  if (props.readonly) return;
  if (emitTimer) clearTimeout(emitTimer);
  emitTimer = setTimeout(flushEmit, EMIT_DELAY_MS);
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
    readOnly: props.readonly === true,
    ...(props.readonly ? {} : { toolbox: L.buildToolbox() }),
    theme: currentTheme(),
    renderer: 'zelos',
    sounds: false,
    trashcan: !props.readonly,
    maxInstances: { arduino_program: 1 },
    zoom: { controls: true, wheel: true, startScale: 0.9, minScale: 0.4, maxScale: 1.6 },
    grid: { spacing: 24, length: 2, colour: colorMode.value === 'dark' ? '#374151' : '#d1d5db', snap: true },
    move: { scrollbars: true, drag: true, wheel: false },
  });
  ws.registerToolboxCategoryCallback('ARDU_VARIABLES', (w) => L.variablesFlyout(w) as never);
  workspace.value = ws;
  loadState(state);
  ws.addChangeListener(onWorkspaceEvent as (e: BlocklyTypes.Events.Abstract) => void);
  Blockly.svgResize(ws);
}

function destroy(): void {
  const ws = workspace.value;
  workspace.value = null;
  ws?.dispose();
}

/** Language and read-only mode are fixed at injection: rebuild, keeping the program. */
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
  },
);

watch(() => [props.locale, props.readonly], rebuild);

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
