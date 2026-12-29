import type { ArduinoMontage, SimulationSnapshot } from '~/types/arduino';
import type {
  CircuitPatch,
  CodeEdit,
  CourseEvent,
  CourseRecording,
  CourseState,
  SimRun,
  SimView,
  SimViewPatch,
} from './types';
import { COURSE_KIND } from './types';

/**
 * The state of a course and the rules that move it from one event to the next.
 *
 * Recording and playback share this file: the recorder applies each event it
 * emits to its own copy of the state, so what playback rebuilds is by
 * construction what the instructor had.
 */

const CYCLES_PER_MILLI = 16_000;
/** The serial monitor's text is cut back to `KEEP_OUT_CHARS` when it passes `MAX_OUT_CHARS`. */
const MAX_OUT_CHARS = 200_000;
const KEEP_OUT_CHARS = 150_000;

export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function initialCourseState(montage: ArduinoMontage, out = ''): CourseState {
  return {
    montage: clone(montage),
    ui: { tab: 'problems', parts: [], wires: [], view: null, pointer: null, sel: null, top: 1 },
    compile: null,
    sim: null,
    out,
  };
}

/**
 * Fills a recording's starting state with anything an older or hand-made file
 * left out (a missing `ui`, `compile`, …), so playback never reads an
 * undefined field. The montage must be there — a recording without one is
 * rejected before it reaches here (`isValidRecording`).
 */
export function normalizeInitialState(initial: CourseState): CourseState {
  const base = initialCourseState(initial.montage, initial.out ?? '');
  return {
    ...base,
    ...initial,
    ui: { ...base.ui, ...initial.ui },
  };
}

// ------------------------------------------------------------------ Circuit

export interface Identified { id: string }

export function diffList<T extends Identified>(before: T[], after: T[]): { set: T[]; del: string[]; order: string[] | null } {
  const previous = new Map(before.map(item => [item.id, JSON.stringify(item)]));
  const kept = new Set(after.map(item => item.id));
  const set = after.filter(item => previous.get(item.id) !== JSON.stringify(item));
  const del = before.filter(item => !kept.has(item.id)).map(item => item.id);

  // The order the patch gives without help: survivors in place, newcomers at the end.
  const added = new Set(after.filter(item => !previous.has(item.id)).map(item => item.id));
  const natural = [
    ...before.filter(item => kept.has(item.id)).map(item => item.id),
    ...after.filter(item => added.has(item.id)).map(item => item.id),
  ];
  const wanted = after.map(item => item.id);
  const sameOrder = natural.length === wanted.length && natural.every((id, index) => id === wanted[index]);
  return { set, del, order: sameOrder ? null : wanted };
}

export function patchList<T extends Identified>(list: T[], set?: T[], del?: string[], order?: string[]): T[] {
  let next = list;
  if (del?.length) {
    const removed = new Set(del);
    next = next.filter(item => !removed.has(item.id));
  }
  if (set?.length) {
    next = next.slice();
    for (const item of set) {
      const index = next.findIndex(existing => existing.id === item.id);
      if (index >= 0) next[index] = clone(item);
      else next.push(clone(item));
    }
  }
  if (order) {
    const byId = new Map(next.map(item => [item.id, item]));
    next = order.map(id => byId.get(id)).filter((item): item is T => item !== undefined);
  }
  return next;
}

/** What changed between two circuits, or null when nothing did. */
export function diffCircuit(before: ArduinoMontage, after: ArduinoMontage): CircuitPatch | null {
  const parts = diffList(before.parts, after.parts);
  const wires = diffList(before.wires, after.wires);
  const patch: CircuitPatch = {};
  if (parts.set.length) patch.ps = clone(parts.set);
  if (parts.del.length) patch.pd = parts.del;
  if (parts.order) patch.po = parts.order;
  if (wires.set.length) patch.ws = clone(wires.set);
  if (wires.del.length) patch.wd = wires.del;
  if (wires.order) patch.wo = wires.order;
  return Object.keys(patch).length > 0 ? patch : null;
}

