/* eslint-disable @typescript-eslint/no-explicit-any -- untrusted JSON is validated field by field */
import type { ChapterSummary, CheckpointSummary, PartLine, Workshop } from '#shared/types/school';
import { checkItem, checkModel } from '../../app/lib/design/model';
import { DESIGN_KINDS, MAX_DESIGN_ITEMS } from '../../app/types/design';
import { DESIGN_INTENTS } from '../../app/lib/design/course/types';
import { TEMPLATE_REFS } from '../../app/lib/design/templates';

/**
 * What the school keeps of a recording or a montage, extracted without
 * trusting the upload: pure functions, unit-tested (tests/school).
 */

export const RECORDING_KIND = 'room-arduino-course';
export const DESIGN_RECORDING_KIND = 'room-design-course';
/** A 3D course holds no more events than this: about ten hours of an instructor who never stops. */
export const MAX_DESIGN_EVENTS = 400_000;
/** Types that are the base of every circuit, not something a course "uses". */
const BASE_PARTS = new Set(['arduino-uno', 'breadboard']);
export const MAX_MONTAGE_BYTES = 2 * 1024 * 1024;

export interface RecordingSummary {
  /** The workshop the recording was made in: its `kind` says it. */
  workshop: Workshop;
  duration: number;
  chapters: ChapterSummary[];
  checkpoints: CheckpointSummary[];
  parts: PartLine[];
  eventCount: number;
  /** Titles and code text, for the pre-sort. */
  texts: string[];
}

export class RecordingError extends Error {}

