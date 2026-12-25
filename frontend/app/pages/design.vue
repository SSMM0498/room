<template>
  <div class="h-dvh w-screen flex flex-col overflow-hidden bg-gray-100 dark:bg-gray-950 text-gray-900 dark:text-gray-100">
    <!-- Building in 3D needs a mouse and room. -->
    <div class="lg:hidden fixed inset-0 z-50 flex flex-col items-center justify-center p-6 text-center bg-white dark:bg-gray-950">
      <Icon name="i-heroicons-computer-desktop" class="size-12 text-primary mb-3" />
      <h1 class="text-lg font-bold mb-2">{{ fr ? 'Atelier conçu pour ordinateur' : 'Desktop Browser Required' }}</h1>
      <p class="text-sm text-gray-600 dark:text-gray-400 max-w-md mb-4">
        {{ fr
          ? 'Modéliser une pièce demande un écran d’ordinateur (1024 px minimum) et une souris.'
          : 'Modelling a part needs a computer screen (1024 px minimum) and a mouse.' }}
      </p>
      <DsButton :to="localePath('/catalog')" icon="i-heroicons-academic-cap">{{ fr ? 'Voir les cours' : 'See the courses' }}</DsButton>
    </div>

    <header class="h-11 shrink-0 flex items-center justify-between gap-2 px-3 whitespace-nowrap border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
      <div class="flex items-center gap-3">
        <div class="font-bold text-lg tracking-tight">
          <LayoutLogo :to="localePath('/')" :trail="trail" />
        </div>

        <DsMenu :items="modelsMenu">
          <DsButton size="xs" variant="soft" color="neutral" icon="i-heroicons-bookmark" trailing-icon="i-heroicons-chevron-down-20-solid" data-testid="design-models">
            {{ fr ? 'Modèles' : 'Models' }}
            <span v-if="account.mine.length > 0" class="opacity-60">({{ account.mine.length }})</span>
          </DsButton>
        </DsMenu>

        <div class="flex items-center gap-0.5 border-l border-gray-200 dark:border-gray-700 pl-2">
          <DsButton
            size="xs" variant="ghost" color="neutral" icon="i-heroicons-arrow-uturn-left" :disabled="editor.undoStack.length === 0"
            :title="fr ? 'Annuler (Ctrl/Cmd+Z)' : 'Undo (Ctrl/Cmd+Z)'" data-testid="design-undo" @click="editor.undo()"
          />
          <DsButton
            size="xs" variant="ghost" color="neutral" icon="i-heroicons-arrow-uturn-right" :disabled="editor.redoStack.length === 0"
            :title="fr ? 'Rétablir (Ctrl/Cmd+Maj+Z)' : 'Redo (Ctrl/Cmd+Shift+Z)'" data-testid="design-redo" @click="editor.redo()"
          />
        </div>
      </div>

      <div class="flex items-center gap-1">
        <DsButton
          v-for="entry in TOOLS" :key="entry.tool" size="xs" :icon="entry.icon"
          :variant="tool === entry.tool ? 'solid' : 'ghost'" :color="tool === entry.tool ? 'primary' : 'neutral'"
          :title="`${fr ? entry.fr : entry.en} (${entry.key})`" :data-testid="`design-tool-${entry.tool}`"
          @click="setTool(entry.tool)"
        >
          {{ fr ? entry.fr : entry.en }}
        </DsButton>
        <span class="w-px h-4 bg-gray-200 dark:bg-gray-700 mx-1" />
        <span class="text-xs text-gray-500">{{ fr ? 'Pas' : 'Step' }}</span>
        <DsSelect v-model="snapChoice" :items="SNAPS" size="xs" class="w-24" data-testid="design-snap" />
      </div>

      <div class="flex items-center gap-2">
        <span v-if="account.current" class="max-w-48 truncate text-xs text-gray-500" :title="fr ? 'Enregistré dans Mes montages' : 'Saved in My montages'">
          <Icon :name="account.saving ? 'i-heroicons-arrow-path' : 'i-heroicons-cloud'" class="size-3.5 align-text-bottom" :class="{ 'animate-spin': account.saving }" />
          {{ account.current.title }}
        </span>
        <span v-else-if="account.foreign" class="max-w-48 truncate text-xs text-gray-500">
          {{ fr ? 'Modèle de' : 'Model by' }} {{ account.foreign.owner.username }}
        </span>
        <DsMenu :items="exportMenu" align="end">
          <DsButton size="xs" icon="i-heroicons-arrow-down-tray" trailing-icon="i-heroicons-chevron-down-20-solid" data-testid="design-export">
            {{ fr ? 'Exporter' : 'Export' }}
          </DsButton>
        </DsMenu>
      </div>
    </header>

    <div class="flex-1 min-h-0 flex">
      <!-- Shapes -->
      <aside class="w-48 shrink-0 flex flex-col border-r border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
        <div class="px-3 py-2 border-b border-gray-200 dark:border-gray-800">
          <p class="mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500">{{ fr ? 'Formes' : 'Shapes' }}</p>
          <div class="flex items-center gap-1">
            <DsButton size="xs" class="flex-1" :variant="asHole ? 'ghost' : 'solid'" :color="asHole ? 'neutral' : 'primary'" data-testid="design-add-solid" @click="asHole = false">
              {{ fr ? 'Solide' : 'Solid' }}
            </DsButton>
            <DsButton size="xs" class="flex-1" :variant="asHole ? 'solid' : 'ghost'" :color="asHole ? 'primary' : 'neutral'" data-testid="design-add-hole" @click="asHole = true">
              {{ fr ? 'Trou' : 'Hole' }}
            </DsButton>
          </div>
        </div>
        <div class="flex-1 overflow-y-auto">
        <div class="p-2 grid grid-cols-2 gap-1.5 content-start">
          <button
            v-for="shape in SHAPES" :key="shape.kind" type="button"
            class="flex flex-col items-center gap-1 px-1 py-2.5 rounded-lg border text-xs font-medium touch-none cursor-grab border-gray-200 dark:border-gray-700 hover:border-primary hover:bg-primary/5"
            :class="asHole ? 'border-dashed text-gray-500' : ''"
            :data-testid="`design-shape-${shape.kind}`" data-pointer="shapes"
            @pointerdown="startPlacing($event, shape.kind)"
          >
            <Icon :name="shape.icon" class="size-6" :class="asHole ? 'text-gray-400' : 'text-primary'" />
            {{ fr ? shape.nameFr : shape.nameEn }}
          </button>
        </div>
        <template v-if="TEMPLATES.length">
          <p class="px-3 pt-2 text-xs font-semibold uppercase tracking-wide text-gray-500" :title="fr ? 'Des pièces électroniques à leur vraie taille, pour concevoir autour. Elles ne sont pas imprimées.' : 'Electronic parts at their real size, to design around. They are not printed.'">
            {{ fr ? 'Gabarits' : 'Templates' }}
          </p>
          <div class="p-2 space-y-1">
            <button
              v-for="template in TEMPLATES" :key="template.ref" type="button"
              class="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg border text-xs text-left touch-none cursor-grab border-gray-200 dark:border-gray-700 hover:border-emerald-500 hover:bg-emerald-500/5"
              :data-testid="`design-template-${template.ref}`" data-pointer="shapes"
              @pointerdown="startPlacing($event, 'template', template.ref)"
            >
              <Icon name="i-ri-cpu-line" class="size-4 shrink-0 text-emerald-600" />
              <span class="flex-1 min-w-0">
                <span class="block truncate font-medium">{{ fr ? template.nameFr : template.nameEn }}</span>
                <span class="block font-mono text-[10px] text-gray-500">{{ template.size.map(short).join(' × ') }}</span>
              </span>
            </button>
          </div>
        </template>
        </div>
        <div class="px-3 py-2 border-t border-gray-200 dark:border-gray-800 text-[11px] leading-relaxed text-gray-500">
          <p>{{ fr ? 'Glissez une forme sur le plan, ou cliquez-la.' : 'Drag a shape onto the plane, or click it.' }}</p>
          <p><b>{{ fr ? 'Clic gauche' : 'Left button' }}</b> : {{ fr ? 'tourner la vue' : 'turn the view' }}</p>
          <p><b>{{ fr ? 'Clic droit' : 'Right button' }}</b> : {{ fr ? 'glisser la vue' : 'slide the view' }}</p>
          <p><b>{{ fr ? 'Molette' : 'Wheel' }}</b> : zoom</p>
        </div>
      </aside>

      <!-- The view -->
      <main class="relative flex-1 min-w-0">
        <DesignViewport
          v-if="kernel"
          ref="viewport"
          :model="editor.model" :kernel="kernel" :selection="editor.selection" :tool="tool" :snap="snap" :angle-snap="snap >= 1 ? 15 : 5"
          :dark="dark" :draft="draft" :measure="tool === 'measure' ? ruler : null"
          @select="editor.select($event)" @change="editor.applyChanges" @measure="onMeasure"
        />
        <div v-else class="absolute inset-0 flex items-center justify-center text-sm text-gray-500">
          <template v-if="kernelError">
            {{ fr ? 'Impossible de démarrer la 3D dans ce navigateur.' : 'Could not start 3D in this browser.' }}
          </template>
          <template v-else>
            <Icon name="i-heroicons-arrow-path" class="size-5 mr-2 animate-spin" />{{ fr ? 'Chargement de l’atelier…' : 'Loading the workshop…' }}
          </template>
        </div>

        <div class="absolute top-2 left-2 right-2 flex items-start justify-between gap-2 pointer-events-none">
          <div class="flex items-center gap-0.5 px-1.5 py-1 rounded-lg border border-gray-200 dark:border-gray-700 bg-white/90 dark:bg-gray-800/90 backdrop-blur shadow-sm pointer-events-auto">
            <DsButton size="xs" variant="ghost" color="neutral" icon="i-ri-home-4-line" :title="fr ? 'Vue de départ' : 'Home view'" data-testid="design-view-home" @click="viewport?.lookFrom('home')" />
            <DsButton size="xs" variant="ghost" color="neutral" :title="fr ? 'Vue de dessus' : 'Top view'" @click="viewport?.lookFrom('top')">{{ fr ? 'Dessus' : 'Top' }}</DsButton>
            <DsButton size="xs" variant="ghost" color="neutral" :title="fr ? 'Vue de face' : 'Front view'" @click="viewport?.lookFrom('front')">{{ fr ? 'Face' : 'Front' }}</DsButton>
            <DsButton size="xs" variant="ghost" color="neutral" :title="fr ? 'Vue de côté' : 'Side view'" @click="viewport?.lookFrom('right')">{{ fr ? 'Côté' : 'Side' }}</DsButton>
            <span class="w-px h-4 bg-gray-200 dark:bg-gray-700 mx-0.5" />
            <DsButton size="xs" variant="soft" color="neutral" icon="i-heroicons-arrows-pointing-out" :title="fr ? 'Tout voir, ou la sélection (F)' : 'See everything, or the selection (F)'" data-testid="design-fit" @click="viewport?.fit(editor.selection)">
              {{ fr ? 'Ajuster' : 'Fit' }}
            </DsButton>
          </div>

          <div v-if="editor.selection.length > 0" class="flex items-center gap-0.5 px-1.5 py-1 rounded-lg border border-gray-200 dark:border-gray-700 bg-white/90 dark:bg-gray-800/90 backdrop-blur shadow-sm pointer-events-auto" data-testid="design-actions">
            <DsButton v-if="canGroup" size="xs" variant="soft" icon="i-ri-stack-line" :title="fr ? 'Grouper : les trous creusent les solides (Ctrl/Cmd+G)' : 'Group: holes dig into solids (Ctrl/Cmd+G)'" data-testid="design-group" @click="editor.group()">
              {{ fr ? 'Grouper' : 'Group' }}
            </DsButton>
            <DsButton v-if="canUngroup" size="xs" variant="soft" color="neutral" icon="i-ri-stack-fill" :title="fr ? 'Dégrouper (Ctrl/Cmd+Maj+G)' : 'Ungroup (Ctrl/Cmd+Shift+G)'" data-testid="design-ungroup" @click="editor.ungroup()">
              {{ fr ? 'Dégrouper' : 'Ungroup' }}
            </DsButton>
            <DsPopover v-if="editor.selection.length > 1">
              <DsButton size="xs" variant="ghost" color="neutral" icon="i-ri-align-left" data-testid="design-align">{{ fr ? 'Aligner' : 'Align' }}</DsButton>
              <template #content>
                <div class="p-2 space-y-1.5 text-xs">
                  <div v-for="(row, axis) in ALIGN" :key="axis" class="flex items-center gap-1">
                    <span class="w-3 font-mono font-bold">{{ 'XYZ'[axis] }}</span>
                    <DsButton
                      v-for="(mode, index) in ALIGN_MODES" :key="mode" size="xs" variant="soft" color="neutral" class="w-20 justify-center"
                      :data-testid="`design-align-${'xyz'[axis]}-${mode}`" @click="editor.align(axis as 0 | 1 | 2, mode)"
                    >
                      {{ fr ? row.fr[index] : row.en[index] }}
                    </DsButton>
                  </div>
                </div>
              </template>
            </DsPopover>
            <DsButton size="xs" variant="ghost" color="neutral" icon="i-ri-download-line" :title="fr ? 'Poser sur le plan (D)' : 'Drop on the plane (D)'" data-testid="design-drop" @click="editor.drop()" />
            <DsButton size="xs" variant="ghost" color="neutral" icon="i-ri-file-copy-line" :title="fr ? 'Dupliquer (Ctrl/Cmd+D)' : 'Duplicate (Ctrl/Cmd+D)'" data-testid="design-duplicate" @click="editor.duplicate()" />
            <DsButton size="xs" variant="ghost" color="error" icon="i-heroicons-trash" :title="fr ? 'Supprimer (Suppr)' : 'Delete (Del)'" data-testid="design-delete" @click="editor.remove()" />
          </div>
        </div>

        <div v-if="tool === 'measure'" class="absolute bottom-2 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-lg bg-amber-500 text-white text-xs shadow">
          {{ fr ? 'Règle : cliquez deux points pour mesurer leur distance.' : 'Ruler: click two points to measure their distance.' }}
        </div>
      </main>

      <!-- Dimensions and objects -->
      <aside class="w-64 shrink-0 flex flex-col border-l border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
        <DesignInspector :item="editor.single" :count="editor.selection.length" :locale="uiLocale" @edit="editor.edit" @opening="editor.addOpenings(uiLocale, $event)" />
        <p class="px-3 pt-2 pb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">
          {{ fr ? 'Objets' : 'Objects' }} <span class="opacity-60">({{ objects.length }})</span>
        </p>
        <div class="flex-1 overflow-y-auto px-2 pb-2 space-y-0.5" data-testid="design-objects">
          <button
            v-for="object in objects" :key="object.id" type="button"
            class="w-full flex items-center gap-1.5 px-2 py-1 rounded text-xs text-left"
            :class="editor.selection.includes(object.id) ? 'bg-primary/10 text-primary' : 'hover:bg-gray-100 dark:hover:bg-gray-800'"
            :data-testid="`design-object-${object.id}`"
            @click="pickFromList($event, object.id)"
          >
            <span class="size-3 shrink-0 rounded-sm border border-gray-300 dark:border-gray-600" :style="{ background: object.hole ? 'transparent' : object.color }" :class="{ 'border-dashed': object.hole }" />
            <span class="flex-1 truncate">{{ object.label }}</span>
            <Icon v-if="object.locked" name="i-ri-lock-line" class="size-3 opacity-60" />
            <span class="font-mono text-[10px] opacity-60">{{ object.size }}</span>
          </button>
          <p v-if="objects.length === 0" class="px-2 py-4 text-center text-xs text-gray-400">
            {{ fr ? 'Le plan est vide : ajoutez une forme.' : 'The plane is empty: add a shape.' }}
          </p>
        </div>
      </aside>
    </div>

    <footer class="h-6 shrink-0 flex items-center gap-4 px-3 text-[11px] text-gray-500 border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
      <span>{{ fr ? 'Unité : mm' : 'Unit: mm' }}</span>
      <span>{{ fr ? 'Plateau' : 'Plate' }} 220 × 220 mm</span>
      <span v-if="ruler?.b" data-testid="design-distance">{{ fr ? 'Distance' : 'Distance' }} : {{ distance }} mm</span>
      <span class="ml-auto">
        <b>M</b> {{ fr ? 'déplacer' : 'move' }} · <b>R</b> {{ fr ? 'tourner' : 'turn' }} · <b>S</b> {{ fr ? 'taille' : 'size' }} · <b>L</b> {{ fr ? 'règle' : 'ruler' }} · <b>D</b> {{ fr ? 'poser' : 'drop' }} · <b>←↑↓→</b> {{ fr ? 'pousser' : 'nudge' }}
      </span>
    </footer>

    <DsModal v-model:open="showSave" :title="fr ? 'Enregistrer dans Mes montages' : 'Save to My montages'">
      <template #body>
        <form class="flex items-center gap-2" @submit.prevent="confirmSave">
          <DsInput v-model="saveName" size="xs" class="flex-1" :maxlength="120" :placeholder="fr ? 'Nom du modèle' : 'Model name'" autofocus data-testid="design-save-name" />
          <DsButton size="xs" type="submit" icon="i-heroicons-bookmark" :loading="account.saving" data-testid="design-save-confirm">{{ fr ? 'Enregistrer' : 'Save' }}</DsButton>
        </form>
      </template>
    </DsModal>
  </div>