/** Applies a circuit patch to a montage, in place. */
export function applyCircuitPatch(montage: ArduinoMontage, patch: CircuitPatch): void {
  if (patch.ps || patch.pd || patch.po) montage.parts = patchList(montage.parts, patch.ps, patch.pd, patch.po);
  if (patch.ws || patch.wd || patch.wo) montage.wires = patchList(montage.wires, patch.ws, patch.wd, patch.wo);
}

/**
 * Where two montages differ, as paths (`parts[2].x`, `notes`); empty when they
 * are the same. It looks at every field, known or not: this is how a field added
 * to the montage and forgotten by the recorder gets noticed.
 */
export function montageGaps(real: ArduinoMontage, copy: ArduinoMontage): string[] {
  const gaps: string[] = [];
  const compare = (a: unknown, b: unknown, path: string) => {
    if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
      const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>];
      for (const key of new Set([...Object.keys(x), ...Object.keys(y)])) {
        compare(x[key], y[key], Array.isArray(a) ? `${path}[${key}]` : path ? `${path}.${key}` : key);
      }
    } else if ((a ?? null) !== (b ?? null)) {
      gaps.push(path);
    }
  };
  // The blocks left over from a program that went back to text are not part of it any more.
  const comparable = (montage: ArduinoMontage) => {
    const mode = montage.code.mode ?? 'text';
    return { ...montage, code: { ...montage.code, mode, blocks: mode === 'blocks' ? montage.code.blocks : null } };
  };
  compare(comparable(real), comparable(copy), '');
  return gaps;
}

// --------------------------------------------------------------------- Code

/** The smallest single edit that turns `before` into `after`, or null when they are equal. */
export function diffText(before: string, after: string): CodeEdit | null {
  if (before === after) return null;
  const max = Math.min(before.length, after.length);
  let start = 0;
  while (start < max && before.charCodeAt(start) === after.charCodeAt(start)) start++;
  let end = 0;
  while (
    end < max - start
    && before.charCodeAt(before.length - 1 - end) === after.charCodeAt(after.length - 1 - end)
  ) end++;
  return { o: start, d: before.length - start - end, s: after.slice(start, after.length - end) };
}

export function applyCodeEdit(text: string, edit: CodeEdit): string {
  return text.slice(0, edit.o) + edit.s + text.slice(edit.o + edit.d);
}

// ---------------------------------------------- What the simulation shows

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** A copy with every number rounded to two decimals. */
function rounded<T>(value: T): T {
  if (typeof value === 'number') return round2(value) as T;
  if (Array.isArray(value)) return value.map(rounded) as T;
  if (value && typeof value === 'object') {
    const copy: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) copy[key] = rounded(item);
    return copy as T;
  }
  return value;
}

/** What a snapshot of the simulation shows, rounded. */
export function viewOf(snapshot: SimulationSnapshot): SimView {
  return {
    ledL: snapshot.ledL,
    ledTX: snapshot.ledTX,
    ledRX: snapshot.ledRX,
    baud: snapshot.serialBaud,
    volts: rounded(snapshot.pinVoltages),
    overload: { ...snapshot.pinOverload },
    parts: rounded(snapshot.componentVisuals),
    problems: clone(snapshot.problems),
    ...(snapshot.trace ? { trace: { ...snapshot.trace }, vars: clone(snapshot.vars ?? {}) } : {}),
  };
}

function diffMap<T>(before: Record<string, T>, after: Record<string, T>): Record<string, T | null> | null {
  const changes: Record<string, T | null> = {};
  for (const [key, value] of Object.entries(after)) {
    if (!(key in before) || JSON.stringify(before[key]) !== JSON.stringify(value)) changes[key] = value;
  }
  for (const key of Object.keys(before)) {
    if (!(key in after)) changes[key] = null;
  }
  return Object.keys(changes).length > 0 ? changes : null;
}

