/* eslint-disable @typescript-eslint/no-explicit-any -- untrusted JSON is validated field by field */
import { slidesOk } from '../../slides/format';
import { checkEvent, checkProgram, montageOk } from '../live/check';
import { debugOk, traceOk } from '../sim/debug';
import { isCourseRecording } from './state';
import type { CourseChapter, CourseRecording, VoicePiece } from './types';

/**
 * Checks a course that comes from a file: anyone may have made it, or damaged it.
 */

const MAX_DURATION_MS = 24 * 3600 * 1000;

const isObject = (value: unknown): value is Record<string, any> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const isMemory = (value: unknown) => isObject(value) && isCount(value.used) && isCount(value.max);

/** What an event must carry for the player to apply it, by kind. The others need nothing. */
const CONTENT: Record<string, (p: Record<string, any>) => boolean> = {
  'code:sel': p => isCount(p.a) && isCount(p.h),
  'code:top': p => isCount(p.line),
  'ui:tab': p => ['problems', 'serial', 'vars'].includes(p.tab),
  'ui:select': p => Array.isArray(p.parts) && Array.isArray(p.wires),
  'ui:view': p => [p.cx, p.cy, p.w, p.h].every(Number.isFinite),
  'ui:intent': p => typeof p.k === 'string',
  'ui:peer': p => typeof p.id === 'string',
  'sim:press': p => typeof p.id === 'string',
  'sim:release': p => typeof p.id === 'string',
  'sim:sensor': p => typeof p.id === 'string' && isObject(p.patch),
  'sim:serial': p => Array.isArray(p.bytes),
  'sim:view': () => true,
  'sim:out': p => typeof p.s === 'string',
};
/** Those that may carry null: nothing is pointed at, placed or compiled any more. */
const NULLABLE = new Set(['ui:pointer', 'ui:draft', 'compile']);
const CYCLES = new Set(['sim:press', 'sim:release', 'sim:sensor', 'sim:serial', 'sim:reset', 'sim:clock']);

function stateProblem(state: unknown, programs: Record<string, unknown>, whole: boolean): string | null {
  if (!isObject(state) || !montageOk(state.montage)) return 'bad-state';
  const { ui, sim, compile } = state;
  // The starting state may miss what older recordings did not have: the player fills it in.
  if (whole ? !isObject(ui) || !Array.isArray(ui.parts) || !Array.isArray(ui.wires) : ui !== undefined && !isObject(ui)) return 'bad-state';
  if (sim && (!isObject(sim) || !Array.isArray(sim.pressed) || !Object.hasOwn(programs, sim.program))) return 'bad-state';
  if (sim?.view && !(isObject(sim.view) && traceOk(sim.view, false))) return 'bad-state';
  if (compile && !isObject(compile)) return 'bad-state';
  return null;
}

/** Why the course cannot be played, or null when it can. */
export function recordingProblem(json: unknown): string | null {
  if (!isCourseRecording(json)) return 'not-a-course';
  const { duration, programs, initial, events, snapshots, format } = json as unknown as Record<string, any>;
  if (!isCount(duration) || duration > MAX_DURATION_MS) return 'bad-duration';
  if (!isObject(programs)) return 'bad-programs';
  for (const [id, program] of Object.entries(programs)) {
    if (!checkProgram(id, program) || !isMemory(program.flash) || !isMemory(program.ram)) return 'bad-programs';
    if (program.debug !== undefined && !debugOk(program.debug)) return 'bad-programs';
  }
  if (!slidesOk((json as unknown as Record<string, any>).slides)) return 'bad-slides';
  const starting = stateProblem(initial, programs, false);
  if (starting) return starting;

  let last = 0;
  for (const event of events) {
    if (!checkEvent(event) || event.t < last) return 'bad-event';
    last = event.t;
    const { a, p } = event;
    if (NULLABLE.has(a)) {
      if (p !== null && !isObject(p)) return 'bad-event';
    } else if (CONTENT[a] && !(isObject(p) && CONTENT[a](p))) return 'bad-event';
    if (CYCLES.has(a) && !isCount(event.c)) return 'bad-event';
    if (a === 'sim:start' && !(isObject(p) && Object.hasOwn(programs, p.program))) return 'bad-event';
  }
  for (const snapshot of snapshots) {
    if (!isObject(snapshot) || !isCount(snapshot.t) || !Number.isInteger(snapshot.i) || snapshot.i < 0 || snapshot.i > events.length) return 'bad-state';
    if (format >= 2 && snapshot.outFrom !== undefined && !isCount(snapshot.outFrom)) return 'bad-state';
    const problem = stateProblem(snapshot.state, programs, true);
    if (problem) return problem;
  }
  return null;
}

/** The marks of a course and the layout of its voice, without what is not well formed. */
export function cleanMarks(recording: CourseRecording): CourseRecording {
  const { voice, ...rest } = recording;
  const chapters: CourseChapter[] = recording.chapters
    .filter(chapter => isCount(chapter?.t) && chapter.t <= recording.duration && typeof chapter.title === 'string')
    .map(chapter => ({ t: chapter.t, title: chapter.title.slice(0, 200), ...(chapter.stale === true ? { stale: true } : {}) }))
    .sort((a, b) => a.t - b.t);
  const pieces = Array.isArray(voice) && voice.every((piece: VoicePiece | null) => piece && [piece.o, piece.l, piece.from, piece.at, piece.d].every(isCount));
  return { ...rest, chapters, ...(pieces ? { voice } : {}) };
}