</template>

<script setup lang="ts">
import type { DesignItem, DesignModel, DesignShapeKind, Vec3 } from '~/types/design';
import type { DsMenuItem, DsOption } from '~/utils/ds';
import { checkModel, rowOfTemplates, SHAPES, shapeOf, topLevel } from '~/lib/design/model';
import { TEMPLATE_REFS, TEMPLATES, templateOf } from '~/lib/design/templates';
import { to3mf, toStl } from '~/lib/design/export';
import type { DesignDraft, DesignTool } from '~/components/design/DesignViewport.vue';
import DesignViewport from '~/components/design/DesignViewport.vue';

/** The 3D workshop: a part to print is built from shapes that add up or dig into one another. */

definePageMeta({ layout: false });

const { locale } = useI18n();
const route = useRoute();
const router = useRouter();
const localePath = useLocalePath();
const toast = useToast();
const colorMode = useColorMode();

const uiLocale = computed<'fr' | 'en'>(() => (locale.value === 'fr' ? 'fr' : 'en'));
const fr = computed(() => uiLocale.value === 'fr');
const dark = computed(() => colorMode.value === 'dark');
useHead({ title: () => (fr.value ? 'rOOm · Atelier 3D' : 'rOOm · 3D workshop') });

const STORAGE_KEY = 'room_design_v1';

