import type { ArduinoMontage } from '~/types/arduino';
import { usedSlides } from '../../slides/format';
import { DEFAULT_DESK, diffDesk } from './desk';
import { SNAPSHOT_INTERVAL_MS } from './recorder';
import {
  applyEvent,
  clone,
  diffCircuit,
  diffText,
  diffView,
  emptiesOutput,
  eventIndexAfter,
  indexSimRuns,
  simTargetAt,
  stateAt,
} from './state';
import type { CourseEvent, CourseRecording, CourseSnapshot, CourseState, SimRun, VoicePiece } from './types';

/**
 * Recording one chapter of a course again.
 *
 * The new take replaces the events between the chapter's mark and the next one.
 * What follows was recorded from the state the old chapter ended in, and its
 * events only make sense from there (an edit is a position in the text). So
 * where the new chapter ends in another state, a few events are added that put
 * the workshop back in the expected one: the following chapters replay exactly
 * as before, and are marked for the author to record again.
 *
 * Those joining events are dated one millisecond after the chapter's mark: they
 * belong to the chapter they open. Recording that one again starts from the
 * real end of the chapter before it, and drops them.
 */

/** Checkpoints of a chapter that became shorter are kept this far apart, before its end. */
const CHECKPOINT_GAP_MS = 500;

type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never;

/** The chapter's limits: from its mark to the next one, or to the end. */
export function chapterSpan(recording: CourseRecording, index: number): { start: number; end: number } {
  return {
    start: recording.chapters[index]!.t,
    end: recording.chapters[index + 1]?.t ?? recording.duration,
  };
}

/**
 * True when two montages are the same for the viewer: same components at the
 * same places, same wires, same program. Ids do not count: a component removed
 * then put back gets another one.
 */
export function sameMontage(a: ArduinoMontage, b: ArduinoMontage): boolean {
  return signature(a) === signature(b);
}

/** JSON with the keys in order, so that two equal objects give the same text. */
function ordered(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(ordered).join()}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value).filter(([, item]) => item !== undefined)
      .sort(([x], [y]) => (x < y ? -1 : 1))
      .map(([key, item]) => `${JSON.stringify(key)}:${ordered(item)}`).join()}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function signature(montage: ArduinoMontage): string {
  const parts = montage.parts
    .map(({ id, ...part }) => ({ id, text: ordered(part) }))
    .sort((x, y) => (x.text < y.text ? -1 : x.text > y.text ? 1 : 0));
  const rank = new Map(parts.map((part, index) => [part.id, String(index)]));
  /** `led1:anode` with the rank of the component instead of its id. */
  const end = (pin: string) => {
    const colon = pin.indexOf(':');
    return `${rank.get(pin.slice(0, colon)) ?? pin.slice(0, colon)}${pin.slice(colon)}`;
  };
  const wires = montage.wires
    .map(({ id: _id, from, to, ...wire }) => ordered({ ...wire, from: end(from), to: end(to) }))
    .sort();
  const mode = montage.code.mode ?? 'text';
  return JSON.stringify([
    parts.map(part => part.text),
    wires,
    mode,
    mode === 'blocks' ? ordered(montage.code.blocks ?? null) : montage.code.text.trimEnd(),
  ]);
}

