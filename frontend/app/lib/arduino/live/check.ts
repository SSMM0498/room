/* eslint-disable @typescript-eslint/no-explicit-any -- untrusted JSON is validated field by field */
import { checkSlide, type Slide } from '../../slides/format';
import { LIVE_SLIDES, type LiveOp, type LiveStage, type LiveTouch, recentPrograms } from './protocol';
import { deskOk } from '../course/desk';
import { traceOk } from '../sim/debug';
import type { CourseProgram, CourseState } from '../course/types';
import { COMPONENT_CATALOG, MAX_PARTS, MAX_WIRES } from '../parts';

/**
 * What a browser sent during a live, checked by the server before anyone else
 * receives it. Each function returns a clean copy, or null.
 */

/** More than the 100,000 that compile: a program too long must still be seen, and can then be shortened. */
const MAX_CODE = 400_000;
const MAX_BLOCKS = 500_000;
/** The Uno holds 32 KB: about 91,000 characters of Intel HEX. */
const MAX_PROGRAM = 100_000;
const TYPES = new Set<string>(['arduino-uno', ...COMPONENT_CATALOG.map(item => item.type)]);

const isObject = (value: unknown): value is Record<string, any> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 60 && value !== '__proto__';
const isPin = (value: unknown): value is string => typeof value === 'string' && value.length <= 80 && value.includes(':');
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) < 1e7;

function checkPart(part: unknown) {
  if (!isObject(part) || !isId(part.id) || !TYPES.has(part.type) || !isNumber(part.x) || !isNumber(part.y) || ![0, 90, 180, 270].includes(part.rot)) return null;
  const props: Record<string, unknown> = {};
  if (isObject(part.props)) {
    for (const [key, value] of Object.entries(part.props).slice(0, 20)) {
      if (isId(key) && (isNumber(value) || typeof value === 'boolean' || (typeof value === 'string' && value.length <= 40))) props[key] = value;
    }
  }
  return { id: part.id, type: part.type, x: part.x, y: part.y, rot: part.rot, ...(isObject(part.props) ? { props } : {}) };
}

function checkWire(wire: unknown) {
  if (!isObject(wire) || !isId(wire.id) || !isPin(wire.from) || !isPin(wire.to) || typeof wire.color !== 'string' || wire.color.length > 40) return null;
  if (!Array.isArray(wire.bends) || wire.bends.length > 100) return null;
  if (!wire.bends.every((bend: unknown) => Array.isArray(bend) && bend.length === 2 && bend.every(isNumber))) return null;
  return {
    id: wire.id, from: wire.from, to: wire.to, color: wire.color, bends: wire.bends,
    ...(typeof wire.label === 'string' ? { label: wire.label.slice(0, 80) } : {}),
  };
}

/** A list where every item passes, or null. An absent list is an empty one. */
function all<T>(list: unknown, max: number, check: (item: unknown) => T | null): T[] | null {
  if (list === undefined) return [];
  if (!Array.isArray(list) || list.length > max) return null;
  const items = list.map(check);
  return items.includes(null) ? null : items as T[];
}

const id = (value: unknown) => (isId(value) ? value : null);

function checkBlocks(value: unknown) {
  if (!isObject(value) || (value.mode !== 'text' && value.mode !== 'blocks')) return null;
  if (JSON.stringify(value.blocks ?? null).length > MAX_BLOCKS) return null;
  return { mode: value.mode as 'text' | 'blocks', blocks: value.mode === 'blocks' ? value.blocks ?? null : null };
}

export function checkOp(op: unknown): LiveOp | null {
  if (!isObject(op)) return null;
  switch (op.k) {
    case 'run': case 'stop': case 'resume': case 'reset': case 'serial-clear':
      return { k: op.k };
    case 'press':
      return isId(op.id) ? { k: 'press', id: op.id, down: op.down === true } : null;
    case 'sensor': {
      if (!isId(op.id) || !isObject(op.patch)) return null;
      const entries = Object.entries(op.patch);
      return entries.length <= 10 && entries.every(([key, value]) => isId(key) && isNumber(value))
        ? { k: 'sensor', id: op.id, patch: Object.fromEntries(entries) } : null;
    }
    case 'serial':
      return typeof op.text === 'string' && op.text.length <= 1000 ? { k: 'serial', text: op.text } : null;
    case 'step': {
      const step = op.step;
      if (!isObject(step) || !isNumber(step.rev)) return null;
      const clean: Extract<LiveOp, { k: 'step' }>['step'] = { rev: step.rev };
      if (step.circuit !== undefined) {
        if (!isObject(step.circuit)) return null;
        const ps = all(step.circuit.ps, MAX_PARTS, checkPart);
        const ws = all(step.circuit.ws, MAX_WIRES, checkWire);
        const pd = all(step.circuit.pd, MAX_PARTS, id);
        const wd = all(step.circuit.wd, MAX_WIRES, id);
        if (!ps || !ws || !pd || !wd) return null;
        clean.circuit = {
          ...(ps.length ? { ps } : {}), ...(pd.length ? { pd } : {}),
          ...(ws.length ? { ws } : {}), ...(wd.length ? { wd } : {}),
        } as typeof clean.circuit;
      }
      if (step.code !== undefined) {
        if (!isObject(step.code) || !isNumber(step.code.o) || !isNumber(step.code.d) || typeof step.code.s !== 'string' || step.code.s.length > MAX_CODE) return null;
        clean.code = { o: Math.max(0, Math.floor(step.code.o)), d: Math.max(0, Math.floor(step.code.d)), s: step.code.s };
      }
      if (step.blocks !== undefined) {
        const blocks = checkBlocks(step.blocks);
        if (!blocks) return null;
        clean.blocks = blocks;
      }
      return { k: 'step', step: clean };
    }
    default:
      return null;
  }
}