const { kernel, failed: kernelError, ready: kernelReady } = useDesignKernel();
const viewport = ref<InstanceType<typeof DesignViewport>>();

const editor = useDesignEditor(kernel, () => false, (reason) => {
  toast.add({
    title: reason === 'too-deep'
      ? (fr.value ? 'Trop de groupes les uns dans les autres' : 'Too many groups inside one another')
      : reason === 'too-large'
        ? (fr.value ? 'Ces objets sont trop éloignés pour former un groupe (1 m au plus)' : 'These objects are too far apart to make a group (1 m at most)')
        : (fr.value ? 'Limite atteinte (500 objets)' : 'Limit reached (500 objects)'),
    color: 'warning',
  });
});
const model = toRef(editor, 'model');

const trail = computed(() => [{ label: fr.value ? 'atelier 3D' : '3D workshop' }]);

// ------------------------------------------------------------------ Tools

const TOOLS: Array<{ tool: DesignTool; icon: string; fr: string; en: string; key: string }> = [
  { tool: 'move', icon: 'i-ri-drag-move-2-line', fr: 'Déplacer', en: 'Move', key: 'M' },
  { tool: 'rotate', icon: 'i-ri-refresh-line', fr: 'Tourner', en: 'Turn', key: 'R' },
  { tool: 'size', icon: 'i-ri-expand-diagonal-line', fr: 'Taille', en: 'Size', key: 'S' },
  { tool: 'measure', icon: 'i-ri-ruler-line', fr: 'Règle', en: 'Ruler', key: 'L' },
];
const tool = ref<DesignTool>('move');
const ruler = ref<{ a: Vec3; b?: Vec3 } | null>(null);

