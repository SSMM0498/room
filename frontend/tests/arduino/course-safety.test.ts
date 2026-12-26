/* eslint-disable @typescript-eslint/no-explicit-any -- damaged documents have no type */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STARTER_MONTAGE } from '~/lib/arduino/examples';
import { CourseChangedError, nextVersion } from '~/lib/arduino/course/changes';
import { cleanMarks, recordingProblem } from '~/lib/arduino/course/check';
import { newCheckpoint, verifyCheckpoint, type MatchFn } from '~/lib/arduino/course/checkpoints';
import { assembleDraft, type DraftHead, type DraftPart } from '~/lib/arduino/course/drafts';
import { CourseRecorder } from '~/lib/arduino/course/recorder';
import { isCourseRecording, stateAt } from '~/lib/arduino/course/state';
import type { CourseRecording } from '~/lib/arduino/course/types';
import { isRefused, keepResult, resultSent, unsentResults } from '~/lib/arduino/course/unsent';

const head = (over: Partial<DraftHead> = {}): DraftHead => ({
  id: 'r', workshop: 'arduino', savedAt: 1, duration: 0, chapters: [], parts: 1, soundUntil: 0, soundType: 'audio/webm', retake: null, live: false, ...over,
});

describe('a recording taken back from its draft', () => {
  it('is the recording, up to the last save, whatever order the parts come in', () => {
    let now = 0;
    const montage = structuredClone(STARTER_MONTAGE);
    const recorder = new CourseRecorder({ montage, locale: 'fr', now: () => now });
    recorder.start();
    const parts: DraftPart[] = [];
    let events = 0;
    let snapshots = 0;
    for (let i = 1; i <= 40; i++) {
      now = i * 1000;
      montage.code.text += `// ${i}\n`;
      recorder.captureMontage(montage);
      recorder.tick();
      if (i % 7 !== 0 && i !== 40) continue;
      const { events: all, snapshots: states, chapters: _c, duration: _d, programs: _p, ...base } = recorder.soFar;
      parts.push(structuredClone({ draft: 'r', n: parts.length, ...(parts.length === 0 ? { base } : {}), events: all.slice(events), snapshots: states.slice(snapshots), programs: {}, sound: [] }) as DraftPart);
      events = all.length;
      snapshots = states.length;
    }
    const found = assembleDraft(head({ duration: 40_000 }), parts.reverse())!;
    const whole = recorder.finish();
    expect(isCourseRecording(found.recording)).toBe(true);
    expect(found.recording).toEqual(whole);
    expect(stateAt(found.recording as typeof whole, 40_000).state.montage.code.text).toBe(montage.code.text);
  });

  it('marks where its sound stops, and leaves out a state ahead of its events', () => {
    const part: DraftPart = {
      draft: 'r', n: 0, base: { kind: 'room-arduino-course' }, events: [{ t: 10 }], snapshots: [{ t: 10, i: 1 }, { t: 900, i: 5 }], programs: {}, sound: [new Blob(['abc'])],
    };
    const found = assembleDraft(head({ duration: 5000, soundUntil: 4200 }), [part])!;
    expect(found.recording.snapshots).toHaveLength(1);
    expect(found.recording.voice).toEqual([{ o: 0, l: 3, from: 0, at: 0, d: 4200 }]);
    expect(assembleDraft(head(), [])).toBeNull();
  });
});

describe('results the server has not received', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
  });

  it('stay until they are sent, apart for each account and course', () => {
    keepResult('ann|course:1', 'a', 'skipped');
    keepResult('ann|course:1', 'a', 'passed');
    keepResult('ann|course:1', 'a', 'skipped');
    keepResult('bob|course:1', 'b', 'passed');
    expect(unsentResults('ann|course:1')).toEqual([['a', 'passed']]);
    resultSent('ann|course:1', 'a', 'skipped');
    expect(unsentResults('ann|course:1')).toHaveLength(1);
    resultSent('ann|course:1', 'a', 'passed');
    expect(unsentResults('ann|course:1')).toEqual([]);
    expect(unsentResults('bob|course:1')).toEqual([['b', 'passed']]);
  });

  it('are given up only when the server will never take them', () => {
    expect([400, 404, 413].every(statusCode => isRefused({ statusCode }))).toBe(true);
    expect([401, 429, 500, 503].some(statusCode => isRefused({ statusCode })) || isRefused(new Error('offline'))).toBe(false);
  });
});

describe('a course that comes from a file', () => {
  function made(): CourseRecording {
    let now = 0;
    const montage = structuredClone(STARTER_MONTAGE);
    const recorder = new CourseRecorder({ montage, locale: 'fr', now: () => now });
    recorder.start();
    for (let i = 1; i <= 30; i++) {
      now = i * 1000;
      montage.code.text += `// ${i}\n`;
      montage.parts[0]!.x += 1;
      recorder.captureMontage(montage);
      recorder.setPointer(i % 2 ? { x: i, y: 1 } : null);
      if (i === 10) {
        recorder.addChapter('Un');
        recorder.simStarted({ hex: ':00000001FF', flash: { used: 1, max: 2 }, ram: { used: 1, max: 2 } });
      }
      recorder.tick();
    }
    return structuredClone(recorder.finish());
  }
  const damaged = (change: (course: any) => void) => {
    const course = made();
    change(course);
    return recordingProblem(course);
  };

  it('is taken when a recorder made it', () => expect(recordingProblem(made())).toBeNull());

  it('is refused when something the player needs is missing or wrong', () => {
    expect(damaged((c) => { c.programs = null; })).toBe('bad-programs');
    expect(damaged((c) => { c.duration = 1e12; })).toBe('bad-duration');
    expect(damaged((c) => { c.events.reverse(); })).toBe('bad-event');
    expect(damaged((c) => { c.events.find((e: any) => e.a === 'code').p = null; })).toBe('bad-event');
    expect(damaged((c) => { c.programs = {}; })).not.toBeNull();
    expect(damaged((c) => { c.snapshots[0].state = 'x'; })).toBe('bad-state');
    expect(damaged((c) => { c.initial.montage.parts = [null]; })).toBe('bad-state');
  });

  it('loses the marks that are not well formed, and nothing else', () => {
    const course = made();
    const clean = cleanMarks({ ...course, chapters: [...course.chapters, null as never, { t: 1e9, title: 'x' }], voice: [null as never] });
    expect(clean).toEqual(course);
  });
});

describe('a course changed in two tabs', () => {
  it('is written only over the version that was read', () => {
    expect(nextVersion({}, {})).toBe(1);
    expect(nextVersion({ rev: 4 }, { rev: 4 })).toBe(5);
    expect(() => nextVersion({ rev: 5 }, { rev: 4 })).toThrow(CourseChangedError);
  });
});

describe('a regular expression in an exercise', () => {
  const verify = (match: MatchFn) => verifyCheckpoint(
    { ...newCheckpoint(0, 'x'), checks: [{ kind: 'code', pattern: 'lo+p', regex: true, label: 'loop' }] },
    STARTER_MONTAGE,
    { locale: 'fr', compile: async () => ({ ok: false, firstError: '' }), match },
  );
  it('is looked for apart, and given up when it is too long', async () => {
    expect((await verify(async (pattern, text) => new RegExp(pattern).test(text))).ok).toBe(true);
    const stuck = await verify(async () => null);
    expect(stuck.ok).toBe(false);
    expect(stuck.outcomes[0]!.message).toContain('trop long');
  });
});
