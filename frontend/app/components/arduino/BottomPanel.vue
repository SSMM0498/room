<template>
  <div class="flex flex-col w-full h-full bg-white dark:bg-gray-900 border-t border-gray-200 dark:border-gray-700 overflow-hidden">
    <!-- Tab Header -->
    <div class="flex items-center justify-between px-2 py-1 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 shrink-0 text-xs">
      <div class="flex items-center gap-1">
        <button
          class="px-2.5 py-1 rounded-md font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
          :class="activeTab === 'problems'
            ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-white shadow-xs'
            : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'"
          @click="emit('update:activeTab', 'problems')"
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
          class="px-2.5 py-1 rounded-md font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
          :class="activeTab === 'serial'
            ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-white shadow-xs'
            : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'"
          @click="emit('update:activeTab', 'serial')"
        >
          <Icon name="i-ph-terminal-window-duotone" class="size-3.5" />
          <span>{{ locale === 'fr' ? 'Moniteur série' : 'Serial Monitor' }}</span>
          <span v-if="serialLines.length > 0" class="text-[10px] font-mono text-gray-400">
            ({{ baudRate }} baud)
          </span>
        </button>
      </div>

      <!-- Tab-specific quick controls -->
      <div v-if="activeTab === 'serial'" class="flex items-center gap-1.5">
        <label class="flex items-center gap-1 text-[11px] text-gray-500 cursor-pointer">
          <input v-model="autoScroll" type="checkbox" class="accent-violet-600">
          <span>{{ locale === 'fr' ? 'Défilement' : 'Autoscroll' }}</span>
        </label>
        <DsButton size="xs" variant="ghost" color="neutral" icon="i-heroicons-clipboard" @click="copySerial">
          {{ locale === 'fr' ? 'Copier' : 'Copy' }}
        </DsButton>
        <DsButton size="xs" variant="ghost" color="neutral" icon="i-heroicons-trash" @click="emit('clear-serial')">
          {{ locale === 'fr' ? 'Effacer' : 'Clear' }}
        </DsButton>
      </div>
      <div v-else-if="compileInfo" class="text-[11px] font-mono text-gray-500">
        Flash: {{ compileInfo.flash.used }}/{{ compileInfo.flash.max }} B · RAM: {{ compileInfo.ram.used }}/{{ compileInfo.ram.max }} B
        <span v-if="compileInfo.cached" class="ml-1 text-emerald-600 dark:text-emerald-400">(cache)</span>
      </div>
    </div>

    <!-- Problems Body -->
    <div v-if="activeTab === 'problems'" class="flex-1 overflow-y-auto p-2 text-xs space-y-1.5">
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
              v-if="item.rawMessage && showRawIds.has(item.id)"
              class="mt-1 font-mono text-[11px] text-gray-600 dark:text-gray-400 break-all"
            >
              {{ item.rawMessage }}
            </p>
          </div>
        </div>
        <button
          v-if="item.rawMessage"
          class="shrink-0 text-[11px] underline text-gray-500 hover:text-gray-800 dark:hover:text-gray-200 cursor-pointer"
          @click.stop="toggleRaw(item.id)"
        >
          {{ showRawIds.has(item.id)
            ? (locale === 'fr' ? 'Masquer brut' : 'Hide raw')
            : (locale === 'fr' ? 'Message brut' : 'Raw error') }}
        </button>
      </div>
    </div>

    <!-- Serial Monitor Body -->
    <div v-else class="flex-1 flex flex-col min-h-0">
      <div
        ref="serialContainerRef"
        class="flex-1 overflow-y-auto p-2 font-mono text-xs bg-slate-950 text-emerald-300 whitespace-pre-wrap break-all leading-relaxed"
      >
        <template v-if="serialLines.length === 0">
          <span class="text-slate-500 italic">
            {{ locale === 'fr' ? 'En attente de données Serial...' : 'Waiting for Serial output...' }}
          </span>
        </template>
        <template v-else>{{ serialText }}</template>
      </div>

      <!-- Serial Send Bar -->
      <form class="flex items-center gap-1.5 p-1.5 border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 shrink-0" @submit.prevent="sendInput">
        <DsInput
          v-model="serialInput"
          size="xs"
          class="flex-1 font-mono"
          :disabled="!isRunning"
          :placeholder="locale === 'fr' ? 'Envoyer vers Serial...' : 'Send to Serial...'"
        />
        <select
          v-model="lineEnding"
          class="text-xs px-1.5 py-1 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900"
        >
          <option value="none">{{ locale === 'fr' ? 'Aucune fin' : 'No line ending' }}</option>
          <option value="nl">{{ locale === 'fr' ? 'Nouvelle ligne (\\n)' : 'Newline (\\n)' }}</option>
          <option value="cr">{{ locale === 'fr' ? 'Retour chariot (\\r)' : 'Carriage return (\\r)' }}</option>
          <option value="both">{{ locale === 'fr' ? 'Les deux (\\r\\n)' : 'Both NL & CR' }}</option>
        </select>
        <DsButton size="xs" type="submit" :disabled="!isRunning">
          {{ locale === 'fr' ? 'Envoyer' : 'Send' }}
        </DsButton>
      </form>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { ProblemItem } from '~/types/arduino';

const props = defineProps<{
  activeTab: 'problems' | 'serial';
  problems: ProblemItem[];
  serialLines: string[];
  baudRate: number;
  isRunning: boolean;
  compileInfo?: { flash: { used: number; max: number }; ram: { used: number; max: number }; cached: boolean } | null;
  locale: 'fr' | 'en';
}>();

const emit = defineEmits<{
  'update:activeTab': [tab: 'problems' | 'serial'];
  'jump-to-line': [line: number, column?: number];
  'send-serial': [text: string];
  'clear-serial': [];
}>();

const toast = useToast();
const autoScroll = ref(true);
const serialInput = ref('');
const lineEnding = ref<'none' | 'nl' | 'cr' | 'both'>('nl');
const serialContainerRef = ref<HTMLElement | null>(null);
const showRawIds = ref<Set<string>>(new Set());

const errorCount = computed(() => props.problems.filter(p => p.severity === 'error').length);
const warningCount = computed(() => props.problems.filter(p => p.severity === 'warning').length);
const serialText = computed(() => props.serialLines.join(''));

watch(() => props.serialLines.length, async () => {
  if (!autoScroll.value || props.activeTab !== 'serial') return;
  await nextTick();
  if (serialContainerRef.value) {
    serialContainerRef.value.scrollTop = serialContainerRef.value.scrollHeight;
  }
});

function toggleRaw(id: string) {
  const next = new Set(showRawIds.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  showRawIds.value = next;
}

function handleProblemClick(item: ProblemItem) {
  if (item.line) {
    emit('jump-to-line', item.line, item.column ?? 1);
  }
}

function sendInput() {
  if (!props.isRunning) return;
  const suffix =
    lineEnding.value === 'nl' ? '\n'
    : lineEnding.value === 'cr' ? '\r'
    : lineEnding.value === 'both' ? '\r\n'
    : '';
  emit('send-serial', serialInput.value + suffix);
  serialInput.value = '';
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