function setTool(next: DesignTool) {
  tool.value = next;
  ruler.value = null;
}

function onMeasure(at: Vec3) {
  ruler.value = !ruler.value || ruler.value.b ? { a: at } : { a: ruler.value.a, b: at };
}

const distance = computed(() => {
  const r = ruler.value;
  return r?.b ? Math.round(Math.hypot(r.a[0] - r.b[0], r.a[1] - r.b[1], r.a[2] - r.b[2]) * 100) / 100 : 0;
});

const SNAPS: DsOption[] = [
  { label: '5 mm', value: '5' },
  { label: '1 mm', value: '1' },
  { label: '0,5 mm', value: '0.5' },
  { label: '0,1 mm', value: '0.1' },
];
const snapChoice = ref('1');
const snap = computed(() => Number(snapChoice.value));

const ALIGN_MODES = ['min', 'centre', 'max'] as const;
const ALIGN = [
  { fr: ['Gauche', 'Centre', 'Droite'], en: ['Left', 'Centre', 'Right'] },
  { fr: ['Avant', 'Centre', 'Arrière'], en: ['Front', 'Centre', 'Back'] },
  { fr: ['Bas', 'Centre', 'Haut'], en: ['Bottom', 'Centre', 'Top'] },
];

const canGroup = computed(() => editor.selected.filter(item => item.kind !== 'template' && !item.locked).length > 1);
const canUngroup = computed(() => editor.selected.some(item => item.kind === 'group' && !item.locked));

