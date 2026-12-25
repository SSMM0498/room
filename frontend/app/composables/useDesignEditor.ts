import type { ShallowRef } from 'vue';
import type { DesignBox, DesignItem, DesignModel, DesignShapeKind, SketchPoint, Vec3 } from '~/types/design';
import type { DesignKernel } from '~/lib/design/kernel';
import type { ItemChange } from '~/components/design/DesignViewport.vue';
import type { AlignMode } from '~/lib/design/model';
import { templateOf } from '~/lib/design/templates';
import { applyModelPatch, diffModel } from '~/lib/design/course/state';
import type { ModelPatch } from '~/lib/design/course/types';
import { type Flat, setSketch } from '~/lib/design/outline';
import { withStep } from '~/lib/design/live/merge';
import {
  addMesh, addOpening, addShape, addTemplate, alignItems, clone, DesignLimitError, dropItems, duplicateItems, emptyModel, groupItems, itemOf, moveItems,
  removeItems, round, tidyItem, topLevel, ungroupItems, unionBox,
} from '~/lib/design/model';

/**
 * The model on screen and what can be done to it: every action of the 3D
 * workshop, with undo and redo. The view and the panels only call these.
 *
 * `frozen` is true while nothing may change (a course is being watched).
 */
export function useDesignEditor(kernel: ShallowRef<DesignKernel | null>, frozen: () => boolean, onLimit: (reason: string) => void) {
  const model = ref<DesignModel>(emptyModel());
  const selection = ref<string[]>([]);
  const undoStack = ref<string[]>([]);
  const redoStack = ref<string[]>([]);
  /** The model before the drag in progress. */
  let baseline: string | null = null;

  const selected = computed(() => selection.value.map(id => itemOf(model.value, id)).filter((item): item is DesignItem => !!item && !item.parent));
  const single = computed(() => selected.value.length === 1 ? selected.value[0]! : null);

  function remember(before: string) {
    if (before === JSON.stringify(model.value)) return;
    undoStack.value.push(before);
    if (undoStack.value.length > 150) undoStack.value.shift();
    redoStack.value = [];
  }

  /** Runs a change and keeps what was there before, to undo it. */
  function act(change: () => void): boolean {
    if (frozen()) return false;
    const before = JSON.stringify(model.value);
    try {
      change();
    } catch (error) {
      if (!(error instanceof DesignLimitError)) throw error;
      model.value = JSON.parse(before) as DesignModel;
      onLimit(error.message);
      return false;
    }
    remember(before);
    return true;
  }

  function keepSelection() {
    selection.value = selection.value.filter(id => itemOf(model.value, id) && !itemOf(model.value, id)!.parent);
  }

  function undo() {
    if (frozen() || undoStack.value.length === 0) return;
    redoStack.value.push(JSON.stringify(model.value));
    model.value = JSON.parse(undoStack.value.pop()!) as DesignModel;
    keepSelection();
  }

  function redo() {
    if (frozen() || redoStack.value.length === 0) return;
    undoStack.value.push(JSON.stringify(model.value));
    model.value = JSON.parse(redoStack.value.pop()!) as DesignModel;
    keepSelection();
  }

  /** Replaces the whole model: another one is opened. */
  function open(next: DesignModel) {
    model.value = clone(next);
    selection.value = [];
    undoStack.value = [];
    redoStack.value = [];
    baseline = null;
  }

  // ----------------------------------------------- With others, during a live

  /**
   * Brings the model to this one, changed by someone else, touching only what
   * differs: a drag in progress goes on. `patch` is what they changed, which
   * undoing one's own actions must not take back.
   */
  function merge(next: DesignModel, patch?: ModelPatch) {
    const change = diffModel(model.value, next);
    if (change) applyModelPatch(model.value, change);
    if (patch) patchHistory(patch);
    keepSelection();
  }

  /** Puts someone else's change in every step of the history. */
  function patchHistory(patch: ModelPatch) {
    const patched = (text: string) => {
      const kept = JSON.parse(text) as DesignModel;
      return JSON.stringify(withStep(kept, patch) ?? kept);
    };
    undoStack.value = undoStack.value.map(patched);
    redoStack.value = redoStack.value.map(patched);
    if (baseline !== null) baseline = patched(baseline);
  }

  function boxes(): Record<string, DesignBox> {
    return kernel.value?.boxes(model.value) ?? {};
  }

  // ---------------------------------------------------------------- From the view

  /** What the mouse changes, as it changes it. The whole drag is undone at once. */
  function applyChanges(changes: ItemChange[], phase: 'drag' | 'end') {
    if (frozen()) return;
    if (changes.length && baseline === null) baseline = JSON.stringify(model.value);
    for (const change of changes) {
      const item = itemOf(model.value, change.id);
      if (!item || item.locked || item.parent) continue;
      if (change.pos) item.pos = change.pos;
      if (change.rot) item.rot = change.rot;
      if (change.size && item.kind !== 'template') item.size = change.size;
      tidyItem(item);
    }
    if (phase === 'end' && baseline !== null) {
      remember(baseline);
      baseline = null;
    }
  }

  function select(ids: string[]) {
    selection.value = ids.filter(id => itemOf(model.value, id) && !itemOf(model.value, id)!.parent);
  }

  // ---------------------------------------------------------------- Actions

  /** A free place near `at`: a new shape does not hide in the one before. */
  function freeSpot(at: [number, number]): [number, number] {
    const taken = new Set(topLevel(model.value).map(item => `${item.pos[0]},${item.pos[1]}`));
    let [x, y] = at;
    for (let tries = 0; tries < 40 && taken.has(`${x},${y}`); tries++) {
      x += 25;
      if ((tries + 1) % 8 === 0) {
        x = at[0];
        y -= 25;
      }
    }
    return [x, y];
  }

  function add(kind: DesignShapeKind, at: [number, number], hole: boolean, exact = false): DesignItem | null {
    let made: DesignItem | null = null;
    act(() => {
      made = addShape(model.value, kind, exact ? at : freeSpot(at), hole);
    });
    if (made) selection.value = [(made as DesignItem).id];
    return made;
  }

  /** Brings a shape read from a file. */
  function bring(mesh: { data: string; size: Vec3 }, name: string, at: [number, number], hole: boolean): DesignItem | null {
    let made: DesignItem | null = null;
    act(() => {
      made = addMesh(model.value, mesh, name, freeSpot(at), hole);
    });
    if (made) selection.value = [(made as DesignItem).id];
    return made;
  }

  /** Gives a sketch another outline (mm, from its centre). Returns where its new centre is, or null when nothing could be made of it. */
  function sketch(id: string, points: SketchPoint[]): Flat | null {
    let centre: Flat | null = null;
    act(() => {
      const item = itemOf(model.value, id);
      if (item?.kind === 'sketch' && !item.locked) centre = setSketch(item, points);
    });
    return centre;
  }

  /** Brings an electronic part at its real size. */
  function addPart(ref: string, at: [number, number], exact = false): DesignItem | null {
    const template = templateOf(ref);
    if (!template) return null;
    let made: DesignItem | null = null;
    act(() => {
      made = addTemplate(model.value, template, exact ? at : freeSpot(at));
    });
    if (made) selection.value = [(made as DesignItem).id];
    return made;
  }

  /** Adds the holes the picked template needs: the one named, or all of them. They are picked, ready to be grouped. */
  function addOpenings(locale: 'fr' | 'en', only?: string) {
    const item = single.value;
    const template = item?.kind === 'template' ? templateOf(item.props?.ref) : undefined;
    if (!item || !template) return;
    const made: string[] = [];
    if (act(() => {
      for (const opening of template.openings) {
        if (only && opening.id !== only) continue;
        made.push(addOpening(model.value, item, opening.shape, locale === 'fr' ? opening.nameFr : opening.nameEn).id);
      }
    }) && made.length) selection.value = made;
  }

  function remove() {
    if (selection.value.length === 0) return;
    act(() => removeItems(model.value, selection.value));
    keepSelection();
  }

  function duplicate() {
    if (selection.value.length === 0) return;
    let copies: string[] = [];
    if (act(() => {
      copies = duplicateItems(model.value, selection.value, [10, -10, 0]);
    })) selection.value = copies;
  }

  function group() {
    const members = selected.value.filter(item => item.kind !== 'template' && !item.locked);
    if (members.length < 2 || !kernel.value) return;
    const box = kernel.value.groupBox(model.value, members) ?? unionBox(members.map(item => kernel.value!.boxOf(model.value, item)));
    if (!box) return;
    let made: DesignItem | null = null;
    if (act(() => {
      made = groupItems(model.value, members.map(item => item.id), box);
    }) && made) selection.value = [(made as DesignItem).id];
  }

  function ungroup() {
    const groups = selected.value.filter(item => item.kind === 'group' && !item.locked);
    if (groups.length === 0) return;
    const freed: string[] = [];
    if (act(() => {
      for (const item of groups) freed.push(...ungroupItems(model.value, item.id));
    })) selection.value = freed;
  }

  function align(axis: 0 | 1 | 2, mode: AlignMode) {
    if (selected.value.length < 2) return;
    const measured = boxes();
    act(() => alignItems(model.value, selection.value, measured, axis, mode));
  }

  function drop() {
    if (selection.value.length === 0) return;
    const measured = boxes();
    act(() => dropItems(model.value, selection.value, measured));
  }

  function nudge(delta: Vec3) {
    if (selection.value.length === 0) return;
    act(() => moveItems(model.value, selection.value, delta));
  }

  function selectAll() {
    if (frozen()) return;
    selection.value = topLevel(model.value).map(item => item.id);
  }

  /** Changes one object from the panel. A new height keeps the object standing where it stands. */
  function edit(id: string, change: (item: DesignItem) => void) {
    act(() => {
      const item = itemOf(model.value, id);
      if (!item) return;
      const before = kernel.value?.boxOf(model.value, item);
      const size = JSON.stringify(item.size);
      change(item);
      tidyItem(item);
      if (before && JSON.stringify(item.size) !== size) {
        const after = kernel.value?.boxOf(model.value, item);
        if (after) item.pos[2] = round(item.pos[2] + before.min[2] - after.min[2]);
      }
    });
  }

  return reactive({
    model, selection, selected, single, undoStack, redoStack,
    undo, redo, open, merge, patchHistory, boxes, applyChanges, select,
    add, bring, sketch, addPart, addOpenings, remove, duplicate, group, ungroup, align, drop, nudge, selectAll, edit,
  });
}
