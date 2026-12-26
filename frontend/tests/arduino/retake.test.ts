import { describe, expect, it } from 'vitest';
import type { ArduinoMontage, SimulationSnapshot } from '~/types/arduino';
import { CoursePlayer, type PlayerHost } from '~/lib/arduino/course/player';
import { CourseRecorder } from '~/lib/arduino/course/recorder';
import { chapterSpan, replaceChapter as replace, sameMontage } from '~/lib/arduino/course/retake';
import { recordingProblem } from '~/lib/arduino/course/check';
import { clone, indexSimRuns, isCourseRecording, runAt, simTargetAt, stateAt } from '~/lib/arduino/course/state';
import type { CourseProgram, CourseRecording } from '~/lib/arduino/course/types';
import { exampleMontage } from './helpers';

// Recording one chapter again: what comes before does not move, what comes
// after replays exactly as before, whatever the new chapter did.

const CYCLES_PER_MILLI = 16_000;
const NONE = { course: null, take: null };
const A: CourseProgram = { hex: ':AA', flash: { used: 10, max: 32256 }, ram: { used: 9, max: 2048 } };
const B: CourseProgram = { hex: ':BB', flash: { used: 20, max: 32256 }, ram: { used: 9, max: 2048 } };

function baseMontage(): ArduinoMontage {
  const montage = exampleMontage('ex-02-pwm-led');
  montage.code.text = 'void setup() {\n}\n\nvoid loop() {\n}\n';
  return montage;
}

function studio(montage: ArduinoMontage, out = '') {
  let now = 0;
  const recorder = new CourseRecorder({ montage, out, locale: 'fr', now: () => now });
  recorder.start();
  let cycles = 0;
  let running = false;
  const wait = (ms: number) => {
    for (let left = ms; left > 0; left -= 250) {
      now += Math.min(250, left);
      if (running) {
        cycles += Math.min(250, left) * CYCLES_PER_MILLI;
        recorder.simClock(epoch, cycles);
        recorder.simView({
          running: true, epoch, cycles, ledL: (cycles / CYCLES_PER_MILLI) % 1000 < 500, ledTX: false, ledRX: false, serialBaud: 9600,
          pinVoltages: { 13: cycles % 7 }, pinOverload: {}, componentVisuals: {}, problems: [],
        } as unknown as SimulationSnapshot);
        recorder.simOutput(`t=${cycles / CYCLES_PER_MILLI}\n`);
      }
      recorder.tick();
    }
  };
  let epoch = 0;
  return {
    recorder,
    wait,
    montage,
    type(text: string) {
      montage.code.text += text;
      recorder.captureMontage(montage);
    },
    launch(program: CourseProgram) {
      cycles = 0;
      epoch = 0;
      running = true;
      recorder.simStarted(program);
    },
    gesture(act: string, p: Record<string, unknown> = {}) {
      recorder.simAction({ t: 0, c: cycles + 5, act, p });
      if (act === 'sim:reset') {
        epoch++;
        cycles = 0;
      }
    },
    stop() {
      running = false;
      recorder.simStopped();
    },
  };
}

/** Three chapters. The simulation launched in the second one still runs, after a reset, in the third. */
function course(): CourseRecording {
  const s = studio(baseMontage());
  s.recorder.setView({ cx: 0, cy: 0, w: 800, h: 600 });
  s.wait(3000);
  s.recorder.addChapter('Un');
  s.wait(10);
  s.type('// un\n');
  s.wait(3990);
  s.recorder.addChapter('Deux');
  s.wait(10);
  s.montage.parts.push({ id: 'led50', type: 'led', x: 2, y: -20, rot: 0, props: { color: 'red' } });
  s.recorder.captureMontage(s.montage);
  s.type('// deux\n');
  s.launch(A);
  s.recorder.setTab('serial');
  s.wait(3000);
  s.gesture('sim:reset');
  s.wait(1000);
  s.gesture('sim:press', { id: 'btn1' });
  s.wait(8090);
  s.recorder.addChapter('Trois');
  s.wait(1500);
  s.gesture('sim:release', { id: 'btn1' });
  s.wait(1000);
  s.stop();
  s.wait(500);
  s.type('// trois\n');
  s.montage.parts = s.montage.parts.filter(part => part.id !== 'led50');
  s.recorder.captureMontage(s.montage);
  s.recorder.setCodeSelection(3, 5);
  s.wait(12_000);
  const recording = s.recorder.finish();
  recording.checkpoints = [2000, 8000, 16_000, 18_000, 25_000].map((t, i) => ({ id: `cp${i}`, t, title: '', instruction: '', checks: [], hints: [] })) as never;
  return recording;
}