// ------------------------------------------------------------------ The list of objects

function labelOf(item: DesignItem): string {
  if (item.name) return item.name;
  if (item.kind === 'group') return fr.value ? 'Groupe' : 'Group';
  if (item.kind === 'template') {
    const template = templateOf(item.props?.ref);
    return (fr.value ? template?.nameFr : template?.nameEn) ?? (fr.value ? 'Gabarit' : 'Template');
  }
  const shape = shapeOf(item.kind);
  return (fr.value ? shape?.nameFr : shape?.nameEn) ?? item.kind;
}

const short = (value: number) => String(Math.round(value * 10) / 10);
const objects = computed(() => topLevel(editor.model).map(item => ({
  id: item.id,
  label: labelOf(item),
  hole: !!item.hole,
  locked: !!item.locked,
  color: item.kind === 'template' ? '#10b981' : item.color ?? '#3b82f6',
  size: item.size.map(short).join('×'),
})));

function pickFromList(event: MouseEvent, id: string) {
  if (event.shiftKey || event.metaKey || event.ctrlKey) {
    editor.select(editor.selection.includes(id) ? editor.selection.filter(other => other !== id) : [...editor.selection, id]);
  } else {
    editor.select([id]);
  }
}

// ------------------------------------------------------------------ Bringing a shape

