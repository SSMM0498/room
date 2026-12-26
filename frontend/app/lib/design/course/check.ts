/* eslint-disable @typescript-eslint/no-explicit-any -- untrusted JSON is validated field by field */
import { DESIGN_KINDS, MAX_DESIGN_ITEMS, type DesignModel } from '../../../types/design';
import { checkItem, checkMeshes, checkModel } from '../model';
import { TEMPLATE_REFS } from '../templates';
import { designDeskOk } from './desk';
import { DESIGN_INTENTS } from './types';

/**
 * Whether what a browser sent of a 3D course (a recording, or the events of a
 * live) is something the player knows how to show. Run by the server, and by the
 * workshop on a file someone gives it.
 */

const isObject = (value: unknown): value is Record<string, any> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const DESIGN_ACTIONS = new Set(['model', 'ui:select', 'ui:camera', 'ui:tool', 'ui:pointer', 'ui:draft', 'ui:measure', 'ui:desk', 'ui:click', 'ui:intent', 'ui:peer']);
const DESIGN_TOOLS = new Set(['move', 'rotate', 'size', 'measure']);
const isId = (value: unknown) => typeof value === 'string' && /^[\w-]{1,24}$/.test(value);
const isPoint = (value: unknown, length = 3) =>
  Array.isArray(value) && value.length === length && value.every(v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e6);
const isIds = (value: unknown, max: number) => Array.isArray(value) && value.length <= max && value.every(isId);
export const isPointer = (value: unknown) => value === null || (isObject(value) && (isPoint(value.p)
  || (typeof value.on === 'string' && value.on.length <= 40 && Number.isFinite(value.x) && Number.isFinite(value.y))));

const isDraft = (p: unknown) => isObject(p) && isPoint(p.at, 2)
  && (p.kind === 'template' ? TEMPLATE_REFS.has(p.ref) : (DESIGN_KINDS as readonly string[]).includes(p.kind) && p.kind !== 'group');
const isMeasure = (p: unknown) => isObject(p) && isPoint(p.a) && (p.b === undefined || isPoint(p.b));
const isPeer = (peer: unknown) => isObject(peer)
  && typeof peer.name === 'string' && peer.name.length <= 60 && Number.isFinite(peer.n) && isPointer(peer.pointer);

/** What a state of a 3D course says of the workshop around the model. */
export function designUiOk(ui: unknown): boolean {
  if (!isObject(ui)) return false;
  return isIds(ui.selection, MAX_DESIGN_ITEMS)
    && DESIGN_TOOLS.has(ui.tool)
    && (ui.camera === null || (isObject(ui.camera) && isPoint(ui.camera.p) && isPoint(ui.camera.t)))
    && isPointer(ui.pointer)
    && (ui.draft === undefined || ui.draft === null || isDraft(ui.draft))
    && (ui.measure === undefined || ui.measure === null || isMeasure(ui.measure))
    && (ui.desk === undefined || designDeskOk(ui.desk))
    && (ui.peers === undefined || (isObject(ui.peers) && Object.keys(ui.peers).length <= 200
      && Object.entries(ui.peers).every(([id, peer]) => isId(id) && isPeer(peer))));
}

/** Whether one event of a 3D course is something the player knows how to show. */
export function designEventOk(event: unknown): boolean {
  if (!isObject(event) || !DESIGN_ACTIONS.has(event.a)) return false;
  const p = event.p;
  switch (event.a) {
    case 'model':
      return isObject(p)
        && (p.s === undefined || (Array.isArray(p.s) && p.s.length <= MAX_DESIGN_ITEMS && p.s.every((item: unknown) => checkItem(item, TEMPLATE_REFS) !== null)))
        && (p.d === undefined || isIds(p.d, MAX_DESIGN_ITEMS))
        && (p.m === undefined || checkMeshes(p.m) !== null)
        && (p.o === undefined || (isIds(p.o, MAX_DESIGN_ITEMS) && new Set(p.o).size === p.o.length));
    case 'ui:select':
      return isObject(p) && isIds(p.ids, MAX_DESIGN_ITEMS);
    case 'ui:camera':
      return isObject(p) && isPoint(p.p) && isPoint(p.t);
    case 'ui:tool':
      return isObject(p) && DESIGN_TOOLS.has(p.tool);
    case 'ui:pointer':
      return isPointer(p);
    case 'ui:draft':
      return p === null || isDraft(p);
    case 'ui:measure':
      return p === null || isMeasure(p);
    case 'ui:desk':
      return designDeskOk(p);
    case 'ui:click':
      return true;
    case 'ui:intent':
      return isObject(p) && (DESIGN_INTENTS as readonly string[]).includes(p.k);
    case 'ui:peer':
      return isObject(p) && isId(p.id) && (p.peer === null || isPeer(p.peer));
    default:
      return false;
  }
}

/** A 3D course holds no more events than this: about ten hours of an instructor who never stops. */
export const MAX_DESIGN_EVENTS = 400_000;

/** Checks a whole recording. Gives the model it ends on, and every name ever given to an object. */
export function checkDesignRecording(json: Record<string, any>, duration: number): { problem: string } | { ended: DesignModel; names: string[]; eventCount: number } {
  if (json.format !== 1) return { problem: 'unsupported-format' };
  const stateOk = (state: unknown) => isObject(state) && designUiOk(state.ui) && !('problem' in checkModel(state.model, TEMPLATE_REFS));
  if (!stateOk(json.initial)) return { problem: 'bad-state' };
  const events: any[] = Array.isArray(json.events) ? json.events : [];
  if (events.length > MAX_DESIGN_EVENTS) return { problem: 'too-many-events' };

  // The model is followed from one event to the next: it never grows past what a
  // model may hold, and what the course ends on is read here, not from a state
  // the browser says it kept. Every name ever given goes to the pre-sort.
  const items = new Map<string, any>(json.initial.model.items.map((item: any) => [item.id, item]));
  const names = new Set<string>();
  // What is written on a part is read by everyone, as its name is.
  const name = (item: any) => { for (const text of [item.name, item.props?.text]) if (typeof text === 'string' && text) names.add(text); };
  items.forEach(name);
  let last = 0;
  for (const event of events) {
    const t = isObject(event) ? event.t : NaN;
    if (!Number.isFinite(t) || t < last || t > duration || !designEventOk(event)) return { problem: 'bad-event' };
    last = t;
    if (event.a !== 'model') continue;
    for (const id of event.p.d ?? []) items.delete(id);
    for (const item of event.p.s ?? []) {
      items.set(item.id, item);
      name(item);
    }
    if (items.size > MAX_DESIGN_ITEMS) return { problem: 'too-many-items' };
  }
  const ended = checkModel({ format: 1, unit: 'mm', items: [...items.values()] }, TEMPLATE_REFS);
  if ('problem' in ended) return { problem: 'bad-event' };
  const snapshots: any[] = Array.isArray(json.snapshots) ? json.snapshots : [];
  if (snapshots.length > 20_000) return { problem: 'too-many-snapshots' };
  for (const snapshot of snapshots) {
    if (!isObject(snapshot) || !Number.isFinite(snapshot.t) || !Number.isInteger(snapshot.i) || snapshot.i < 0 || snapshot.i > events.length
      || !stateOk(snapshot.state)) return { problem: 'bad-state' };
  }
  return { ended: ended.model, names: [...names], eventCount: events.length };
}
