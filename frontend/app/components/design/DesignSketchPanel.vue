<template>
  <section
    class="w-80 rounded-card overflow-hidden border border-default bg-default shadow-pop text-xs"
    :inert="!!shown" data-pointer="sketch" data-testid="design-sketch" @keydown="onKey"
  >
    <header class="flex items-center gap-1 px-2 py-1.5 border-b border-gray-200 dark:border-gray-700">
      <Icon name="i-ri-pen-nib-line" class="size-4 text-primary" />
      <h2 class="flex-1 font-semibold">{{ fr ? 'Contour, vu de dessus' : 'Outline, from above' }}</h2>
      <DsButton size="xs" variant="ghost" color="neutral" icon="i-ri-zoom-in-line" :title="fr ? 'Voir de plus près' : 'Look closer'" @click="zoom(0.8)" />
      <DsButton size="xs" variant="ghost" color="neutral" icon="i-ri-zoom-out-line" :title="fr ? 'Voir de plus loin' : 'Look from further'" @click="zoom(1.25)" />
      <DsButton size="xs" variant="ghost" color="neutral" icon="i-ri-fullscreen-line" :title="fr ? 'Tout voir' : 'See everything'" @click="fit()" />
    </header>

    <svg
      ref="svg" class="block w-full aspect-square touch-none select-none outline-none" :class="drawing ? 'cursor-crosshair' : ''" tabindex="0"
      :viewBox="`${view.x - view.half} ${-view.y - view.half} ${view.half * 2} ${view.half * 2}`"
      role="application" :aria-label="fr ? 'Dessin du contour' : 'Drawing of the outline'"
      @pointerdown="onBackground" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp" @dblclick="onDouble"
    >
      <g :stroke-width="px" class="stroke-gray-200 dark:stroke-gray-700">
        <line v-for="x in gridX" :key="`x${x}`" :x1="x" :x2="x" :y1="-view.y - view.half" :y2="-view.y + view.half" :class="{ 'stroke-gray-400 dark:stroke-gray-500': x === 0 }" />
        <line v-for="y in gridY" :key="`y${y}`" :x1="view.x - view.half" :x2="view.x + view.half" :y1="-y" :y2="-y" :class="{ 'stroke-gray-400 dark:stroke-gray-500': y === 0 }" />
      </g>
      <path :d="path" class="fill-primary/20 stroke-primary" :stroke-width="px * 2" stroke-linejoin="round" />
      <template v-if="!drawing">
        <!-- What pulls a curve is tied to its neighbours. -->
        <path v-if="ties" :d="ties" fill="none" class="stroke-gray-400" :stroke-width="px" :stroke-dasharray="`${px * 3} ${px * 3}`" />
        <circle
          v-for="middle in middles" :key="`m${middle.index}`" :cx="middle.at[0]" :cy="-middle.at[1]" :r="px * 4"
          class="fill-white dark:fill-gray-900 stroke-primary/60 cursor-copy hover:fill-primary/40" :stroke-width="px" :data-testid="`sketch-add-${middle.index}`"
          @pointerdown.stop="insert($event, middle.index, middle.at)"
        ><title>{{ fr ? 'Ajouter un point' : 'Add a point' }}</title></circle>
      </template>
      <component
        :is="point[2] ? 'circle' : 'rect'" v-for="(point, index) in points" :key="index"
        :cx="point[0]" :cy="-point[1]" :r="px * 6" :x="point[0] - px * 5.5" :y="-point[1] - px * 5.5" :width="px * 11" :height="px * 11"
        class="stroke-primary cursor-move" :class="picked === index ? 'fill-primary' : 'fill-white dark:fill-gray-900'" :stroke-width="px * 1.5"
        :data-testid="`sketch-point-${index}`" @pointerdown.stop="grab($event, index)"
      />
    </svg>

    <div class="px-2 py-1.5 space-y-1.5 border-t border-gray-200 dark:border-gray-700">
      <!-- As high whatever it holds: the drawing above must not move under the pointer. -->
      <div class="h-8 flex items-center">
      <p v-if="drawing" class="text-gray-500">
        {{ fr ? 'Cliquez les points l’un après l’autre, puis le premier pour fermer.' : 'Click the points one after the other, then the first one to close.' }}
      </p>
      <div v-else-if="picked !== null && points[picked]" class="w-full flex items-center gap-1">
        <label v-for="axis in ([0, 1] as const)" :key="axis" class="flex items-center gap-1">
          <span class="font-mono font-bold" :class="axis ? 'text-green-600' : 'text-red-500'">{{ 'XY'[axis] }}</span>
          <DsNumberInput
            :model-value="points[picked]![axis]" size="xs" class="w-16 px-1.5" :step="snap" :min="-MAX_DESIGN_SIZE" :max="MAX_DESIGN_SIZE" :data-testid="`sketch-${'xy'[axis]}`"
            @update:model-value="(value: number | undefined) => type(axis, value)"
          />
        </label>
        <DsButton size="xs" :variant="points[picked]![2] ? 'solid' : 'soft'" color="neutral" data-testid="sketch-curve" @click="toggleCurve(picked)">{{ fr ? 'Courbe' : 'Curve' }}</DsButton>
        <DsButton size="xs" variant="ghost" color="error" icon="i-heroicons-trash" class="ml-auto" :disabled="points.length <= 3" :title="fr ? 'Supprimer le point' : 'Delete the point'" data-testid="sketch-delete" @click="removePoint()" />
      </div>
      <p v-else class="text-gray-500">
        {{ fr ? 'Glissez un point ; cliquez un rond pour en ajouter un ; double-cliquez pour une courbe.' : 'Drag a point; click a dot to add one; double-click for a curve.' }}
      </p>
      </div>
      <p v-if="refused" class="text-red-600" role="alert">{{ fr ? 'Ce contour n’a pas de surface.' : 'This outline has no surface.' }}</p>
      <div class="flex gap-1">
        <DsButton size="xs" variant="soft" color="neutral" icon="i-ri-pencil-line" data-testid="sketch-redraw" @click="drawing ? giveUp() : redraw()">
          {{ drawing ? (fr ? 'Garder l’ancien contour' : 'Keep the old outline') : (fr ? 'Redessiner' : 'Draw again') }}
        </DsButton>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import type { DesignItem, SketchPoint } from '~/types/design';