const asHole = ref(false);
const draft = ref<DesignDraft | null>(null);
let placing: { kind: DesignShapeKind | 'template'; ref?: string; x: number; y: number; moved: boolean } | null = null;

function startPlacing(event: PointerEvent, kind: DesignShapeKind | 'template', ref?: string) {
  if (event.button !== 0) return;
  placing = { kind, ref, x: event.clientX, y: event.clientY, moved: false };
  window.addEventListener('pointermove', onPlacingMove);
  window.addEventListener('pointerup', onPlacingEnd, { once: true });
  event.preventDefault();
}

function onPlacingMove(event: PointerEvent) {
  if (!placing) return;
  if (!placing.moved && Math.hypot(event.clientX - placing.x, event.clientY - placing.y) < 5) return;
  placing.moved = true;
  const at = viewport.value?.planePoint(event.clientX, event.clientY) ?? null;
  draft.value = at ? { kind: placing.kind, ref: placing.ref, at, hole: asHole.value } : null;
}

function onPlacingEnd(event: PointerEvent) {
  window.removeEventListener('pointermove', onPlacingMove);
  const was = placing;
  placing = null;
  draft.value = null;
  if (!was) return;
  // A click: the shape arrives in the middle of the view.
  const at = was.moved ? viewport.value?.planePoint(event.clientX, event.clientY) : viewport.value?.centre() ?? [0, 0];
  if (!at) return;
  if (was.kind === 'template') editor.addPart(was.ref ?? '', at, was.moved);
  else editor.add(was.kind, at, asHole.value, was.moved);
}

// ------------------------------------------------------------------ Files

