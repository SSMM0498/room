/* eslint-disable @typescript-eslint/no-explicit-any -- untrusted JSON is validated field by field */
import { DESIGN_KINDS, MAX_DESIGN_ITEMS } from '../../../types/design';
import { checkItem } from '../model';
import { TEMPLATE_REFS } from '../templates';
import { DESIGN_INTENTS } from './types';

/**
 * Whether what a browser sent of a 3D course (a recording, or the events of a
 * live) is something the player knows how to show. Run by the server.
 */

const isObject = (value: unknown): value is Record<string, any> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const DESIGN_ACTIONS = new Set(['model', 'ui:select', 'ui:camera', 'ui:tool', 'ui:pointer', 'ui:draft', 'ui:measure', 'ui:click', 'ui:intent', 'ui:peer']);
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