import type { DesignSketchDesk } from '~/lib/design/course/desk';
import { MAX_DESIGN_SIZE, MAX_SKETCH_POINTS } from '~/types/design';
import { type Flat, flatBox, flatten, sketchPoints } from '~/lib/design/outline';

/**
 * Draws the outline of a sketch, in millimetres. Each change is applied to the
 * object at once: it can be undone, and a course or a live shows it like any
 * other. Its height is the Z size of the object.
 */
const props = defineProps<{
  item: DesignItem;
  snap: number;
  locale: 'fr' | 'en';
  /** Gives the object these points, from its centre. Returns where its new centre is, or null when it was refused. */
  apply: (points: SketchPoint[]) => Flat | null;
  /** Replay of a course: the panel as the instructor had it. */
  shown?: DesignSketchDesk | null;
}>();
/** How the panel stands, for a course; null when it goes. */
const emit = defineEmits<{ desk: [sketch: DesignSketchDesk | null] }>();

const fr = computed(() => props.locale === 'fr');
const svg = ref<SVGSVGElement>();
/** The points in the drawing, which stays still while the centre of the object moves. */
const points = ref<SketchPoint[]>([]);
/** Where the centre of the object is in the drawing. */
let centre: Flat = [0, 0];
/** The outline and the size this panel gave last: anything else comes from elsewhere (undo, someone in a live, the size typed in). */
let known = '';
const picked = ref<number | null>(null);
const drawing = ref(false);
const refused = ref(false);
const view = ref({ x: 0, y: 0, half: 20 });

const state = () => JSON.stringify([props.item.props?.points, props.item.size[0], props.item.size[1]]);
const tidy = (value: number) => Math.round(value * 100) / 100;
const toGrid = (value: number) => tidy(Math.round(value / props.snap) * props.snap);

function load() {
  points.value = sketchPoints(props.item).map(([x, y, curve]) => {
    const [px, py] = [tidy(x + centre[0]), tidy(y + centre[1])];
    return curve ? [px, py, 1] : [px, py];
  });
  known = state();
  if (picked.value !== null && picked.value >= points.value.length) picked.value = null;
}

function fit() {
  const box = flatBox([[...flatten(points.value), ...points.value.map(([x, y]): Flat => [x, y])]]);
  if (!box) return;
  view.value = {
    x: (box.min[0] + box.max[0]) / 2, y: (box.min[1] + box.max[1]) / 2,
    half: Math.max(box.max[0] - box.min[0], box.max[1] - box.min[1], 2) * 0.62,
  };
}
const zoom = (by: number) => { view.value = { ...view.value, half: Math.min(1000, Math.max(1, view.value.half * by)) }; };

if (!props.shown) {
  load();
  fit();
}
watch(() => props.shown, (shown) => {
  if (!shown) return;
  points.value = shown.points.map(point => [...point]);
  picked.value = shown.picked;
  drawing.value = shown.drawing;
  refused.value = shown.refused;
  view.value = { ...shown.view };
}, { immediate: true });
watch([points, picked, drawing, refused, view], () => {
  if (props.shown) return;
  emit('desk', { points: points.value.map(point => [...point]), picked: picked.value, drawing: drawing.value, refused: refused.value, view: { ...view.value } });
}, { deep: true, immediate: true });
onBeforeUnmount(() => { if (!props.shown) emit('desk', null); });
watch(state, (now) => {
  if (props.shown) return;
  if (now !== known && !drag && !drawing.value) load();
});

function commit() {
  const moved = props.apply(points.value.map(([x, y, curve]) => (curve ? [x - centre[0], y - centre[1], 1] : [x - centre[0], y - centre[1]])));
  refused.value = moved === null;
  if (moved) {
    centre = [centre[0] + moved[0], centre[1] + moved[1]];
    known = state();
  } else load();
}