/** The events that turn `from` into `to`, all dated `t`. `run` is the simulation in progress in `to`, up to that instant. */
function join(from: CourseState, to: CourseState, t: number, run: RunSoFar | null): CourseEvent[] {
  const state = clone(from);
  const events: CourseEvent[] = [];
  const emit = (event: DistributiveOmit<CourseEvent, 't'>) => {
    const dated = { ...event, t } as CourseEvent;
    events.push(dated);
    applyEvent(state, dated);
  };
  const reach = (montage: ArduinoMontage) => {
    const patch = diffCircuit(state.montage, montage);
    if (patch) emit({ a: 'circuit', p: patch });
    const edit = diffText(state.montage.code.text, montage.code.text);
    if (edit) emit({ a: 'code', p: edit });
    const mode = montage.code.mode ?? 'text';
    const blocks = mode === 'blocks' ? montage.code.blocks ?? null : null;
    const before = state.montage.code;
    if ((before.mode ?? 'text') !== mode || (mode === 'blocks' && ordered(before.blocks ?? null) !== ordered(blocks))) {
      emit({ a: 'blocks', p: { mode, blocks: clone(blocks) } });
    }
  };

  if (state.sim) emit({ a: 'sim:stop' });
  if (to.sim && run) {
    // The simulation in progress is computed again from its launch: same montage, same gestures, same cycles.
    reach(run.montage);
    if (ordered(state.compile) !== ordered(to.compile)) emit({ a: 'compile', p: clone(to.compile) });
    emit({ a: 'sim:start', p: { program: to.sim.program, ...(run.eeprom ? { eeprom: run.eeprom } : {}) } });
    for (const { t: _t, ...gesture } of run.gestures) emit(clone(gesture) as DistributiveOmit<CourseEvent, 't'>);
    emit({ a: 'sim:clock', e: run.at.epoch, c: run.at.cycles, ...(run.at.held ? { h: 1 } : {}) });
    if (to.sim.view) emit({ a: 'sim:view', p: diffView(state.sim?.view, to.sim.view) ?? {} });
  } else if (ordered(state.compile) !== ordered(to.compile)) {
    emit({ a: 'compile', p: clone(to.compile) });
  }
  reach(to.montage);

  const out = to.out ?? '';
  if ((state.out ?? '') !== out) {
    if (state.out) emit({ a: 'ui:serial-clear' });
    if (out) emit({ a: 'sim:out', p: { s: out } });
  }
  if (state.ui.tab !== to.ui.tab) emit({ a: 'ui:tab', p: { tab: to.ui.tab } });
  if (ordered([state.ui.parts, state.ui.wires]) !== ordered([to.ui.parts, to.ui.wires])) {
    emit({ a: 'ui:select', p: { parts: to.ui.parts.slice(), wires: to.ui.wires.slice() } });
  }
  if (to.ui.view && ordered(state.ui.view) !== ordered(to.ui.view)) emit({ a: 'ui:view', p: { ...to.ui.view } });
  if (to.ui.sel && ordered(state.ui.sel) !== ordered(to.ui.sel)) emit({ a: 'code:sel', p: { a: to.ui.sel[0], h: to.ui.sel[1] } });
  if (state.ui.top !== to.ui.top) emit({ a: 'code:top', p: { line: to.ui.top } });
  if (ordered(state.ui.pointer) !== ordered(to.ui.pointer)) emit({ a: 'ui:pointer', p: clone(to.ui.pointer) });
  const desk = diffDesk(state.ui.desk ?? DEFAULT_DESK, { ...DEFAULT_DESK, ...to.ui.desk });
  if (desk) emit({ a: 'ui:desk', p: desk });
  if (ordered(state.ui.draft ?? null) !== ordered(to.ui.draft ?? null)) emit({ a: 'ui:draft', p: clone(to.ui.draft ?? null) });
  return events;
}

interface RunSoFar {
  montage: ArduinoMontage;
  eeprom: string | null;
  gestures: CourseEvent[];
  at: { epoch: number; cycles: number; held?: true };
}

const GESTURES = new Set(['sim:press', 'sim:release', 'sim:sensor', 'sim:serial', 'sim:reset']);

/** The simulation in progress once the first `index` events are played, at time `t`. */
function runSoFar(recording: CourseRecording, index: number, t: number): RunSoFar | null {
  let run: SimRun | null = null;
  for (const candidate of indexSimRuns(recording)) {
    if (candidate.startIndex < index) run = candidate;
  }
  if (!run) return null;
  return {
    montage: run.montage,
    eeprom: run.eeprom,
    gestures: recording.events.slice(run.startIndex + 1, index).filter(event => GESTURES.has(event.a)),
    at: simTargetAt(run, t),
  };
}