function download(bytes: Uint8Array, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function fileName(): string {
  const title = account.current?.title ?? account.foreign?.title ?? (fr.value ? 'modele' : 'model');
  return title.normalize('NFD').replace(/[^\w -]/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'model';
}

function exportAs(format: 'stl' | '3mf') {
  const mesh = kernel.value?.printable(editor.model);
  if (!mesh) {
    toast.add({
      title: fr.value ? 'Rien à imprimer' : 'Nothing to print',
      description: fr.value ? 'Le modèle n’a aucun solide. Un trou seul ne s’imprime pas : groupez-le avec un solide.' : 'The model has no solid. A hole alone is not printed: group it with a solid.',
      color: 'warning',
    });
    return;
  }
  if (format === 'stl') download(toStl(mesh, fileName()), `${fileName()}.stl`, 'model/stl');
  else download(to3mf(mesh), `${fileName()}.3mf`, 'model/3mf');
  const size = [0, 1, 2].map(axis => short(mesh.box.max[axis]! - mesh.box.min[axis]!)).join(' × ');
  toast.add({
    title: fr.value ? 'Fichier prêt pour l’impression' : 'File ready to print',
    description: `${size} mm · ${short(mesh.volume / 1000)} cm³`,
    color: 'success',
  });
}

const exportMenu = computed<DsMenuItem[][]>(() => [[
  { label: fr.value ? 'STL (tous les slicers)' : 'STL (every slicer)', icon: 'i-ri-printer-line', onSelect: () => exportAs('stl') },
  { label: fr.value ? '3MF (avec l’unité)' : '3MF (with the unit)', icon: 'i-ri-printer-cloud-line', onSelect: () => exportAs('3mf') },
]]);

// ------------------------------------------------------------------ My montages

const account = reactive(useWorkshopMontage<DesignModel>(model, () => false, 'design'));
const showSave = ref(false);
const saveName = ref('');

function openSave() {
  saveName.value = account.foreign?.title ?? (fr.value ? `Modèle du ${new Date().toLocaleDateString('fr-FR')}` : `Model of ${new Date().toLocaleDateString('en-US')}`);
  showSave.value = true;
}

async function confirmSave() {
  const name = saveName.value.trim().slice(0, 120);
  if (!name) return;
  const saved = await account.saveAs(name);
  if (!saved) {
    toast.add({ title: fr.value ? 'Enregistrement impossible' : 'Could not save', description: account.lastError ?? undefined, color: 'error' });
    return;
  }
  showSave.value = false;
  void router.replace({ query: { ...route.query, model: saved.id } });
  toast.add({ title: fr.value ? 'Enregistré dans Mes montages' : 'Saved to My montages', description: fr.value ? 'Les changements sont maintenant enregistrés tout seuls.' : 'Changes are now saved by themselves.', color: 'success' });
}

async function openFromAccount(id: string): Promise<boolean> {
  if (!(await account.open(id))) {
    toast.add({ title: fr.value ? 'Modèle introuvable' : 'Model not found', color: 'error' });
    return false;
  }
  // What the account holds is checked like any other document before it is shown.
  const checked = checkModel(model.value, TEMPLATE_REFS);
  editor.open('model' in checked ? checked.model : { format: 1, unit: 'mm', items: [] });
  void router.replace({ query: { ...route.query, model: id } });
  nextTick(() => viewport.value?.fit());
  return true;
}

function newModel() {
  account.detach();
  editor.open({ format: 1, unit: 'mm', items: [] });
  const { model: _model, ...rest } = route.query;
  void router.replace({ query: rest });
}

const modelsMenu = computed<DsMenuItem[][]>(() => {
  const head: DsMenuItem[] = [{ label: fr.value ? 'Nouveau modèle' : 'New model', icon: 'i-heroicons-plus', onSelect: newModel }];
  if (!account.signedIn) {
    return [head, [{ label: fr.value ? 'Se connecter pour enregistrer' : 'Sign in to save', icon: 'i-heroicons-arrow-right-on-rectangle', to: localePath('/login') }]];
  }
  head.push(
    { label: fr.value ? 'Enregistrer dans Mes montages…' : 'Save to My montages…', icon: 'i-heroicons-bookmark', onSelect: openSave },
    { label: fr.value ? 'Gérer Mes montages' : 'Manage My montages', icon: 'i-heroicons-squares-2x2', to: localePath('/me/montages') },
  );
  const list: DsMenuItem[] = account.mine.length === 0
    ? [{ label: fr.value ? '(aucun modèle)' : '(no model)', disabled: true }]
    : account.mine.slice(0, 30).map(item => ({
      label: item.title,
      icon: account.current?.id === item.id ? 'i-heroicons-check' : 'i-ri-box-3-line',
      onSelect: () => void openFromAccount(item.id),
    }));
  return [head, list];
});

// ------------------------------------------------------------------ Around a circuit

/** Parts of the Arduino workshop that share the template of another. */
const SAME_TEMPLATE: Record<string, string> = { 'led-rgb': 'led' };

/**
 * `?montage=<id>` or `?parts=led,servo`: starts a model with the templates of the
 * parts of a circuit, in a row, to design an enclosure around them.
 */
async function startFromCircuit() {
  const { montage: fromMontage, parts: fromParts, ...rest } = route.query;
  let types: string[] = [];
  if (typeof fromParts === 'string') types = fromParts.split(',');
  else if (typeof fromMontage === 'string') {
    try {
      const detail = await $fetch<{ circuit: { parts?: Array<{ type?: unknown }> } | null }>(`/api/montages/${encodeURIComponent(fromMontage)}`);
      types = (detail.circuit?.parts ?? []).map(part => String(part?.type ?? ''));
    } catch {
      toast.add({ title: fr.value ? 'Montage introuvable' : 'Montage not found', color: 'error' });
    }
  } else return;
  void router.replace({ query: rest });

  const found = types.slice(0, 60)
    .map(type => TEMPLATES.find(template => template.part === (SAME_TEMPLATE[type] ?? type)))
    .filter((template): template is NonNullable<typeof template> => !!template);
  if (found.length === 0) {
    toast.add({ title: fr.value ? 'Aucun gabarit pour ce montage' : 'No template for this circuit', color: 'warning' });
    return;
  }
  if (editor.model.items.length > 0 && !window.confirm(fr.value
    ? 'Remplacer le modèle en cours par les gabarits de ce montage ?'
    : 'Replace the current model with the templates of this circuit?')) return;
  account.detach();
  editor.open(rowOfTemplates(found));
  nextTick(() => viewport.value?.fit());
  toast.add({
    title: fr.value ? `${found.length} gabarits posés` : `${found.length} templates placed`,
    description: fr.value
      ? 'Ils sont à leur vraie taille. Construisez votre boîtier autour : ils ne seront pas imprimés.'
      : 'They are at their real size. Build your enclosure around them: they will not be printed.',
    color: 'success',
  });
}

// ------------------------------------------------------------------ This browser

let keepTimer: ReturnType<typeof setTimeout> | null = null;
watch(model, () => {
  if (keepTimer) clearTimeout(keepTimer);
  keepTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(model.value));
    } catch {
      // A full or closed storage: the model stays on screen.
    }
  }, 500);
}, { deep: true });