/** A new take of a chapter, started where the course is at its mark. */
function takeOf(source: CourseRecording, index: number, work: (s: ReturnType<typeof studio>) => void): CourseRecording {
  const { state } = stateAt(source, chapterSpan(source, index).start);
  const s = studio(clone(state.montage), state.out);
  work(s);
  return s.recorder.finish();
}

/** The new course shows, `delta` later, exactly what the old one showed from `from` to its end. */
function expectSameAfter(next: CourseRecording, old: CourseRecording, from: number, delta: number) {
  const runs = indexSimRuns(next);
  const oldRuns = indexSimRuns(old);
  for (let t = from; t <= old.duration; t += 130) {
    const a = stateAt(next, t + delta).state;
    const b = stateAt(old, t).state;
    expect(a.montage).toEqual(b.montage);
    expect(a.out).toBe(b.out);
    expect(a.sim ? { ...a.sim, program: next.programs[a.sim.program]!.hex } : null)
      .toEqual(b.sim ? { ...b.sim, program: old.programs[b.sim.program]!.hex } : null);
    expect(a.ui).toEqual(b.ui);
    const run = runAt(runs, t + delta);
    const oldRun = runAt(oldRuns, t);
    expect(!!run).toBe(!!oldRun);
    if (!run || !oldRun) continue;
    // The hidden simulation gets the same circuit, the same gestures and the same cycles.
    expect(run.montage).toEqual(oldRun.montage);
    expect(run.items).toEqual(oldRun.items);
    expect(simTargetAt(run, t + delta)).toEqual(simTargetAt(oldRun, t));
  }
}

function expectSnapshotsExact(recording: CourseRecording) {
  const bare = { ...recording, snapshots: [] };
  for (let t = 0; t <= recording.duration; t += 370) expect(stateAt(recording, t).state).toEqual(stateAt(bare, t).state);
  for (let i = 1; i < recording.events.length; i++) expect(recording.events[i]!.t).toBeGreaterThanOrEqual(recording.events[i - 1]!.t);
}

/** What an author keeps must also be what the server accepts. */
const replaceChapter: typeof replace = (...given) => {
  const result = replace(...given);
  expect(recordingProblem(result.recording)).toBeNull();
  return result;
};

