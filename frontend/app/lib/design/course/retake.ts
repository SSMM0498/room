import { DEFAULT_DESIGN_DESK, diffDesignDesk } from './desk';
import type { DesignModel } from '../../../types/design';
import { spliceVoice, type VoiceSource } from '../../arduino/course/retake';
import { SNAPSHOT_INTERVAL_MS } from './recorder';
import { applyDesignEvent, clone, designStateAt, diffModel, eventIndexAfter, snapshotOf } from './state';
import type { DesignCourseState, DesignEvent, DesignRecording, DesignSnapshot } from './types';

/**
 * Recording one chapter of a 3D course again. The rules are those of the Arduino
 * workshop (`lib/arduino/course/retake.ts`), without a simulation or a program:
 * the new take replaces the chapter's events and, where it ends in another
 * model, joining events dated 1 ms after the next chapter's mark put the
 * workshop back in the state the following events expect. The following
 * chapters are then marked `stale` for the author.
 */

/** Checkpoints of a chapter that became shorter are kept this far apart, before its end. */
const CHECKPOINT_GAP_MS = 500;

type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never;

/** The chapter's limits: from its mark to the next one, or to the end. */
export function designChapterSpan(recording: DesignRecording, index: number): { start: number; end: number } {
  return {
    start: recording.chapters[index]!.t,
    end: recording.chapters[index + 1]?.t ?? recording.duration,
  };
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

/**
 * True when two models are the same for the viewer: same objects at the same
 * places. Ids do not count: an object removed then put back gets another one.
 */
export function sameModel(a: DesignModel, b: DesignModel): boolean {
  return signature(a) === signature(b);
}

function signature(model: DesignModel): string {
  const text = (id: string | undefined): string => {
    const item = model.items.find(candidate => candidate.id === id);
    if (!item) return '';
    const { id: _id, parent, name: _name, ...rest } = item;
    const inside = model.items.filter(child => child.parent === item.id).map(child => text(child.id)).sort();
    return ordered({ ...rest, inside, top: !parent });
  };
  return JSON.stringify(model.items.filter(item => !item.parent).map(item => text(item.id)).sort());
}

/** The events that turn `from` into `to`, all dated `t`. */
function join(from: DesignCourseState, to: DesignCourseState, t: number): DesignEvent[] {
  const state = clone(from);
  const events: DesignEvent[] = [];
  const emit = (event: DistributiveOmit<DesignEvent, 't'>) => {
    const dated = { ...event, t } as DesignEvent;
    events.push(dated);
    applyDesignEvent(state, dated);
  };
  const patch = diffModel(state.model, to.model);
  if (patch) emit({ a: 'model', p: patch });
  if (ordered(state.ui.selection) !== ordered(to.ui.selection)) emit({ a: 'ui:select', p: { ids: to.ui.selection.slice() } });
  if (to.ui.camera && ordered(state.ui.camera) !== ordered(to.ui.camera)) emit({ a: 'ui:camera', p: clone(to.ui.camera) });
  if (state.ui.tool !== to.ui.tool) emit({ a: 'ui:tool', p: { tool: to.ui.tool } });
  if (ordered(state.ui.pointer) !== ordered(to.ui.pointer)) emit({ a: 'ui:pointer', p: clone(to.ui.pointer) });
  if (ordered(state.ui.draft ?? null) !== ordered(to.ui.draft ?? null)) emit({ a: 'ui:draft', p: clone(to.ui.draft ?? null) });
  if (ordered(state.ui.measure ?? null) !== ordered(to.ui.measure ?? null)) emit({ a: 'ui:measure', p: clone(to.ui.measure ?? null) });
  const desk = diffDesignDesk(state.ui.desk ?? DEFAULT_DESIGN_DESK, { ...DEFAULT_DESIGN_DESK, ...to.ui.desk });
  if (desk) emit({ a: 'ui:desk', p: desk });
  return events;
}

/** The complete states every 20 seconds and at the given instants, made again from the events. */
export function buildDesignSnapshots(initial: DesignCourseState, events: DesignEvent[], instants: number[]): DesignSnapshot[] {
  const marks = [...new Set(instants)].sort((a, b) => a - b);
  const snapshots: DesignSnapshot[] = [];
  const state = clone(initial);
  let lastT = 0;
  let nextMark = 0;
  const take = (t: number, i: number) => {
    lastT = t;
    if (snapshots[snapshots.length - 1]?.i === i) return;
    snapshots.push({ t, i, state: snapshotOf(state) });
  };
  events.forEach((event, index) => {
    // Every event of an instant is applied before its state is kept.
    while (nextMark < marks.length && marks[nextMark]! < event.t) take(marks[nextMark++]!, index);
    if (index > 0 && events[index - 1]!.t < event.t && events[index - 1]!.t - lastT >= SNAPSHOT_INTERVAL_MS) {
      take(events[index - 1]!.t, index);
    }
    applyDesignEvent(state, event);
  });
  while (nextMark < marks.length) take(marks[nextMark++]!, events.length);
  const last = events[events.length - 1];
  if (last && last.t - lastT >= SNAPSHOT_INTERVAL_MS) take(last.t, events.length);
  return snapshots;
}

export interface DesignRetakeResult {
  recording: DesignRecording;
  /** The bytes of the new voice file, in order: ranges of the course's voice, and the take's. */
  audio: Array<{ source: 'course' | 'take'; o: number; l: number }>;
  /** The new chapter ends as the old one did: what follows is still right. */
  sameEnd: boolean;
  /** Checkpoints of the chapter that had to be moved before its new end. */
  movedCheckpoints: number;
}

/**
 * Replaces a chapter by a new take, which started from the state the course had
 * at that chapter's mark. Neither document is modified.
 */
export function replaceDesignChapter(
  course: DesignRecording,
  index: number,
  take: DesignRecording,
  voices: { course: VoiceSource | null; take: VoiceSource | null },
): DesignRetakeResult {
  const { start, end } = designChapterSpan(course, index);
  const isLast = index === course.chapters.length - 1;
  const newEnd = start + take.duration;
  const delta = newEnd - end;

  const before = course.events.slice(0, eventIndexAfter(course.events, start));
  const opening = join(designStateAt(course, start).state, take.initial, start + 1);
  const added = take.events.map(original => ({ ...clone(original), t: Math.max(start + 1, start + original.t) }));
  const events = [...before, ...opening, ...added];

  let sameEnd = true;
  if (!isLast) {
    const reached = clone(course.initial);
    for (const event of events) applyDesignEvent(reached, event);
    // The state the next chapter starts in, once the events that opened it (if any) are played.
    const { state: expected, index: opened } = designStateAt(course, end + 1);
    sameEnd = sameModel(reached.model, expected.model);
    events.push(...join(reached, expected, newEnd + 1));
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

  const voice = spliceVoice(course, voices, { start, end, length: take.duration });
  return {
    recording: {
      ...clone({ ...course, events: [], snapshots: [] }),
      duration: course.duration + delta,
      events,
      snapshots: buildDesignSnapshots(course.initial, events, [...chapters, ...checkpoints].map(mark => mark.t)),
      chapters,
      checkpoints,
      voice: voice.pieces,
    },
    audio: voice.audio,
    sameEnd,
    movedCheckpoints,
  };
}