function patchMap<T>(before: Record<string, T>, changes: Record<string, T | null>): Record<string, T> {
  // A new object: whoever displays it sees that it changed.
  const next = { ...before };
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) Reflect.deleteProperty(next, key);
    else next[key] = value;
  }
  return next;
}

const EMPTY_VIEW: SimView = { ledL: false, ledTX: false, ledRX: false, baud: 0, volts: {}, overload: {}, parts: {}, problems: [] };

/** What changed between two views, or null when nothing did. `before` is absent right after a launch. */
export function diffView(before: SimView | undefined, after: SimView): SimViewPatch | null {
  const from = before ?? EMPTY_VIEW;
  const patch: SimViewPatch = {};
  if (from.ledL !== after.ledL) patch.ledL = after.ledL;
  if (from.ledTX !== after.ledTX) patch.ledTX = after.ledTX;
  if (from.ledRX !== after.ledRX) patch.ledRX = after.ledRX;
  if (from.baud !== after.baud) patch.baud = after.baud;
  const volts = diffMap(from.volts, after.volts);
  if (volts) patch.volts = volts;
  if (JSON.stringify(from.overload) !== JSON.stringify(after.overload)) patch.overload = { ...after.overload };
  const parts = diffMap(from.parts, after.parts);
  if (parts) patch.parts = clone(parts);
  if (JSON.stringify(from.problems) !== JSON.stringify(after.problems)) patch.problems = clone(after.problems);
  if (after.trace && JSON.stringify(from.trace) !== JSON.stringify(after.trace)) patch.trace = { ...after.trace };
  const vars = after.vars && diffMap(from.vars ?? {}, after.vars);
  if (vars) patch.vars = clone(vars);
  if (Object.keys(patch).length > 0) return patch;
  // The very first view is recorded even when everything is off: it says the simulation is showing.
  return before ? null : {};
}

/** The view after a patch. Returns a new view and leaves `before` as it was. */
export function applyViewPatch(before: SimView | undefined, patch: SimViewPatch): SimView {
  const from = before ?? EMPTY_VIEW;
  const trace = patch.trace ? { ...patch.trace } : from.trace;
  const vars = patch.vars ? patchMap(from.vars ?? {}, clone(patch.vars)) : from.vars;
  return {
    ledL: patch.ledL ?? from.ledL,
    ledTX: patch.ledTX ?? from.ledTX,
    ledRX: patch.ledRX ?? from.ledRX,
    baud: patch.baud ?? from.baud,
    volts: patch.volts ? patchMap(from.volts, patch.volts) : from.volts,
    overload: patch.overload ? { ...patch.overload } : from.overload,
    parts: patch.parts ? patchMap(from.parts, clone(patch.parts)) : from.parts,
    problems: patch.problems ? clone(patch.problems) : from.problems,
    ...(trace ? { trace } : {}),
    ...(vars ? { vars } : {}),
  };
}

/** The serial monitor's text after the program printed `chunk`. Very long outputs lose their oldest lines. */
export function appendOutput(text: string, chunk: string): string {
  const next = text + chunk;
  if (next.length <= MAX_OUT_CHARS) return next;
  const cut = next.indexOf('\n', next.length - KEEP_OUT_CHARS);
  return cut >= 0 ? next.slice(cut + 1) : next.slice(next.length - KEEP_OUT_CHARS);
}

/** True for the events that empty the serial monitor. */
export function emptiesOutput(event: CourseEvent): boolean {
  return event.a === 'sim:start' || event.a === 'sim:reset' || event.a === 'ui:serial-clear';
}

// ------------------------------------------------------------------- Events