describe('recording a chapter again', () => {
  it('leaves the rest untouched when the new chapter ends as the old one', () => {
    const old = course();
    const take = takeOf(old, 0, (s) => {
      s.wait(1000);
      s.type('// un');
      s.wait(500);
      s.type('\n');
      s.wait(700);
    });
    const before = JSON.stringify(old);
    const { recording, sameEnd } = replaceChapter(old, 0, take, NONE);
    expect(JSON.stringify(old)).toBe(before);
    expect(isCourseRecording(recording)).toBe(true);
    expect(sameEnd).toBe(true);
    expect(recording.duration).toBe(old.duration - 4000 + 2200);
    expect(recording.chapters.map(c => c.stale ?? false)).toEqual([false, false, false]);
    expect(recording.chapters.map(c => c.t)).toEqual([3000, 5200, 5200 + 12_100]);
    for (let t = 0; t <= 3000; t += 100) expect(stateAt(recording, t).state).toEqual(stateAt(old, t).state);
    expectSameAfter(recording, old, 7001, -1800);
    expectSnapshotsExact(recording);
  });

  it('marks the following chapters when it ends otherwise, and still replays them as they were', () => {
    const old = course();
    const take = takeOf(old, 1, (s) => {
      s.type('// autre chose\n');
      s.montage.wires.shift();
      s.recorder.captureMontage(s.montage);
      s.launch(B);
      s.wait(16_000);
    });
    const { recording, sameEnd } = replaceChapter(old, 1, take, NONE);
    expect(sameEnd).toBe(false);
    expect(recording.chapters.map(c => c.stale ?? false)).toEqual([false, false, true]);
    // The third chapter starts in the middle of a simulation launched in the chapter that is gone.
    expectSameAfter(recording, old, 19_101, recording.duration - old.duration);
    expectSnapshotsExact(recording);
    // Before the mark of the third chapter, the new take is what shows.
    expect(stateAt(recording, chapterSpan(recording, 1).end).state.montage.code.text).toContain('autre chose');
  });

  it('records a marked chapter from the real end of the one before, and clears its mark', () => {
    const old = course();
    const first = replaceChapter(old, 0, takeOf(old, 0, (s) => { s.type('// nouveau\n'); s.wait(1500); }), NONE).recording;
    expect(first.chapters.map(c => c.stale ?? false)).toEqual([false, true, true]);
    const expected = stateAt(first, chapterSpan(first, 1).end).state;
    const take = takeOf(first, 1, (s) => {
      expect(s.montage.code.text).toContain('nouveau');
      expect(s.montage.code.text).not.toContain('// un');
      s.wait(2000);
      s.montage.parts = clone(expected.montage.parts);
      s.montage.wires = clone(expected.montage.wires);
      s.montage.code.text = expected.montage.code.text;
      s.recorder.captureMontage(s.montage);
      s.wait(1000);
    });
    const second = replaceChapter(first, 1, take, NONE);
    expect(second.sameEnd).toBe(true);
    expect(second.recording.chapters.map(c => c.stale ?? false)).toEqual([false, false, false]);
    expectSameAfter(second.recording, first, chapterSpan(first, 2).start + 1, second.recording.duration - first.duration);
    expectSnapshotsExact(second.recording);
  });

  it('starts the last chapter again with the simulation stopped, and ends the course with it', () => {
    const old = course();
    const { recording } = replaceChapter(old, 2, takeOf(old, 2, (s) => {
      s.wait(500);
      s.type('// fin\n');
    }), NONE);
    const { start } = chapterSpan(old, 2);
    expect(recording.duration).toBe(start + 500);
    expect(stateAt(recording, start).state.sim).not.toBeNull();
    expect(stateAt(recording, start + 1).state.sim).toBeNull();
    expect(stateAt(recording, recording.duration).state.montage.code.text).toContain('// fin');
    expect(indexSimRuns(recording)[0]!.endT).toBe(start + 1);
    expectSnapshotsExact(recording);
  });

  it('keeps only the programs still used, each once', () => {
    const old = course();
    const same = replaceChapter(old, 0, takeOf(old, 0, (s) => { s.launch(A); s.wait(1000); s.stop(); }), NONE).recording;
    expect(Object.values(same.programs).map(p => p.hex)).toEqual([':AA']);
    const both = replaceChapter(old, 0, takeOf(old, 0, (s) => { s.launch(B); s.wait(1000); s.stop(); }), NONE).recording;
    expect(Object.values(both.programs).map(p => p.hex).sort()).toEqual([':AA', ':BB']);
    const again = replaceChapter(both, 0, takeOf(both, 0, s => s.wait(1000)), NONE).recording;
    expect(Object.values(again.programs).map(p => p.hex)).toEqual([':AA']);
  });

  it('moves the checkpoints with their chapter, inside it', () => {
    const old = course();
    const { recording, movedCheckpoints } = replaceChapter(old, 1, takeOf(old, 1, s => s.wait(3000)), NONE);
    const delta = 3000 - 12_100;
    expect(recording.checkpoints!.map(cp => cp.t)).toEqual([2000, 8000, 9500, 10_000, 25_000 + delta]);
    expect(movedCheckpoints).toBe(2);
  });

  it('plays through from start to end without a jump', () => {
    const old = course();
    const { recording } = replaceChapter(old, 1, takeOf(old, 1, (s) => { s.launch(B); s.wait(5000); }), NONE);
    const launched: string[] = [];
    let position: { epoch: number; cycles: number } | null = null;
    const host: PlayerHost = {
      showState() {}, showEvent() {}, audioPlay() {}, audioPause() {}, changed() {},
      audioPosition: () => null,
      simStart(run, program) { launched.push(program.hex); position = { epoch: 0, cycles: 0 }; expect(run.items.length).toBeGreaterThanOrEqual(0); },
      simStop() { position = null; },
      simTarget(epoch, cycles) { position = { epoch, cycles }; },
      simPosition: () => position,
    };
    const player = new CoursePlayer(recording, host);
    player.play(0);
    for (let now = 0; player.status === 'playing'; now += 100) {
      player.tick(now);
      expect(player.currentState).toEqual(stateAt(recording, player.time).state);
    }
    expect(launched).toEqual([':BB', ':AA']);
    expect(player.status).toBe('ended');
  });
});

