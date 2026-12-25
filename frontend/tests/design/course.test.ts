import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { DesignModel } from '../../app/types/design';
import { addShape, clone, emptyModel, groupItems, itemOf, removeItems } from '../../app/lib/design/model';
import { DesignPlayer, type DesignPlayerHost } from '../../app/lib/design/course/player';
import { DesignRecorder } from '../../app/lib/design/course/recorder';
import { buildDesignSnapshots, replaceDesignChapter, sameModel } from '../../app/lib/design/course/retake';
import { designCourseFromFile, designCourseToFile } from '../../app/lib/design/course/store';
import { applyDesignEvent, designStateAt, diffModel, isDesignRecording } from '../../app/lib/design/course/state';
import type { DesignCourseState, DesignEvent, DesignRecording } from '../../app/lib/design/course/types';

/** A recorder on a clock the test moves by hand. */
function studio(model: DesignModel = emptyModel()) {
  let now = 0;
  const seen: DesignEvent[] = [];
  const recorder = new DesignRecorder({ model, locale: 'en', now: () => now, onEvent: event => seen.push(event) });
  return { recorder, seen, wait: (ms: number) => { now += ms; } };
}

const box = { min: [-10, -10, 0], max: [10, 10, 20] } as const;

/** A course of 60 s in three chapters: a box, a cylinder dug into it, then a sphere. Returns the model at each chapter's end. */
function lesson() {
  const { recorder, wait } = studio();
  const model = emptyModel();
  const ends: DesignModel[] = [];
  recorder.start();
  recorder.addChapter('One');
  wait(5_000);
  const a = addShape(model, 'box', [0, 0]);
  recorder.captureModel(model);
  recorder.setSelection([a.id]);
  wait(15_000);
  ends.push(clone(model));

  recorder.addChapter('Two');
  wait(5_000);
  const b = addShape(model, 'cylinder', [5, 0], true);
  recorder.captureModel(model);
  wait(1_000);
  const group = groupItems(model, [a.id, b.id], { min: [...box.min], max: [...box.max] });
  recorder.captureModel(model);
  recorder.intent('group');
  recorder.setSelection([group.id]);
  wait(14_000);
  ends.push(clone(model));

  recorder.addChapter('Three');
  wait(5_000);
  addShape(model, 'sphere', [40, 0]);
  recorder.captureModel(model);
  recorder.setCamera({ p: [100, -100, 80], t: [0, 0, 0] });
  wait(15_000);
  ends.push(clone(model));
  return { recording: recorder.finish(), ends };
}

function host(): DesignPlayerHost & { shown: DesignCourseState | null; events: DesignEvent[] } {
  return {
    shown: null,
    events: [],
    showState(state) { this.shown = clone(state); },
    showEvent(event, state) { this.events.push(event); this.shown = clone(state); },
    audioPlay() {},
    audioPause() {},
    audioPosition: () => null,
    changed() {},
  };
}

describe('recording a 3D course', () => {
  it('captures the model by comparison: replaying the events gives the model back', () => {
    const { recording, ends } = lesson();
    expect(isDesignRecording(recording)).toBe(true);
    expect(recording.duration).toBe(60_000);
    const state = clone(recording.initial);
    for (const event of recording.events) applyDesignEvent(state, event);
    expect(state.model).toEqual(ends[2]);
    expect(recording.chapters.map(chapter => chapter.t)).toEqual([0, 20_000, 40_000]);
  });

  it('records nothing while paused, and stops its clock', () => {
    const { recorder, seen, wait } = studio();
    const model = emptyModel();
    recorder.start();
    wait(1_000);
    recorder.pause();
    wait(60_000);
    addShape(model, 'box', [0, 0]);
    recorder.captureModel(model);
    recorder.setSelection(['x']);
    expect(seen).toHaveLength(0);
    recorder.start();
    recorder.captureModel(model);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.t).toBe(1_000);
    expect(recorder.holds(model)).toBe(true);
  });

  it('holds back the pointer and the view, and never loses the last view', () => {
    const { recorder, seen, wait } = studio();
    recorder.start();
    for (let i = 0; i < 100; i++) {
      recorder.setPointer({ p: [i, 0, 0] });
      recorder.setCamera({ p: [i, 0, 50], t: [0, 0, 0] });
      wait(5);
    }
    recorder.tick();
    const pointers = seen.filter(event => event.a === 'ui:pointer');
    const cameras = seen.filter(event => event.a === 'ui:camera');
    expect(pointers.length).toBeLessThanOrEqual(11);
    expect(cameras.length).toBeLessThanOrEqual(9);
    expect(cameras.at(-1)).toMatchObject({ p: { p: [99, 0, 50] } });
    // A click puts the pointer exactly where it is pressed.
    recorder.click({ p: [7, 7, 0] });
    expect(seen.slice(-2).map(event => event.a)).toEqual(['ui:pointer', 'ui:click']);
  });

  it('keeps a complete state at each chapter and every 20 seconds', () => {
    const { recording } = lesson();
    expect(recording.snapshots.map(snapshot => snapshot.t)).toEqual(expect.arrayContaining([20_000, 40_000]));
    for (const snapshot of recording.snapshots) {
      const state = clone(recording.initial);
      for (const event of recording.events.slice(0, snapshot.i)) applyDesignEvent(state, event);
      expect(snapshot.state).toEqual(state);
    }
  });
});