/** Applies one event to a state, in place. */
export function applyEvent(state: CourseState, event: CourseEvent): void {
  switch (event.a) {
    case 'circuit':
      applyCircuitPatch(state.montage, event.p);
      break;
    case 'code': {
      state.montage.code.text = applyCodeEdit(state.montage.code.text, event.p);
      const caret = event.p.o + event.p.s.length;
      state.ui.sel = [caret, caret];
      break;
    }
    case 'blocks':
      state.montage.code.mode = event.p.mode;
      if (event.p.mode === 'blocks') state.montage.code.blocks = clone(event.p.blocks);
      else delete state.montage.code.blocks;
      break;
    case 'code:sel':
      state.ui.sel = [event.p.a, event.p.h];
      break;
    case 'code:top':
      state.ui.top = event.p.line;
      break;
    case 'ui:tab':
      state.ui.tab = event.p.tab;
      break;
    case 'ui:select':
      state.ui.parts = event.p.parts.slice();
      state.ui.wires = event.p.wires.slice();
      break;
    case 'ui:view':
      state.ui.view = { ...event.p };
      break;
    case 'ui:pointer':
      state.ui.pointer = event.p ? { ...event.p } : null;
      break;
    case 'ui:desk':
      state.ui.desk = { ...state.ui.desk, ...clone(event.p) };
      break;
    case 'ui:draft':
      if (event.p) state.ui.draft = clone(event.p);
      else delete state.ui.draft;
      break;
    case 'ui:peer': {
      // A new object: whoever displays it sees that it changed.
      const peers = { ...state.ui.peers };
      if (event.p.peer) peers[event.p.id] = clone(event.p.peer);
      else Reflect.deleteProperty(peers, event.p.id);
      if (Object.keys(peers).length > 0) state.ui.peers = peers;
      else delete state.ui.peers;
      break;
    }
    case 'compile':
      state.compile = clone(event.p);
      break;
    case 'ui:serial-clear':
      state.out = '';
      break;
    case 'sim:start':
      state.sim = { program: event.p.program, pressed: [] };
      state.out = '';
      break;
    case 'sim:stop':
      state.sim = null;
      break;
    case 'sim:view':
      if (state.sim) state.sim.view = applyViewPatch(state.sim.view, event.p);
      break;
    case 'sim:out':
      state.out = appendOutput(state.out ?? '', event.p.s);
      break;
    case 'sim:press':
      if (state.sim && !state.sim.pressed.includes(event.p.id)) state.sim.pressed.push(event.p.id);
      break;
    case 'sim:release':
      if (state.sim) state.sim.pressed = state.sim.pressed.filter(id => id !== event.p.id);
      break;
    case 'sim:reset':
      if (state.sim) state.sim.pressed = [];
      state.out = '';
      break;
    default:
      break;
  }
}

/** Index of the first event later than `t`. */
export function eventIndexAfter(events: CourseEvent[], t: number): number {
  let low = 0;
  let high = events.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (events[middle]!.t <= t) low = middle + 1;
    else high = middle;
  }
  return low;
}

/**
 * The state of the course at time `t`: the closest earlier snapshot, then the
 * events between it and `t`. Returns the state and the number of events applied.
 */
export function stateAt(recording: CourseRecording, t: number): { state: CourseState; index: number } {
  let from = 0;
  let base = recording.initial;
  let outFrom: number | undefined;
  for (const snapshot of recording.snapshots) {
    if (snapshot.t > t) break;
    from = snapshot.i;
    base = snapshot.state;
    outFrom = snapshot.outFrom;
  }
  const state = clone(base);
  if (outFrom !== undefined) {
    // The snapshot left the serial monitor's text out: read it again from where it was last emptied.
    let out = outFrom === 0 ? (recording.initial.out ?? '') : '';
    for (let i = outFrom; i < from; i++) {
      const event = recording.events[i]!;
      if (event.a === 'sim:out') out = appendOutput(out, event.p.s);
      else if (emptiesOutput(event)) out = '';
    }
    state.out = out;
  }
  const index = eventIndexAfter(recording.events, t);
  for (let i = from; i < index; i++) applyEvent(state, recording.events[i]!);
  return { state, index: Math.max(from, index) };
}

// -------------------------------------------------------- Simulation runs