describe('the voice of a chapter recorded again', () => {
  it('puts the new voice between the two halves of the old one, then keeps only what is heard', () => {
    const old = course();
    const total = old.duration;
    const take = takeOf(old, 1, s => s.wait(2000));
    const first = replaceChapter(old, 1, take, { course: { size: 900 }, take: { size: 50 } });
    expect(first.audio).toEqual([{ source: 'course', o: 0, l: 900 }, { source: 'take', o: 0, l: 50 }]);
    expect(first.recording.voice).toEqual([
      { o: 0, l: 900, from: 0, at: 0, d: 7000 },
      { o: 900, l: 50, from: 0, at: 7000, d: 2000 },
      { o: 0, l: 900, from: 19_100, at: 9000, d: total - 19_100 },
    ]);
    // The same chapter once more: the first take is not stored any longer.
    const again = replaceChapter(first.recording, 1, takeOf(first.recording, 1, s => s.wait(3000)), { course: { size: 950 }, take: { size: 70 } });
    expect(again.audio).toEqual([{ source: 'course', o: 0, l: 900 }, { source: 'take', o: 0, l: 70 }]);
    expect(again.recording.voice!.map(piece => [piece.o, piece.l, piece.from, piece.at, piece.d])).toEqual([
      [0, 900, 0, 0, 7000], [900, 70, 0, 7000, 3000], [0, 900, 19_100, 10_000, total - 19_100],
    ]);
  });

  it('stays silent where nothing was said', () => {
    const old = course();
    const take = takeOf(old, 1, s => s.wait(2000));
    expect(replaceChapter(old, 1, take, { course: { size: 900 }, take: null }).recording.voice!.map(p => [p.at, p.d]))
      .toEqual([[0, 7000], [9000, old.duration - 19_100]]);
    expect(replaceChapter(old, 1, take, { course: null, take: { size: 50 } }).recording.voice!.map(p => [p.at, p.d]))
      .toEqual([[7000, 2000]]);
  });
});

describe('two montages that look the same', () => {
  it('does not mind the ids, but minds the rest', () => {
    const a = baseMontage();
    const b = clone(a);
    const led = b.parts.find(part => part.type === 'led')!;
    const oldId = led.id;
    led.id = 'led99';
    for (const wire of b.wires) {
      wire.id = `x${wire.id}`;
      wire.from = wire.from.replace(new RegExp(`^${oldId}:`), 'led99:');
      wire.to = wire.to.replace(new RegExp(`^${oldId}:`), 'led99:');
    }
    b.parts.reverse();
    b.code.text += '\n';
    expect(sameMontage(a, b)).toBe(true);
    led.x += 1;
    expect(sameMontage(a, b)).toBe(false);
    led.x -= 1;
    b.code.text += 'x';
    expect(sameMontage(a, b)).toBe(false);
  });
});