export function checkTouch(touch: unknown): LiveTouch | null {
  if (!isObject(touch)) return null;
  const { pointer, sel } = touch;
  const point = isObject(pointer) && isNumber(pointer.x) && isNumber(pointer.y)
    ? { x: pointer.x, y: pointer.y, ...(isId(pointer.on) ? { on: pointer.on } : {}) } : null;
  return { pointer: point, sel: Array.isArray(sel) && sel.length === 2 && sel.every(isNumber) ? [Number(sel[0]), Number(sel[1])] : null };
}

export function checkProgram(id: unknown, program: unknown): CourseProgram | null {
  if (typeof id !== 'string' || !/^\w{1,20}$/.test(id) || !isObject(program) || typeof program.hex !== 'string' || program.hex.length > MAX_PROGRAM) return null;
  const memory = (value: any) => ({ used: Number(value?.used) || 0, max: Number(value?.max) || 0 });
  return { hex: program.hex, flash: memory(program.flash), ram: memory(program.ram) };
}

/** A whole workshop, sent when a live starts or when a learner shares their montage. */
export function checkStage(stage: unknown): LiveStage | null {
  if (!isObject(stage) || !isObject(stage.state) || !isObject(stage.programs)) return null;
  const { state } = stage;
  const montage = state.montage;
  if (!isObject(montage) || montage.format !== 1 || !isObject(montage.code) || typeof montage.code.text !== 'string' || montage.code.text.length > MAX_CODE) return null;
  if (!Array.isArray(montage.parts) || !Array.isArray(montage.wires) || !isObject(state.ui)) return null;
  const parts = all(montage.parts, MAX_PARTS, checkPart);
  const wires = all(montage.wires, MAX_WIRES, checkWire);
  const blocks = checkBlocks({ mode: montage.code.mode ?? 'text', blocks: montage.code.blocks });
  if (!parts || !wires || !blocks) return null;
  const code = { mode: blocks.mode, text: montage.code.text, ...(blocks.mode === 'blocks' ? { blocks: blocks.blocks } : {}) };
  const rev = isNumber(stage.rev) ? stage.rev : 0;
  const clean = { ...state, montage: { format: 1, parts, wires, code } } as unknown as CourseState;
  const programs: Record<string, CourseProgram> = {};
  for (const [id, program] of Object.entries(recentPrograms(stage.programs, clean))) {
    const checked = checkProgram(id, program);
    if (checked) programs[id] = checked;
  }
  const slides = Array.isArray(stage.slides)
    ? stage.slides.slice(-LIVE_SLIDES).map((slide: unknown) => (isObject(slide) ? checkSlide(slide.id, slide) : null)).filter((slide): slide is Slide => slide !== null) : [];
  return { state: clean, programs, rev, ...(slides.length > 0 ? { slides } : {}) };
}

const EVENTS = new Set([
  'circuit', 'code', 'blocks', 'code:sel', 'code:top', 'ui:tab', 'ui:select', 'ui:view', 'ui:pointer', 'ui:draft', 'ui:desk', 'ui:click',
  'ui:intent', 'ui:peer', 'ui:serial-clear', 'compile', 'sim:start', 'sim:stop', 'sim:press', 'sim:release', 'sim:sensor',
  'sim:serial', 'sim:reset', 'sim:clock', 'sim:view', 'sim:out',
]);

const isOffset = (value: unknown) => isNumber(value) && Number.isInteger(value) && value >= 0;
/** An order names each item once: repeated ones would multiply the circuit. */
const isOrder = (value: unknown) => value === undefined || (Array.isArray(value) && new Set(value).size === value.length);

/**
 * The events the server applies to the montage it keeps. A small one must not make
 * a large montage: a negative offset would copy the program into itself.
 */
function checkChange(event: Record<string, any>): boolean {
  const { a, p } = event;
  if (a === 'code') return isObject(p) && isOffset(p.o) && isOffset(p.d) && typeof p.s === 'string';
  if (a === 'blocks') return checkBlocks(p) !== null;
  if (a === 'ui:desk') return deskOk(p);
  if (a === 'sim:view') return isObject(p) && traceOk(p, true);
  if (a === 'sim:clock') return event.h === undefined || event.h === 1;
  if (a !== 'circuit') return true;
  return isObject(p) && isOrder(p.po) && isOrder(p.wo)
    && !!all(p.ps, MAX_PARTS, checkPart) && !!all(p.ws, MAX_WIRES, checkWire) && !!all(p.pd, MAX_PARTS, id) && !!all(p.wd, MAX_WIRES, id);
}

/** Events have the shape of a recording's: like a published recording, their content is the author's responsibility. */
export function checkEvents(events: unknown): boolean {
  return Array.isArray(events) && events.length <= 5000 && events.every(event => checkEvent(event) && isNumber(event.t));
}

export function checkEvent(event: unknown): event is Record<string, any> & { t: number } {
  return isObject(event) && EVENTS.has(event.a) && Number.isFinite(event.t) && checkChange(event);
}

/** A montage every component and wire of which the workshop knows. */
export function montageOk(montage: unknown): boolean {
  return isObject(montage) && montage.format === 1 && isObject(montage.code) && typeof montage.code.text === 'string'
    && Array.isArray(montage.parts) && !!all(montage.parts, MAX_PARTS, checkPart)
    && Array.isArray(montage.wires) && !!all(montage.wires, MAX_WIRES, checkWire);
}