describe('playing a 3D course', () => {
  it('shows at any instant the state the events give, whether it jumps or plays', () => {
    const { recording } = lesson();
    for (const t of [0, 4_999, 5_000, 19_000, 26_500, 45_000, 60_000]) {
      const expected = clone(recording.initial);
      for (const event of recording.events) if (event.t <= t) applyDesignEvent(expected, event);
      expect(designStateAt(recording, t).state).toEqual(expected);

      const played = host();
      const player = new DesignPlayer(recording, played);
      player.play(0);
      for (let now = 0; player.time < t; now += 100) player.tick(now);
      player.pause();
      player.seek(t);
      expect(played.shown).toEqual(expected);
    }
  });

  it('plays every event once, in order, then ends', () => {
    const { recording } = lesson();
    const played = host();
    const player = new DesignPlayer(recording, played);
    player.setRate(2);
    player.play(0);
    for (let now = 0; player.status !== 'ended' && now < 200_000; now += 50) player.tick(now);
    expect(player.status).toBe('ended');
    expect(played.events).toEqual(recording.events);
    // Playing again starts from the beginning.
    player.play(0);
    expect(player.time).toBe(0);
    expect(played.shown?.model.items).toEqual([]);
  });
});

describe('recording a chapter of a 3D course again', () => {
  /** A take of the second chapter, from the state of its mark. `same`: it ends as the old one. */
  function take(recording: DesignRecording, same: boolean): DesignRecording {
    const { state } = designStateAt(recording, 20_000);
    const { recorder, wait } = studio(state.model);
    const model = clone(state.model);
    recorder.start();
    wait(2_000);
    const hole = addShape(model, same ? 'cylinder' : 'cone', [5, 0], true);
    recorder.captureModel(model);
    wait(2_000);
    groupItems(model, [model.items[0]!.id, hole.id], { min: [...box.min], max: [...box.max] });
    recorder.captureModel(model);
    wait(4_000);
    return recorder.finish();
  }

  it('replaces the chapter and leaves what follows as it was, when it ends the same', () => {
    const { recording, ends } = lesson();
    const result = replaceDesignChapter(recording, 1, take(recording, true), { course: null, take: null });
    expect(result.sameEnd).toBe(true);
    expect(result.recording.duration).toBe(48_000);
    expect(result.recording.chapters.map(chapter => [chapter.t, !!chapter.stale])).toEqual([[0, false], [20_000, false], [28_000, false]]);
    expect(sameModel(designStateAt(result.recording, 28_000).state.model, ends[1]!)).toBe(true);
    // What follows replays exactly: same ids, same places.
    expect(designStateAt(result.recording, 48_000).state.model).toEqual(ends[2]);
    for (let i = 1; i < result.recording.events.length; i++) {
      expect(result.recording.events[i]!.t).toBeGreaterThanOrEqual(result.recording.events[i - 1]!.t);
    }
  });

  it('marks the next chapters when it ends in another model, and still replays them exactly', () => {
    const { recording, ends } = lesson();
    const result = replaceDesignChapter(recording, 1, take(recording, false), { course: null, take: null });
    expect(result.sameEnd).toBe(false);
    expect(result.recording.chapters.map(chapter => !!chapter.stale)).toEqual([false, false, true]);
    // At the end of the new chapter the cone is there; one millisecond after the next mark, the old model is back.
    expect(designStateAt(result.recording, 28_000).state.model.items.some(item => item.kind === 'cone')).toBe(true);
    expect(designStateAt(result.recording, 28_001).state.model).toEqual(ends[1]);
    expect(designStateAt(result.recording, 48_000).state.model).toEqual(ends[2]);
    expect(result.recording.snapshots).toEqual(
      buildDesignSnapshots(result.recording.initial, result.recording.events, result.recording.chapters.map(chapter => chapter.t)),
    );
  });

  it('lays out the voice: the course before and after, the take in between', () => {
    const { recording } = lesson();
    const result = replaceDesignChapter(recording, 1, take(recording, true), { course: { size: 6_000 }, take: { size: 800 } });
    expect(result.recording.voice?.map(piece => [piece.at, piece.d, piece.from])).toEqual([[0, 20_000, 0], [20_000, 8_000, 0], [28_000, 20_000, 40_000]]);
    expect(result.audio).toEqual([{ source: 'course', o: 0, l: 6_000 }, { source: 'take', o: 0, l: 800 }]);
  });

  it('moves a checkpoint of a chapter that became shorter before its new end', () => {
    const { recording } = lesson();
    recording.checkpoints = [
      { id: 'a', t: 35_000, title: 'A', instruction: '', checks: [], hints: [] },
      { id: 'b', t: 50_000, title: 'B', instruction: '', checks: [], hints: [] },
    ];
    const result = replaceDesignChapter(recording, 1, take(recording, true), { course: null, take: null });
    expect(result.movedCheckpoints).toBe(1);
    expect(result.recording.checkpoints?.map(checkpoint => checkpoint.t)).toEqual([28_000, 38_000]);
  });
});

