/* eslint-disable @typescript-eslint/no-explicit-any -- untrusted JSON is validated field by field */
import type { ChapterSummary, CheckpointSummary, PartLine, Workshop } from '#shared/types/school';
import { recordingProblem } from '../../app/lib/arduino/course/check';
import { slideHasImage, slideTexts, type Slide } from '../../app/lib/slides/format';
import { checkModel } from '../../app/lib/design/model';
import { checkDesignRecording } from '../../app/lib/design/course/check';
import { TEMPLATE_REFS } from '../../app/lib/design/templates';

/**
 * What the school keeps of a recording or a montage, extracted without
 * trusting the upload: pure functions, unit-tested (tests/school).
 */

export const RECORDING_KIND = 'room-arduino-course';
export const DESIGN_RECORDING_KIND = 'room-design-course';
/** Types that are the base of every circuit, not something a course "uses". */
const BASE_PARTS = new Set(['arduino-uno', 'breadboard']);
export const MAX_MONTAGE_BYTES = 2 * 1024 * 1024;

export interface RecordingSummary {
  /** The workshop the recording was made in: its `kind` says it. */
  workshop: Workshop;
  /** It was taught live: the course is labelled as a replay. */
  live: boolean;
  duration: number;
  chapters: ChapterSummary[];
  checkpoints: CheckpointSummary[];
  parts: PartLine[];
  eventCount: number;
  /** Titles and code text, for the pre-sort. */
  texts: string[];
  slides: SlidesSummary;
}

/** What the pre-sort must know of the slides of a course. */
export interface SlidesSummary {
  count: number;
  /** All that can be read on them. */
  text: string;
  /** Those that hold an image, which the pre-sort cannot look at… */
  pictures: string[];
  /** …and those an administrator has let through. */
  seen: string[];
}

const NO_SLIDES: SlidesSummary = { count: 0, text: '', pictures: [], seen: [] };
/** More than any course says on its slides; past it the pre-sort reads no further. */
const MAX_SLIDE_TEXT = 60_000;

function slidesSummary(slides: Record<string, Slide> | undefined): SlidesSummary {
  if (!slides) return { ...NO_SLIDES };
  return {
    count: Object.keys(slides).length,
    text: slideTexts(slides).join('\n').slice(0, MAX_SLIDE_TEXT),
    pictures: Object.values(slides).filter(slideHasImage).map(slide => slide.id),
    seen: [],
  };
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

/**
 * A recording of the 3D workshop. Its states and every event are checked: what
 * is stored here is played in other people's browsers.
 */
function summarizeDesignRecording(json: Record<string, any>, duration: number): RecordingSummary {
  const read = checkDesignRecording(json, duration);
  if ('problem' in read) throw new RecordingError(read.problem);
  const { chapters, checkpoints } = marksOf(json);
  return {
    workshop: 'design',
    live: json.live === true,
    duration: Math.round(duration),
    chapters,
    checkpoints,
    parts: designLines(read.ended),
    eventCount: read.eventCount,
    texts: [...chapters.map(c => c.title), ...checkpoints.map(c => c.title), ...read.names],
    slides: { ...NO_SLIDES },
  };
}

export function summarizeRecording(json: unknown): RecordingSummary {
  if (!isObject(json) || (json.kind !== RECORDING_KIND && json.kind !== DESIGN_RECORDING_KIND)) throw new RecordingError('not-a-recording');
  const duration = Number(json.duration);
  if (!Number.isFinite(duration) || duration < 0) throw new RecordingError('bad-duration');
  if (json.kind === DESIGN_RECORDING_KIND) return summarizeDesignRecording(json, duration);
  if (json.format !== 1 && json.format !== 2) throw new RecordingError('unsupported-format');
  // Every event and state: what is stored here is played in other people's browsers.
  const problem = recordingProblem(json);
  if (problem) throw new RecordingError(problem);

  const { chapters, checkpoints } = marksOf(json);

  // The last full state shows the circuit as the course ends; it is what a
  // learner will have built by then.
  const snapshots: any[] = Array.isArray(json.snapshots) ? json.snapshots : [];
  const lastState = snapshots.length ? snapshots[snapshots.length - 1]?.state : undefined;
  const montage = lastState?.montage ?? json.initial?.montage;
  const code = isObject(montage) && isObject(montage.code) && typeof montage.code.text === 'string' ? montage.code.text : '';

  return {
    workshop: 'arduino',
    live: json.live === true,
    duration: Math.round(duration),
    chapters,
    checkpoints,
    parts: partLines(montage),
    eventCount: Array.isArray(json.events) ? json.events.length : 0,
    texts: [...chapters.map(c => c.title), ...checkpoints.map(c => c.title), code],
    slides: slidesSummary(json.slides),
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

/** The names given to the objects of a 3D model, and what is written on them: all the free text in it. */
export function designTexts(model: unknown): string[] {
  const items = isObject(model) && Array.isArray(model.items) ? model.items : [];
  return items.flatMap(item => (isObject(item) ? [item.name, isObject(item.props) ? item.props.text : ''] : []))
    .filter((text): text is string => typeof text === 'string' && text !== '');
}