function restore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const checked = raw ? checkModel(JSON.parse(raw), TEMPLATE_REFS) : null;
    if (checked && 'model' in checked) editor.open(checked.model);
  } catch {
    // Not a model: start empty.
  }
}

// ------------------------------------------------------------------ Keyboard

function onKeydown(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null;
  if (target?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="menu"], [role="listbox"]')) return;
  const mod = event.metaKey || event.ctrlKey;
  const key = event.key.toLowerCase();
  const done = () => event.preventDefault();
  if (mod && key === 'z') {
    if (event.shiftKey) editor.redo();
    else editor.undo();
    return done();
  }
  if (mod && key === 'y') {
    editor.redo();
    return done();
  }
  if (mod && key === 'd') {
    editor.duplicate();
    return done();
  }
  if (mod && key === 'g') {
    if (event.shiftKey) editor.ungroup();
    else editor.group();
    return done();
  }
  if (mod && key === 'a') {
    editor.selectAll();
    return done();
  }
  if (mod || event.altKey) return;
  const step = snap.value * (event.shiftKey ? 10 : 1);
  switch (event.key) {
    case 'Delete':
    case 'Backspace':
      editor.remove();
      return done();
    case 'Escape':
      if (ruler.value) ruler.value = null;
      else editor.select([]);
      return done();
    case 'ArrowLeft': editor.nudge([-step, 0, 0]); return done();
    case 'ArrowRight': editor.nudge([step, 0, 0]); return done();
    case 'ArrowUp': editor.nudge([0, step, 0]); return done();
    case 'ArrowDown': editor.nudge([0, -step, 0]); return done();
    case 'PageUp': editor.nudge([0, 0, step]); return done();
    case 'PageDown': editor.nudge([0, 0, -step]); return done();
  }
  switch (key) {
    case 'm': setTool('move'); return done();
    case 'r': setTool('rotate'); return done();
    case 's': setTool('size'); return done();
    case 'l': setTool('measure'); return done();
    case 'd': editor.drop(); return done();
    case 'f': viewport.value?.fit(editor.selection); return done();
  }
}

onMounted(async () => {
  window.addEventListener('keydown', onKeydown);
  if (!(await kernelReady)) return;
  void account.refresh();
  const wanted = typeof route.query.model === 'string' ? route.query.model : '';
  if (wanted && await openFromAccount(wanted)) return;
  restore();
  await startFromCircuit();
  nextTick(() => viewport.value?.fit());
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown);
  window.removeEventListener('pointermove', onPlacingMove);
  if (keepTimer) clearTimeout(keepTimer);
});
</script>