// ------------------------------------------------------------------ What is drawn

/** The size of a pixel of the screen, in millimetres. */
const px = computed(() => view.value.half * 2 / 318);
const line = (list: Flat[], closed = true) => list.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${-y}`).join('') + (closed && list.length > 2 ? 'Z' : '');
const path = computed(() => (drawing.value ? line(points.value.map(([x, y]): Flat => [x, y]), false) : line(flatten(points.value))));
const around = (index: number) => points.value[(index + points.value.length) % points.value.length]!;
const ties = computed(() => points.value.map((point, i) => (point[2]
  ? line([[around(i - 1)[0], around(i - 1)[1]], [point[0], point[1]], [around(i + 1)[0], around(i + 1)[1]]], false) : '')).join(''));
const middles = computed(() => (points.value.length >= MAX_SKETCH_POINTS ? [] : points.value.map((point, index): { index: number; at: Flat } => {
  const next = around(index + 1);
  return { index, at: [(point[0] + next[0]) / 2, (point[1] + next[1]) / 2] };
})));

const gridStep = computed(() => [0.1, 0.5, 1, 5, 10, 50, 100, 500].find(step => view.value.half * 2 / step <= 24) ?? 500);
const ticks = (middle: number) => {
  const step = gridStep.value;
  const first = Math.ceil((middle - view.value.half) / step);
  return Array.from({ length: Math.floor((middle + view.value.half) / step) - first + 1 }, (_, i) => tidy((first + i) * step));
};
const gridX = computed(() => ticks(view.value.x));
const gridY = computed(() => ticks(view.value.y));

// ------------------------------------------------------------------ Gestures

let drag: { index: number; moved: boolean } | null = null;

function pointAt(event: PointerEvent): Flat {
  const box = svg.value!.getBoundingClientRect();
  const { x, y, half } = view.value;
  const limit = (value: number) => Math.min(MAX_DESIGN_SIZE / 2, Math.max(-MAX_DESIGN_SIZE / 2, toGrid(value)));
  return [limit(x - half + (event.clientX - box.left) / box.width * half * 2), limit(y + half - (event.clientY - box.top) / box.height * half * 2)];
}

function grab(event: PointerEvent, index: number) {
  if (drawing.value) {
    if (index === 0 && points.value.length >= 3) close();
    return;
  }
  svg.value?.focus();
  svg.value?.setPointerCapture(event.pointerId);
  picked.value = index;
  drag = { index, moved: false };
}

function insert(event: PointerEvent, index: number, at: Flat) {
  points.value.splice(index + 1, 0, [toGrid(at[0]), toGrid(at[1])]);
  grab(event, index + 1);
  drag!.moved = true;
}

function onBackground(event: PointerEvent) {
  svg.value?.focus();
  if (!drawing.value) {
    picked.value = null;
    return;
  }
  if (points.value.length < MAX_SKETCH_POINTS) points.value.push(pointAt(event));
}

function onMove(event: PointerEvent) {
  if (!drag) return;
  const [x, y] = pointAt(event);
  const before = points.value[drag.index]!;
  if (before[0] === x && before[1] === y) return;
  drag.moved = true;
  points.value[drag.index] = before[2] ? [x, y, 1] : [x, y];
}

function onUp() {
  const was = drag;
  drag = null;
  if (was?.moved) commit();
}

function type(axis: 0 | 1, value: number | undefined) {
  if (picked.value === null || value === undefined) return;
  const next = [...points.value[picked.value]!] as SketchPoint;
  if (next[axis] === value) return;
  next[axis] = value;
  points.value[picked.value] = next;
  commit();
}

/** The drawing holds the pointer while a point is dragged, so it is also what a double click reaches. */
function onDouble() {
  if (picked.value !== null) toggleCurve(picked.value);
}

function toggleCurve(index: number) {
  if (drawing.value) return;
  const [x, y, curve] = points.value[index]!;
  points.value[index] = curve ? [x, y] : [x, y, 1];
  commit();
}

function removePoint() {
  if (picked.value === null || points.value.length <= 3) return;
  points.value.splice(picked.value, 1);
  picked.value = null;
  commit();
}

function redraw() {
  drawing.value = true;
  refused.value = false;
  picked.value = null;
  points.value = [];
}

function close() {
  drawing.value = false;
  commit();
}

function giveUp() {
  drawing.value = false;
  load();
}

/** The keys that would act on the whole object act on the point here. */
function onKey(event: KeyboardEvent) {
  if ((event.target as HTMLElement).closest('input')) return;
  if (event.key === 'Escape' && drawing.value) giveUp();
  else if (event.key === 'Escape' && picked.value !== null) picked.value = null;
  else if ((event.key === 'Delete' || event.key === 'Backspace') && drawing.value) points.value.pop();
  else if ((event.key === 'Delete' || event.key === 'Backspace') && picked.value !== null) removePoint();
  else return;
  event.preventDefault();
  event.stopPropagation();
}
</script>
