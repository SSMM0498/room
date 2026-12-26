import type { DesignItem, DesignModel } from '../../../types/design';
import { dropUnusedMeshes, usedMeshes } from '../model';
import { diffList, patchList } from '../../arduino/course/state';
import type { DesignCourseState, DesignEvent, DesignRecording, ModelPatch } from './types';
import { DESIGN_COURSE_FORMAT, DESIGN_COURSE_KIND } from './types';

/**
 * The state of a 3D course and the rules that move it from one event to the
 * next. Recording and playback share this file, so what playback rebuilds is by
 * construction what the instructor had.
 */

export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function initialDesignState(model: DesignModel): DesignCourseState {
  return {
    model: clone(model),
    ui: { selection: [], camera: null, tool: 'move', pointer: null },
  };
}

/** Fills a starting state with anything an older or hand-made file left out. */
export function normalizeDesignState(initial: DesignCourseState): DesignCourseState {
  const base = initialDesignState(initial.model);
  return { ...base, ...initial, ui: { ...base.ui, ...initial.ui } };
}

/** What changed between two models, or null when nothing did. */
export function diffModel(before: DesignModel, after: DesignModel): ModelPatch | null {
  const items = diffList(before.items, after.items);
  const patch: ModelPatch = {};
  if (items.set.length) patch.s = clone(items.set);
  if (items.del.length) patch.d = items.del;
  if (items.order) patch.o = items.order;
  const brought = Object.entries(usedMeshes(after)).filter(([name]) => !before.meshes?.[name]);
  if (brought.length) patch.m = Object.fromEntries(brought);
  return Object.keys(patch).length > 0 ? patch : null;
}

/** Applies a patch to a model, in place. */
export function applyModelPatch(model: DesignModel, patch: ModelPatch): void {
  model.items = patchList<DesignItem>(model.items, patch.s, patch.d, patch.o);
  // Their name says what they hold: those already there are the same.
  if (patch.m) model.meshes = { ...patch.m, ...model.meshes };
  dropUnusedMeshes(model);
}

/** Applies one event to a state, in place. An event that shows something for an instant changes nothing. */
export function applyDesignEvent(state: DesignCourseState, event: DesignEvent): void {
  switch (event.a) {
    case 'model':
      applyModelPatch(state.model, event.p);
      break;
    case 'ui:select':
      state.ui.selection = event.p.ids.slice();
      break;
    case 'ui:camera':
      state.ui.camera = clone(event.p);
      break;
    case 'ui:tool':
      state.ui.tool = event.p.tool;
      break;
    case 'ui:pointer':
      state.ui.pointer = event.p ? clone(event.p) : null;
      break;
    case 'ui:draft':
      if (event.p) state.ui.draft = clone(event.p);
      else delete state.ui.draft;
      break;
    case 'ui:measure':
      if (event.p) state.ui.measure = clone(event.p);
      else delete state.ui.measure;
      break;
    case 'ui:desk':
      state.ui.desk = { ...state.ui.desk, ...clone(event.p) };
      break;
    case 'ui:peer': {
      const peers = Object.fromEntries(Object.entries(state.ui.peers ?? {}).filter(([id]) => id !== event.p.id));
      if (event.p.peer) peers[event.p.id] = clone(event.p.peer);
      if (Object.keys(peers).length) state.ui.peers = peers;
      else delete state.ui.peers;
      break;
    }
    case 'ui:click':
    case 'ui:intent':
      break;
  }
}

/** Number of events dated `t` or before: the index of the first one that is still to come. */
export function eventIndexAfter(events: ReadonlyArray<{ t: number }>, t: number): number {
  let low = 0;
  let high = events.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (events[middle]!.t <= t) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** The state of the course at time `t`: the closest earlier snapshot, then the events since. */
export function designStateAt(recording: DesignRecording, t: number): { state: DesignCourseState; index: number } {
  let from = 0;
  let base = recording.initial;
  for (const snapshot of recording.snapshots) {
    if (snapshot.t > t) break;
    from = snapshot.i;
    base = snapshot.state;
  }
  const state = clone(base);
  const meshes = { ...recording.initial.model.meshes };
  for (let i = 0; i < from; i++) {
    const event = recording.events[i]!;
    if (event.a === 'model' && event.p.m) Object.assign(meshes, event.p.m);
  }
  if (Object.keys(meshes).length) {
    state.model.meshes = meshes;
    dropUnusedMeshes(state.model);
  }
  const index = eventIndexAfter(recording.events, t);
  for (let i = from; i < index; i++) applyDesignEvent(state, recording.events[i]!);
  return { state, index: Math.max(from, index) };
}

/** A state to keep among the snapshots of a recording: the triangles brought from files are already in its events. */
export function snapshotOf(state: DesignCourseState): DesignCourseState {
  const { meshes: _meshes, ...model } = state.model;
  return clone({ ...state, model });
}

/** Whether a document read from a file or a server looks like a 3D course this version can play. */
export function isDesignRecording(value: unknown): value is DesignRecording {
  if (!value || typeof value !== 'object') return false;
  const doc = value as Partial<DesignRecording>;
  return doc.kind === DESIGN_COURSE_KIND
    && doc.format === DESIGN_COURSE_FORMAT
    && typeof doc.duration === 'number'
    && Array.isArray(doc.events)
    && Array.isArray(doc.snapshots)
    && Array.isArray(doc.chapters)
    && !!doc.initial
    && doc.initial.model?.format === 1
    && Array.isArray(doc.initial.model.items);
}
