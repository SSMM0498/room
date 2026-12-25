/* eslint-disable @typescript-eslint/no-explicit-any -- untrusted JSON is validated field by field */
import type { ChapterSummary, CheckpointSummary, PartLine } from '#shared/types/school';

/**
 * What the school keeps of a recording or a montage, extracted without
 * trusting the upload: pure functions, unit-tested (tests/school).
 */

export const RECORDING_KIND = 'room-arduino-course';
/** Types that are the base of every circuit, not something a course "uses". */
const BASE_PARTS = new Set(['arduino-uno', 'breadboard']);
export const MAX_MONTAGE_BYTES = 2 * 1024 * 1024;

export interface RecordingSummary {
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

export function summarizeRecording(json: unknown): RecordingSummary {
  if (!isObject(json) || json.kind !== RECORDING_KIND) throw new RecordingError('not-a-recording');
  if (json.format !== 1 && json.format !== 2) throw new RecordingError('unsupported-format');
  const duration = Number(json.duration);
  if (!Number.isFinite(duration) || duration < 0) throw new RecordingError('bad-duration');

  const chapters: ChapterSummary[] = (Array.isArray(json.chapters) ? json.chapters : [])
    .filter((c: any) => isObject(c) && typeof c.title === 'string' && Number.isFinite(Number(c.t)))
    .map((c: any) => ({ title: c.title.slice(0, 200), at: Math.round(Number(c.t)) }));
  const checkpoints: CheckpointSummary[] = (Array.isArray(json.checkpoints) ? json.checkpoints : [])
    .filter((c: any) => isObject(c) && typeof c.id === 'string' && Number.isFinite(Number(c.t)))
    .map((c: any) => ({ id: c.id, title: String(c.title ?? '').slice(0, 200), at: Math.round(Number(c.t)) }));

  // The last full state shows the circuit as the course ends; it is what a
  // learner will have built by then.
  const snapshots: any[] = Array.isArray(json.snapshots) ? json.snapshots : [];
  const lastState = snapshots.length ? snapshots[snapshots.length - 1]?.state : undefined;
  const montage = lastState?.montage ?? json.initial?.montage;
  const code = isObject(montage) && isObject(montage.code) && typeof montage.code.text === 'string' ? montage.code.text : '';

  return {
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