describe('comparing models', () => {
  it('tells what changed, and nothing when nothing did', () => {
    const before = emptyModel();
    const a = addShape(before, 'box', [0, 0]);
    const b = addShape(before, 'sphere', [30, 0]);
    const after = clone(before);
    expect(diffModel(before, after)).toBeNull();
    itemOf(after, a.id)!.size = [5, 5, 5];
    removeItems(after, [b.id]);
    const patch = diffModel(before, after)!;
    expect(patch.s?.map(item => item.id)).toEqual([a.id]);
    expect(patch.d).toEqual([b.id]);
  });

  it('holds two models as the same whatever their ids and names', () => {
    const one = emptyModel();
    const two = emptyModel();
    for (const model of [one, two]) {
      const a = addShape(model, 'box', [0, 0]);
      const b = addShape(model, 'cylinder', [5, 0], true);
      groupItems(model, [a.id, b.id], { min: [...box.min], max: [...box.max] });
    }
    two.items[0]!.name = 'Lid';
    expect(one.items[0]!.id).not.toBe(two.items[0]!.id);
    expect(sameModel(one, two)).toBe(true);
    two.items[1]!.pos[0] += 1;
    expect(sameModel(one, two)).toBe(false);
  });
});

describe('a 3D course as a file', () => {
  // The part of the browser the export needs.
  class Reader {
    result = '';
    onload: () => void = () => undefined;
    onerror: () => void = () => undefined;
    readAsDataURL(blob: Blob) {
      void blob.arrayBuffer().then((bytes) => {
        this.result = `data:;base64,${Buffer.from(bytes).toString('base64')}`;
        this.onload();
      });
    }
  }
  beforeAll(() => { vi.stubGlobal('FileReader', Reader); });
  afterAll(() => { vi.unstubAllGlobals(); });
  const file = (value: unknown) => new Blob([JSON.stringify(value)]);

  it('comes back as it was, with its voice', async () => {
    const { recording } = lesson();
    const course = { id: 'd_1', title: 'Mon boîtier', createdAt: 1, recording, audio: new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm;codecs=opus' }), remote: { courseId: 'x', publishedAt: 1 } };
    const back = await designCourseFromFile(await designCourseToFile(course), 'Other');
    expect(back.title).toBe('Mon boîtier');
    expect(back.id).not.toBe(course.id);
    // It is another course: publishing it does not replace the first one.
    expect(back.remote).toBeUndefined();
    expect(back.recording.events).toEqual(JSON.parse(JSON.stringify(recording.events)));
    expect(back.recording.chapters).toEqual(recording.chapters);
    for (const t of [0, 12_000, 27_000, recording.duration]) {
      expect(designStateAt(back.recording, t).state.model).toEqual(designStateAt(recording, t).state.model);
    }
    expect(back.audio?.type).toBe('audio/webm;codecs=opus');
    expect([...new Uint8Array(await back.audio!.arrayBuffer())]).toEqual([1, 2, 3]);
  });

  it('refuses a file that is not one, or that was tampered with', async () => {
    const { recording } = lesson();
    const bad = [{}, null, { ...recording, kind: 'room-arduino-course' }, { ...recording, duration: -1 }, { ...recording, events: [{ t: 0, a: 'model', p: { s: [{ id: '<b>' }] } }] }, { ...recording, events: [{ t: 0, a: 'nothing' }] }];
    for (const value of bad) await expect(designCourseFromFile(file(value), 'x')).rejects.toThrow();
    // A voice that says it is a page is read as sound.
    const odd = await designCourseFromFile(file({ ...recording, audio: { type: 'text/html', data: 'AAAA' } }), 'x');
    expect(odd.audio?.type).toBe('audio/webm');
  });
});