const isObject = (value: unknown): value is Record<string, any> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Part lines of a montage document, the board and breadboard left out. */
export function partLines(montage: unknown): PartLine[] {
  const parts = isObject(montage) && Array.isArray(montage.parts) ? montage.parts : [];
  const counts = new Map<string, number>();
  for (const part of parts) {
    const type = isObject(part) ? part.type : undefined;
    if (typeof type !== 'string' || BASE_PARTS.has(type)) continue;
    counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  return [...counts].map(([type, count]) => ({ type, label: type, count }));
}

/** The chapters and checkpoints of a recording of either workshop. */
function marksOf(json: Record<string, any>): { chapters: ChapterSummary[]; checkpoints: CheckpointSummary[] } {
  const chapters: ChapterSummary[] = (Array.isArray(json.chapters) ? json.chapters : [])
    .filter((c: any) => isObject(c) && typeof c.title === 'string' && Number.isFinite(Number(c.t)))
    .map((c: any) => ({ title: c.title.slice(0, 200), at: Math.round(Number(c.t)) }));
  const checkpoints: CheckpointSummary[] = (Array.isArray(json.checkpoints) ? json.checkpoints : [])
    .filter((c: any) => isObject(c) && typeof c.id === 'string' && Number.isFinite(Number(c.t)))
    .map((c: any) => ({ id: c.id, title: String(c.title ?? '').slice(0, 200), at: Math.round(Number(c.t)) }));
  return { chapters, checkpoints };
}

const DESIGN_ACTIONS = new Set(['model', 'ui:select', 'ui:camera', 'ui:tool', 'ui:pointer', 'ui:draft', 'ui:measure', 'ui:click', 'ui:intent', 'ui:peer']);
const DESIGN_TOOLS = new Set(['move', 'rotate', 'size', 'measure']);
const isId = (value: unknown) => typeof value === 'string' && /^[\w-]{1,24}$/.test(value);
const isPoint = (value: unknown, length = 3) =>
  Array.isArray(value) && value.length === length && value.every(v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e6);
const isIds = (value: unknown, max: number) => Array.isArray(value) && value.length <= max && value.every(isId);
const isPointer = (value: unknown) => value === null || (isObject(value) && (isPoint(value.p)
  || (typeof value.on === 'string' && value.on.length <= 40 && Number.isFinite(value.x) && Number.isFinite(value.y))));

const isDraft = (p: unknown) => isObject(p) && isPoint(p.at, 2)
  && (p.kind === 'template' ? TEMPLATE_REFS.has(p.ref) : (DESIGN_KINDS as readonly string[]).includes(p.kind) && p.kind !== 'group');
const isMeasure = (p: unknown) => isObject(p) && isPoint(p.a) && (p.b === undefined || isPoint(p.b));
const isPeer = (peer: unknown) => isObject(peer)
  && typeof peer.name === 'string' && peer.name.length <= 60 && Number.isFinite(peer.n) && isPointer(peer.pointer);

/** What a state of a 3D course says of the workshop around the model. */
function designUiOk(ui: unknown): boolean {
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
function designEventOk(event: unknown): boolean {
  if (!isObject(event) || !DESIGN_ACTIONS.has(event.a)) return false;
  const p = event.p;
  switch (event.a) {
    case 'model':
      return isObject(p)
        && (p.s === undefined || (Array.isArray(p.s) && p.s.length <= MAX_DESIGN_ITEMS && p.s.every((item: unknown) => checkItem(item, TEMPLATE_REFS) !== null)))
        && (p.d === undefined || isIds(p.d, MAX_DESIGN_ITEMS))
        && (p.o === undefined || isIds(p.o, MAX_DESIGN_ITEMS));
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

/**
 * A recording of the 3D workshop. Its states and every event are checked: what
 * is stored here is played in other people's browsers.
 */
function summarizeDesignRecording(json: Record<string, any>, duration: number): RecordingSummary {
  if (json.format !== 1) throw new RecordingError('unsupported-format');
  const stateOk = (state: unknown) => isObject(state) && designUiOk(state.ui) && !('problem' in checkModel(state.model, TEMPLATE_REFS));
  if (!stateOk(json.initial)) throw new RecordingError('bad-state');
  const events: any[] = Array.isArray(json.events) ? json.events : [];
  if (events.length > MAX_DESIGN_EVENTS) throw new RecordingError('too-many-events');

  // The model is followed from one event to the next: it never grows past what a
  // model may hold, and what the course ends on is read here, not from a state
  // the browser says it kept. Every name ever given goes to the pre-sort.
  const items = new Map<string, any>(json.initial.model.items.map((item: any) => [item.id, item]));
  const names = new Set<string>(designTexts(json.initial.model));
  let last = 0;
  for (const event of events) {
    const t = isObject(event) ? event.t : NaN;
    if (!Number.isFinite(t) || t < last || t > duration || !designEventOk(event)) throw new RecordingError('bad-event');
    last = t;
    if (event.a !== 'model') continue;
    for (const id of event.p.d ?? []) items.delete(id);
    for (const item of event.p.s ?? []) {
      items.set(item.id, item);
      if (typeof item.name === 'string' && item.name) names.add(item.name);
    }
    if (items.size > MAX_DESIGN_ITEMS) throw new RecordingError('too-many-items');
  }
  const ended = checkModel({ format: 1, unit: 'mm', items: [...items.values()] }, TEMPLATE_REFS);
  if ('problem' in ended) throw new RecordingError('bad-event');
  const snapshots: any[] = Array.isArray(json.snapshots) ? json.snapshots : [];
  if (snapshots.length > 20_000) throw new RecordingError('too-many-snapshots');
  for (const snapshot of snapshots) {
    if (!isObject(snapshot) || !Number.isFinite(snapshot.t) || !Number.isInteger(snapshot.i) || snapshot.i < 0 || snapshot.i > events.length
      || !stateOk(snapshot.state)) throw new RecordingError('bad-state');
  }
  const { chapters, checkpoints } = marksOf(json);
  return {
    workshop: 'design',
    duration: Math.round(duration),
    chapters,
    checkpoints,
    parts: designLines(ended.model),
    eventCount: events.length,
    texts: [...chapters.map(c => c.title), ...checkpoints.map(c => c.title), ...names],
  };
}

export function summarizeRecording(json: unknown): RecordingSummary {
  if (!isObject(json) || (json.kind !== RECORDING_KIND && json.kind !== DESIGN_RECORDING_KIND)) throw new RecordingError('not-a-recording');
  const duration = Number(json.duration);
  if (!Number.isFinite(duration) || duration < 0) throw new RecordingError('bad-duration');
  if (json.kind === DESIGN_RECORDING_KIND) return summarizeDesignRecording(json, duration);
  if (json.format !== 1 && json.format !== 2) throw new RecordingError('unsupported-format');

  const { chapters, checkpoints } = marksOf(json);

  // The last full state shows the circuit as the course ends; it is what a
  // learner will have built by then.
  const snapshots: any[] = Array.isArray(json.snapshots) ? json.snapshots : [];
  const lastState = snapshots.length ? snapshots[snapshots.length - 1]?.state : undefined;
  const montage = lastState?.montage ?? json.initial?.montage;
  const code = isObject(montage) && isObject(montage.code) && typeof montage.code.text === 'string' ? montage.code.text : '';

  return {
    workshop: 'arduino',
    duration: Math.round(duration),
    chapters,
    checkpoints,
    parts: partLines(montage),
    eventCount: Array.isArray(json.events) ? json.events.length : 0,
    texts: [...chapters.map(c => c.title), ...checkpoints.map(c => c.title), code],
  };
}

export function parseRecording(text: string): RecordingSummary {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new RecordingError('not-json');
  }
  return summarizeRecording(json);
}

/**
 * Checks a montage document before it is stored. Returns an error code, or
 * null when it is valid.
 */
export function validateMontageDocument(circuit: unknown): string | null {
  if (!isObject(circuit) || circuit.format !== 1) return 'bad-format';
  if (!Array.isArray(circuit.parts) || !Array.isArray(circuit.wires)) return 'bad-parts';
  if (!isObject(circuit.code) || typeof circuit.code.text !== 'string') return 'bad-code';
  if (Buffer.byteLength(JSON.stringify(circuit), 'utf8') >= MAX_MONTAGE_BYTES) return 'too-large';
  return null;
}

/** The workshop of a montage, a course or a live: the records made before the 3D workshop have none. */
export function workshopOf(record: object | null | undefined): Workshop {
  return (record as { workshop?: unknown } | null | undefined)?.workshop === 'design' ? 'design' : 'arduino';
}

/** The workshop a request names. Anything else than the 3D one is the Arduino one. */
export function workshopNamed(value: unknown): Workshop {
  return value === 'design' ? 'design' : 'arduino';
}

/**
 * Checks a 3D model before it is stored, field by field. Returns the model with
 * only what the workshop knows, or the reason it is refused.
 */
export function validateDesignDocument(document: unknown): { document: unknown } | { problem: string } {
  const checked = checkModel(document, TEMPLATE_REFS);
  if ('problem' in checked) return checked;
  if (Buffer.byteLength(JSON.stringify(checked.model), 'utf8') >= MAX_MONTAGE_BYTES) return { problem: 'too-large' };
  return { document: checked.model };
}

/** Checks the document of a montage of either workshop. What is stored is `document`. */
export function validateWorkshopDocument(workshop: Workshop, document: unknown): { document: unknown } | { problem: string } {
  if (workshop === 'design') return validateDesignDocument(document);
  const problem = validateMontageDocument(document);
  return problem ? { problem } : { document };
}

/** What a 3D model is made of, by kind of object: holes and templates are not something it "uses". */
export function designLines(model: unknown): PartLine[] {
  const items = isObject(model) && Array.isArray(model.items) ? model.items : [];
  const counts = new Map<string, number>();
  for (const item of items) {
    if (!isObject(item) || typeof item.kind !== 'string' || item.parent || item.hole || item.kind === 'template') continue;
    counts.set(item.kind, (counts.get(item.kind) ?? 0) + 1);
  }
  return [...counts].map(([type, count]) => ({ type, label: type, count }));
}

/** The names given to the objects of a 3D model: the only free text in it. */
export function designTexts(model: unknown): string[] {
  const items = isObject(model) && Array.isArray(model.items) ? model.items : [];
  return items.map(item => (isObject(item) && typeof item.name === 'string' ? item.name : '')).filter(Boolean);
}