/** Finds every run of the simulation in a recording, with its gestures and its clock. */
export function indexSimRuns(recording: CourseRecording): SimRun[] {
  const runs: SimRun[] = [];
  const state = clone(recording.initial);
  let open: SimRun | null = null;
  let epoch = 0;

  recording.events.forEach((event, index) => {
    applyEvent(state, event);
    switch (event.a) {
      case 'sim:start':
        if (open) open.endT = event.t;
        epoch = 0;
        open = {
          startIndex: index,
          startT: event.t,
          endT: recording.duration,
          program: event.p.program,
          montage: clone(state.montage),
          eeprom: event.p.eeprom ?? null,
          items: [],
          times: [],
          clock: [{ t: event.t, e: 0, c: 0 }],
        };
        runs.push(open);
        break;
      case 'sim:stop':
        if (open) open.endT = event.t;
        open = null;
        break;
      case 'sim:press':
      case 'sim:release':
        open?.items.push({ c: event.c, kind: event.a === 'sim:press' ? 'press' : 'release', id: event.p.id });
        open?.times.push(event.t);
        break;
      case 'sim:sensor':
        open?.items.push({ c: event.c, kind: 'sensor', id: event.p.id, patch: event.p.patch });
        open?.times.push(event.t);
        break;
      case 'sim:serial':
        open?.items.push({ c: event.c, kind: 'serial', bytes: event.p.bytes });
        open?.times.push(event.t);
        break;
      case 'sim:reset':
        if (open) {
          open.items.push({ c: event.c, kind: 'reset' });
          open.times.push(event.t);
          open.clock.push({ t: event.t, e: epoch, c: event.c });
          epoch++;
          open.clock.push({ t: event.t, e: epoch, c: 0 });
        }
        break;
      case 'sim:clock':
        if (open && event.e === epoch) {
          const last = open.clock[open.clock.length - 1]!;
          // The clock never goes back: a late report is dropped.
          if (event.c >= last.c || last.e !== epoch) open.clock.push({ t: event.t, e: epoch, c: event.c, ...(event.h ? { h: event.h } : {}) });
        }
        break;
      default:
        break;
    }
  });
  return runs;
}

/** The run in progress at time `t`, if any. */
export function runAt(runs: SimRun[], t: number): SimRun | null {
  for (const run of runs) {
    if (run.startT <= t && t < run.endT) return run;
  }
  return null;
}

/**
 * Where the simulation of a run was at time `t`: the number of resets so far and
 * the processor cycle. Between two reports the simulation is taken to run at
 * real speed, without passing the next report; a program stopped at a line
 * (`held`) stays there, and `gestures` counts what had been done by then.
 */
export function simTargetAt(run: SimRun, t: number): { epoch: number; cycles: number; held?: true; gestures?: number } {
  const clock = run.clock;
  let at = 0;
  for (let i = 0; i < clock.length; i++) {
    if (clock[i]!.t <= t) at = i;
    else break;
  }
  const point = clock[at]!;
  if (point.h) return { epoch: point.e, cycles: point.c, held: true, gestures: run.times.filter(time => time <= t).length };
  let cycles = point.c + Math.max(0, t - point.t) * CYCLES_PER_MILLI;
  const next = clock[at + 1];
  if (next && next.e === point.e) cycles = Math.min(cycles, next.c);
  return { epoch: point.e, cycles: Math.round(cycles) };
}

// ------------------------------------------------------------- Validation

/** Checks that a document read from a file or a server is a course this version can play. */
export function isCourseRecording(value: unknown): value is CourseRecording {
  if (!value || typeof value !== 'object') return false;
  const doc = value as Partial<CourseRecording>;
  return doc.kind === COURSE_KIND
    && (doc.format === 1 || doc.format === 2)
    && typeof doc.duration === 'number'
    && Array.isArray(doc.events)
    && Array.isArray(doc.snapshots)
    && Array.isArray(doc.chapters)
    && !!doc.initial
    && doc.initial.montage?.format === 1
    && Array.isArray(doc.initial.montage.parts)
    && Array.isArray(doc.initial.montage.wires)
    && typeof doc.programs === 'object';
}