/** The complete states every 20 seconds and at the given instants, made again from the events. */
export function buildSnapshots(initial: CourseState, events: CourseEvent[], instants: number[]): CourseSnapshot[] {
  const marks = [...new Set(instants)].sort((a, b) => a - b);
  const snapshots: CourseSnapshot[] = [];
  const state = clone(initial);
  let outFrom = 0;
  let lastT = 0;
  let nextMark = 0;
  const take = (t: number, i: number) => {
    lastT = t;
    if (snapshots[snapshots.length - 1]?.i === i) return;
    // As in the recorder: the serial monitor's text is read again from the events.
    const { out: _out, ...rest } = state;
    snapshots.push({ t, i, state: clone(rest), outFrom });
  };
  events.forEach((event, index) => {
    // Every event of an instant is applied before its state is kept.
    while (nextMark < marks.length && marks[nextMark]! < event.t) take(marks[nextMark++]!, index);
    if (index > 0 && events[index - 1]!.t < event.t && events[index - 1]!.t - lastT >= SNAPSHOT_INTERVAL_MS) {
      take(events[index - 1]!.t, index);
    }
    applyEvent(state, event);
    if (emptiesOutput(event)) outFrom = index + 1;
  });
  while (nextMark < marks.length) take(marks[nextMark++]!, events.length);
  const last = events[events.length - 1];
  if (last && last.t - lastT >= SNAPSHOT_INTERVAL_MS) take(last.t, events.length);
  return snapshots;
}

export interface VoiceSource {
  size: number;
}

export interface RetakeResult {
  recording: CourseRecording;
  /** The bytes of the new voice file, in order: ranges of the course's voice, and the take's. */
  audio: Array<{ source: 'course' | 'take'; o: number; l: number }>;
  /** The new chapter ends as the old one did: what follows is still right. */
  sameEnd: boolean;
  /** Checkpoints of the chapter that had to be moved before its new end. */
  movedCheckpoints: number;
}

/**
 * Replaces a chapter by a new take, which started from the state the course had
 * at that chapter's mark with its simulation stopped. Neither document is modified.
 */
export function replaceChapter(
  course: CourseRecording,
  index: number,
  take: CourseRecording,
  voices: { course: VoiceSource | null; take: VoiceSource | null },
): RetakeResult {
  if (course.format < 2 || take.format < 2) throw new Error('Only a recording that holds its display can be edited');
  const { start, end } = chapterSpan(course, index);
  const isLast = index === course.chapters.length - 1;
  const newEnd = start + take.duration;
  const delta = newEnd - end;

  // The programs of the two documents, each known once.
  const programs = clone(course.programs);
  const slides = { ...clone(course.slides ?? {}), ...clone(take.slides ?? {}) };
  const renamed: Record<string, string> = {};
  for (const [id, program] of Object.entries(take.programs)) {
    const known = Object.entries(programs).find(([, other]) => other.hex === program.hex)?.[0];
    let wanted = known;
    for (let n = Object.keys(programs).length + 1; !wanted; n++) if (!programs[`p${n}`]) wanted = `p${n}`;
    programs[wanted] ??= clone(program);
    renamed[id] = wanted;
  }

  const before = course.events.slice(0, eventIndexAfter(course.events, start));
  const opening = join(stateAt(course, start).state, take.initial, start + 1, null);
  const added = take.events.map((original) => {
    const event = clone(original);
    event.t = Math.max(start + 1, start + original.t);
    if (event.a === 'sim:start') event.p.program = renamed[event.p.program] ?? event.p.program;
    if (event.a === 'compile' && event.p?.ok) event.p.program = renamed[event.p.program] ?? event.p.program;
    return event;
  });
  const events = [...before, ...opening, ...added];

  let sameEnd = true;
  if (!isLast) {
    const reached = clone(course.initial);
    for (const event of events) applyEvent(reached, event);
    // The state the next chapter starts in, once the events that opened it (if any) are played.
    const { state: expected, index: opened } = stateAt(course, end + 1);
    sameEnd = sameMontage(reached.montage, expected.montage);
    const run = expected.sim ? runSoFar(course, opened, end + 1) : null;
    events.push(...join(reached, expected, newEnd + 1, run));
    for (const event of course.events.slice(opened)) events.push({ ...clone(event), t: event.t + delta });
  }

  const chapters = course.chapters.map((chapter, i) => {
    const { stale, ...rest } = chapter;
    const next = { ...rest, t: i > index ? chapter.t + delta : chapter.t };
    if (i === index || (i > index && sameEnd)) return next;
    return i > index || stale ? { ...next, stale: true } : next;
  });

  // Checkpoints: those of the chapter keep their distance from its mark, as far as it is long enough.
  let movedCheckpoints = 0;
  let limit = newEnd;
  const checkpoints = [...course.checkpoints ?? []].sort((a, b) => b.t - a.t).map((checkpoint) => {
    const next = clone(checkpoint);
    if (checkpoint.t > end) next.t += delta;
    else if (checkpoint.t > start) {
      if (next.t > limit) {
        next.t = Math.max(start + 1, limit);
        movedCheckpoints++;
      }
      limit = next.t - CHECKPOINT_GAP_MS;
    }
    return next;
  }).reverse();

  const duration = course.duration + delta;
  const shown = usedSlides(slides, course.initial.ui, events.filter(event => event.a === 'ui:desk'));
  const voice = spliceVoice(course, voices, { start, end, length: take.duration });
  return {
    recording: {
      ...clone({ ...course, events: [], snapshots: [], slides: undefined }),
      duration,
      events,
      snapshots: buildSnapshots(course.initial, events, [...chapters, ...checkpoints].map(mark => mark.t)),
      chapters,
      programs: usedPrograms(programs, course.initial, events),
      ...(shown ? { slides: shown } : {}),
      checkpoints,
      voice: voice.pieces,
    },
    audio: voice.audio,
    sameEnd,
    movedCheckpoints,
  };
}

/** A program only the old chapter ran is not kept: it may weigh as much as the rest. */
function usedPrograms(programs: CourseRecording['programs'], initial: CourseState, events: CourseEvent[]): CourseRecording['programs'] {
  const used = new Set<string>();
  if (initial.sim) used.add(initial.sim.program);
  if (initial.compile?.ok) used.add(initial.compile.program);
  for (const event of events) {
    if (event.a === 'sim:start') used.add(event.p.program);
    if (event.a === 'compile' && event.p?.ok) used.add(event.p.program);
  }
  return Object.fromEntries(Object.entries(programs).filter(([id]) => used.has(id)));
}

/** The voice of the course: its pieces, or the whole file as one. */
export function voicePieces(recording: Pick<CourseRecording, 'voice' | 'duration'>, size: number): VoicePiece[] {
  return recording.voice ?? [{ o: 0, l: size, from: 0, at: 0, d: recording.duration }];
}

export function spliceVoice(
  course: Pick<CourseRecording, 'voice' | 'duration'>,
  voices: { course: VoiceSource | null; take: VoiceSource | null },
  cut: { start: number; end: number; length: number },
): { pieces: VoicePiece[]; audio: RetakeResult['audio'] } {
  const kept: Array<VoicePiece & { source: 'course' | 'take' }> = [];
  for (const piece of voices.course ? voicePieces(course, voices.course.size) : []) {
    const stop = piece.at + piece.d;
    if (piece.at < cut.start) kept.push({ ...piece, d: Math.min(stop, cut.start) - piece.at, source: 'course' });
    if (stop > cut.end) {
      const skipped = Math.max(0, cut.end - piece.at);
      kept.push({
        ...piece,
        from: piece.from + skipped,
        at: piece.at + skipped + cut.start + cut.length - cut.end,
        d: piece.d - skipped,
        source: 'course',
      });
    }
  }
  if (voices.take) kept.push({ o: 0, l: voices.take.size, from: 0, at: cut.start, d: cut.length, source: 'take' });
  kept.sort((a, b) => a.at - b.at);

  // Each recording still heard is stored once, whatever the number of pieces it gives.
  const audio: RetakeResult['audio'] = [];
  let size = 0;
  const places = new Map<string, number>();
  const pieces = kept.map(({ source, ...piece }) => {
    const key = `${source}:${piece.o}`;
    if (!places.has(key)) {
      places.set(key, size);
      audio.push({ source, o: piece.o, l: piece.l });
      size += piece.l;
    }
    return { ...piece, o: places.get(key)! };
  });
  return { pieces, audio };
}
