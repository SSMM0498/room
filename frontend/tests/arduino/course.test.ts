import { describe, expect, it } from 'vitest';
import type { ActionLogEntry, ArduinoMontage, SimulationSnapshot } from '~/types/arduino';
import { CoursePlayer, type PlayerHost } from '~/lib/arduino/course/player';
import { describeIntent } from '~/lib/arduino/course/intents';
import { base64ToBytes, bytesToBase64, CourseRecorder } from '~/lib/arduino/course/recorder';
import {
  applyCircuitPatch,
  applyCodeEdit,
  applyViewPatch,
  clone,
  diffCircuit,
  diffText,
  diffView,
  indexSimRuns,
  isCourseRecording,
  montageGaps,
  simTargetAt,
  stateAt,
  viewOf,
} from '~/lib/arduino/course/state';
import type {
  CourseEvent,
  CourseProgram,
  CourseRecording,
  CourseState,
  SimRun,
  SimView,
} from '~/lib/arduino/course/types';
import { RealtimeRunner, type RunnerScript } from '~/lib/arduino/sim/runner';
import { compileHex, exampleMontage } from './helpers';

// Replayable courses: what is recorded must be enough to rebuild, at any
// instant, exactly what the instructor had — the montage, the program and the
// simulation.

const CYCLES_PER_MILLI = 16_000;

function fakeClock() {
  let now = 0;
  return { now: () => now, advance: (ms: number) => { now += ms; } };
}

function baseMontage(): ArduinoMontage {
  const montage = exampleMontage('ex-02-pwm-led');
  montage.code.text = 'void setup() {\n}\n\nvoid loop() {\n}\n';
  return montage;
}

const PROGRAM: CourseProgram = { hex: ':00000001FF', flash: { used: 10, max: 32256 }, ram: { used: 9, max: 2048 } };

describe('what changed between two montages', () => {
  it('rebuilds the circuit after additions, changes, removals and a new order', () => {
    const before = baseMontage();
    const after = clone(before);
    after.parts.push({ id: 'led77', type: 'led', x: 5, y: -20, rot: 0, props: { color: 'green' } });
    after.parts[1]!.x += 3;
    after.parts = after.parts.filter(part => part.type !== 'resistor');
    after.wires.pop();
    after.wires.push({ id: 'w99', from: 'uno:13', to: 'bb1:a3', color: '#fff', bends: [[1, 2]] });
    after.wires.reverse();

    const patch = diffCircuit(before, after)!;
    const rebuilt = clone(before);
    applyCircuitPatch(rebuilt, patch);
    expect(rebuilt.parts).toEqual(after.parts);
    expect(rebuilt.wires).toEqual(after.wires);
    expect(diffCircuit(after, rebuilt)).toBeNull();
  });

  it('describes typing and deleting by position', () => {
    expect(diffText('abc', 'abc')).toBeNull();
    expect(diffText('int a;', 'int ab;')).toEqual({ o: 5, d: 0, s: 'b' });
    expect(diffText('int ab;', 'int a;')).toEqual({ o: 5, d: 1, s: '' });
    const cases: Array<[string, string]> = [
      ['', 'void setup() {}'],
      ['delay(500);\ndelay(500);', 'delay(500);\ndelay(50);'],
      ['aaaa', 'aa'],
      ['x = 1;\ny = 2;', 'x = 10;\nz = 3;\ny = 2;'],
      ['éàü', 'éü'],
    ];
    for (const [before, after] of cases) {
      expect(applyCodeEdit(before, diffText(before, after)!)).toBe(after);
    }
  });
});

describe('gestures', () => {
  function session() {
    const clock = fakeClock();
    const montage = baseMontage();
    const recorder = new CourseRecorder({ montage, locale: 'fr', now: clock.now });
    recorder.start();
    return { clock, montage, recorder };
  }
  const wire = (x: number) => ({ kind: 'wire' as const, color: '#f00', pts: [[0, 0], [x, 10]] as [number, number][] });

  it('puts the pointer exactly where the click is', () => {
    const { clock, recorder } = session();
    recorder.setPointer({ x: 10, y: 10 });
    clock.advance(10); // too soon for the pointer alone
    recorder.click({ x: 14.4, y: 11 });
    clock.advance(500);
    recorder.click({ x: 14.4, y: 11 });
    const { events } = recorder.finish();
    expect(events.map(event => event.a)).toEqual(['ui:pointer', 'ui:pointer', 'ui:click', 'ui:click']);
    expect(events[1]).toMatchObject({ t: 10, p: { x: 14, y: 11 } });
  });

  it('shows a wire while it is drawn, at any instant, and no longer once it is placed', () => {
    const { clock, montage, recorder } = session();
    for (let i = 0; i < 100; i++) {
      recorder.setDraft(wire(i));
      clock.advance(10);
    }
    recorder.tick();
    const drawnAt = recorder.time;
    clock.advance(11_000);
    recorder.tick(); // a complete state is taken with the wire still in hand
    clock.advance(100);
    montage.wires.push({ id: 'w99', from: 'uno:13', to: 'bb1:a3', color: '#f00', bends: [] });
    recorder.captureMontage(montage);
    recorder.setDraft(null);
    recorder.setDraft(null);
    const recording = recorder.finish();
    const drafts = recording.events.filter(event => event.a === 'ui:draft');
    expect(drafts.length).toBeLessThanOrEqual(22);
    expect(drafts.filter(event => event.p === null)).toHaveLength(1);
    expect(stateAt(recording, drawnAt).state.ui.draft).toEqual(wire(99));
    expect(stateAt(recording, drawnAt + 11_050).state.ui.draft).toEqual(wire(99));
    const end = stateAt(recording, recording.duration).state;
    expect(end.ui.draft).toBeUndefined();
    expect(end.montage).toEqual(montage);
  });

  it('never changes the montage', () => {
    const { montage, recorder } = session();
    recorder.click({ x: 1, y: 1 });
    recorder.intent('undo');
    recorder.setDraft(wire(5));
    const recording = recorder.finish();
    expect(recording.events.filter(event => event.a === 'ui:intent')).toEqual([{ t: 0, a: 'ui:intent', p: { k: 'undo' } }]);
    expect(stateAt(recording, 0).state.montage).toEqual(montage);
  });

  it('names an action with the keys of the viewer\'s own computer', () => {
    expect(describeIntent('redo', 'fr', false)).toEqual({ label: 'Rétablir', keys: ['Ctrl', 'Maj', 'Z'] });
    expect(describeIntent('redo', 'en', true)).toEqual({ label: 'Redo', keys: ['⌘', '⇧', 'Z'] });
    expect(describeIntent('example', 'en', true)!.keys).toEqual([]);
    expect(describeIntent('something-newer', 'fr', true)).toBeNull();
    expect(describeIntent('toString', 'fr', true)).toBeNull();
  });
});

describe('the check that nothing of the montage is missed', () => {
  it('says nothing when the recording follows the montage', () => {
    const montage = baseMontage();
    const recorder = new CourseRecorder({ montage, locale: 'fr', now: () => 0 });
    recorder.start();
    montage.parts[2]!.x += 1;
    montage.wires.pop();
    montage.code.text += '// end';
    recorder.captureMontage(montage);
    expect(recorder.montageGaps(montage)).toEqual([]);
    montage.code.mode = 'blocks';
    recorder.captureMontage(montage); // blocks not given yet
    expect(recorder.montageGaps(montage)).toEqual([]);
    montage.code.blocks = { blocks: { languageVersion: 0 } };
    recorder.captureMontage(montage);
    montage.code.mode = 'text'; // the blocks stay in the montage, unused
    recorder.captureMontage(montage);
    expect(recorder.montageGaps(montage)).toEqual([]);
  });

  it('names a field the recorder does not know', () => {
    const montage = baseMontage() as ArduinoMontage & { notes?: string[] };
    const recorder = new CourseRecorder({ montage, locale: 'fr', now: () => 0 });
    recorder.start();
    montage.notes = ['Attention à la polarité'];
    recorder.captureMontage(montage);
    expect(recorder.montageGaps(montage)).toEqual(['notes']);
  });

  it('names a change that was not reported', () => {
    const montage = baseMontage();
    const copy = clone(montage);
    montage.parts[1]!.x += 1;
    expect(montageGaps(montage, copy)).toEqual(['parts[1].x']);
  });
});

/** Records 35 seconds of work and keeps, at chosen times, what the instructor really had. */
function recordSession() {
  const clock = fakeClock();
  const montage = baseMontage();
  const recorder = new CourseRecorder({ montage, locale: 'fr', now: clock.now });
  const truth: Array<{ t: number; montage: ArduinoMontage; tab: string; parts: string[] }> = [];
  let tab: 'problems' | 'serial' = 'problems';
  let selection: string[] = [];
  const keep = () => truth.push({ t: recorder.time, montage: clone(montage), tab, parts: selection.slice() });
  /** Time passes; the page calls `tick` once a second. */
  const wait = (ms: number) => {
    for (let left = ms; left > 0; left -= 1000) {
      clock.advance(Math.min(1000, left));
      recorder.tick();
    }
  };

  recorder.start();
  recorder.setView({ cx: 100, cy: -200, w: 800, h: 600 });

  // A component is dragged in 20 steps.
  montage.parts.push({ id: 'led50', type: 'led', x: 2, y: -20, rot: 0, props: { color: 'red' } });
  for (let step = 0; step < 20; step++) {
    clock.advance(40);
    montage.parts[montage.parts.length - 1]!.x = 2 + step;
    recorder.setPointer({ x: 50 + step * 10, y: -480 });
    recorder.captureMontage(montage);
  }
  selection = ['led50'];
  recorder.setSelection(selection, []);
  clock.advance(500);
  keep();

  // The program is typed one character at a time, with a correction.
  const typed = '  pinMode(9, OUTPUTT);';
  const at = montage.code.text.indexOf('\n}') + 0;
  let text = montage.code.text;
  for (let i = 0; i < typed.length; i++) {
    clock.advance(90);
    text = `${text.slice(0, at + i)}${typed[i]}${text.slice(at + i)}`;
    montage.code.text = text;
    recorder.captureMontage(montage);
  }
  clock.advance(300);
  const extra = text.indexOf('TT);') + 1;
  montage.code.text = `${text.slice(0, extra)}${text.slice(extra + 1)}`;
  recorder.captureMontage(montage);
  recorder.setCodeSelection(extra, extra);
  keep();

  // A wire goes, the simulation runs, a second chapter starts.
  wait(4000);
  recorder.addChapter('Le programme');
  montage.wires.shift();
  recorder.captureMontage(montage);
  keep();

  wait(8000);
  recorder.captureMontage(montage);
  recorder.simStarted(PROGRAM);
  tab = 'serial';
  recorder.setTab(tab);
  for (let i = 1; i <= 20; i++) {
    clock.advance(250);
    recorder.simClock(0, i * 250 * CYCLES_PER_MILLI);
    recorder.tick();
  }
  recorder.simAction({ t: 5000, c: 5000 * CYCLES_PER_MILLI + 7, act: 'sim:press', p: { id: 'btn1' } });
  keep();
  clock.advance(1000);
  recorder.simClock(0, 6000 * CYCLES_PER_MILLI);
  recorder.simStopped();

  // A pause: nothing is recorded and the clock stands still.
  clock.advance(1500);
  recorder.pause();
  const pausedAt = recorder.time;
  clock.advance(60_000);
  montage.parts.pop();
  recorder.captureMontage(montage);
  expect(recorder.time).toBe(pausedAt);
  montage.parts.push({ id: 'led50', type: 'led', x: 21, y: -20, rot: 0, props: { color: 'red' } });
  recorder.start();

  wait(12_000);
  montage.parts[0]!.y += 1;
  recorder.captureMontage(montage);
  keep();
  clock.advance(1000);
  recorder.tick();

  return { recording: recorder.finish(), truth, final: clone(montage) };
}

describe('recording', () => {
  const { recording, truth, final } = recordSession();

  it('produces a document a player accepts', () => {
    expect(isCourseRecording(recording)).toBe(true);
    expect(isCourseRecording({ ...recording, format: 1 })).toBe(true);
    expect(isCourseRecording({ ...recording, format: 3 })).toBe(false);
    expect(isCourseRecording(JSON.parse(JSON.stringify(recording)))).toBe(true);
    expect(recording.duration).toBeGreaterThan(30_000);
    for (let i = 1; i < recording.events.length; i++) {
      expect(recording.events[i]!.t).toBeGreaterThanOrEqual(recording.events[i - 1]!.t);
    }
  });

  it('keeps the complete state every 10 seconds and at each chapter', () => {
    expect(recording.chapters).toEqual([{ t: expect.any(Number), title: 'Le programme' }]);
    const times = recording.snapshots.map(snapshot => snapshot.t);
    expect(times.length).toBeGreaterThanOrEqual(3);
    expect(times).toContain(recording.chapters[0]!.t);
    // No event is more than 10 seconds after the snapshot playback would start from.
    recording.events.forEach((event, index) => {
      const base = [...recording.snapshots].reverse().find(snapshot => snapshot.i <= index);
      expect(event.t - (base?.t ?? 0)).toBeLessThanOrEqual(10_500);
    });
  });

  it('gives back, at any time, exactly what the instructor had', () => {
    for (const moment of truth) {
      const { state } = stateAt(recording, moment.t);
      expect(state.montage, `montage at ${moment.t} ms`).toEqual(moment.montage);
      expect(state.ui.tab).toBe(moment.tab);
      expect(state.ui.parts).toEqual(moment.parts);
    }
    expect(stateAt(recording, recording.duration).state.montage).toEqual(final);
    expect(stateAt(recording, 0).state.montage).toEqual(recording.initial.montage);
  });

  it('gives the same state with or without the snapshots', () => {
    const bare = { ...recording, snapshots: [] };
    for (let t = 0; t <= recording.duration; t += 1700) {
      expect(stateAt(recording, t).state).toEqual(stateAt(bare, t).state);
    }
  });

  it('records the typing with its position, and the deletion', () => {
    const edits = recording.events.filter((event): event is Extract<CourseEvent, { a: 'code' }> => event.a === 'code');
    expect(edits.length).toBe('  pinMode(9, OUTPUTT);'.length + 1);
    expect(edits[0]!.p).toMatchObject({ d: 0, s: ' ' });
    expect(edits[edits.length - 1]!.p).toMatchObject({ d: 1, s: '' });
    expect(final.code.text).toContain('pinMode(9, OUTPUT);');
  });

  it('knows each run of the simulation, its gestures and its clock', () => {
    const runs = indexSimRuns(recording);
    expect(runs).toHaveLength(1);
    const run = runs[0]!;
    expect(run.endT - run.startT).toBe(6000);
    expect(run.items).toEqual([{ c: 5000 * CYCLES_PER_MILLI + 7, kind: 'press', id: 'btn1' }]);
    expect(simTargetAt(run, run.startT)).toEqual({ epoch: 0, cycles: 0 });
    expect(simTargetAt(run, run.startT + 1000)).toEqual({ epoch: 0, cycles: 1000 * CYCLES_PER_MILLI });
    // Between two reports the simulation is taken to run at real speed.
    expect(simTargetAt(run, run.startT + 1100).cycles).toBe(1100 * CYCLES_PER_MILLI);
    // The montage the run started with is the one of that moment.
    expect(run.montage).toEqual(stateAt(recording, run.startT).state.montage);
  });

  it('carries the EEPROM content as text', () => {
    const bytes = new Uint8Array(1024).fill(0xff);
    bytes[0] = 7;
    bytes[1023] = 0;
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
  });
});

/** A page reduced to what the player drives: a montage, a simulation position and a voice. */
class FakeHost implements PlayerHost {
  montage: ArduinoMontage | null = null;
  tab = '';
  log: string[] = [];
  position: { epoch: number; cycles: number } | null = null;
  target: { epoch: number; cycles: number } | null = null;
  voice: { playing: boolean; at: number; rate: number } = { playing: false, at: 0, rate: 1 };
  /** When true the simulation follows its target at once. */
  instantSim = true;

  showState(state: CourseState): void {
    this.montage = clone(state.montage);
    this.tab = state.ui.tab;
  }

  showEvent(event: CourseEvent, state: CourseState): void {
    if (!this.montage) return;
    if (event.a === 'circuit') applyCircuitPatch(this.montage, event.p);
    if (event.a === 'code') this.montage.code.text = applyCodeEdit(this.montage.code.text, event.p);
    if (event.a === 'ui:tab') this.tab = state.ui.tab;
  }

  simStart(run: SimRun): void {
    this.log.push(`start@${run.startT}`);
    this.position = { epoch: 0, cycles: 0 };
  }

  simStop(): void {
    this.log.push('stop');
    this.position = null;
  }

  simTarget(epoch: number, cycles: number): void {
    this.target = { epoch, cycles };
    if (this.instantSim && this.position) this.position = { epoch, cycles };
  }

  simPosition() {
    return this.position;
  }

  audioPlay(atMs: number, rate: number): void {
    this.voice = { playing: true, at: atMs, rate };
  }

  audioPause(): void {
    this.voice.playing = false;
  }

  audioPosition(): number | null {
    return null;
  }

  changed(): void {}
}

function playFor(player: CoursePlayer, from: number, ms: number): number {
  let now = from;
  for (let elapsed = 0; elapsed < ms; elapsed += 16) {
    now += 16;
    player.tick(now);
  }
  return now;
}

describe('playback', () => {
  const { recording, truth, final } = recordSession();
  const runStart = indexSimRuns(recording)[0]!.startT;

  it('rebuilds the instructor\'s work event by event', () => {
    const host = new FakeHost();
    const player = new CoursePlayer(recording, host);
    expect(host.montage).toEqual(recording.initial.montage);
    expect(player.status).toBe('paused');

    player.play(0);
    let now = 0;
    for (const moment of truth) {
      while (player.time < moment.t && player.status !== 'ended') {
        now += 4;
        player.tick(now);
      }
      // Within one 4 ms step of the instant: the next step has not been played yet.
      if (player.time - moment.t < 4) expect(stateAt(recording, player.time).state.montage).toEqual(host.montage);
    }
    playFor(player, now, recording.duration);
    expect(player.status).toBe('ended');
    expect(player.time).toBe(recording.duration);
    expect(host.montage).toEqual(final);
    expect(host.voice.playing).toBe(false);
    expect(host.log).toEqual([`start@${runStart}`, 'stop']);
  });

  it('jumps to any instant and shows its exact state', () => {
    const host = new FakeHost();
    const player = new CoursePlayer(recording, host);
    for (const moment of [...truth].reverse()) {
      player.seek(moment.t);
      expect(host.montage).toEqual(moment.montage);
      expect(host.tab).toBe(moment.tab);
    }
    player.seek(recording.duration + 5000);
    expect(player.time).toBe(recording.duration);
    player.seek(-10);
    expect(player.time).toBe(0);
  });

  it('pauses and goes on from the same instant, at the chosen speed', () => {
    const host = new FakeHost();
    const player = new CoursePlayer(recording, host);
    player.play(1000);
    let now = playFor(player, 1000, 2000);
    expect(player.time).toBeGreaterThan(1900);
    expect(host.voice).toMatchObject({ playing: true, rate: 1 });

    player.pause();
    const pausedAt = player.time;
    now = playFor(player, now, 3000);
    expect(player.time).toBe(pausedAt);
    expect(host.voice.playing).toBe(false);

    player.setRate(2);
    player.play(now);
    expect(host.voice).toMatchObject({ playing: true, at: pausedAt, rate: 2 });
    playFor(player, now, 1000);
    expect(player.time - pausedAt).toBeGreaterThan(1900);
    expect(player.time - pausedAt).toBeLessThan(2100);

    player.skip(-10_000);
    expect(player.time).toBe(0);
  });

  it('starts the simulation where the course is and stops it with it', () => {
    const host = new FakeHost();
    const player = new CoursePlayer(recording, host);
    player.seek(runStart + 2000);
    expect(host.log).toEqual([`start@${runStart}`]);
    expect(host.target).toEqual({ epoch: 0, cycles: 2000 * CYCLES_PER_MILLI });
    // Further in the same run: the simulation goes on from where it is.
    player.seek(runStart + 4000);
    expect(host.log).toEqual([`start@${runStart}`]);
    // Back: it has to be computed again from the launch.
    player.seek(runStart + 1000);
    expect(host.log).toEqual([`start@${runStart}`, `start@${runStart}`]);
    player.seek(runStart + 7000);
    expect(host.log[host.log.length - 1]).toBe('stop');
  });

  it('never waits for the simulation when the recording holds what it showed', () => {
    const host = new FakeHost();
    host.instantSim = false;
    const player = new CoursePlayer(recording, host);
    expect(player.tracked).toBe(true);
    player.play(0);
    player.seek(runStart + 3000);
    expect(player.status).toBe('playing');
    expect(host.voice.playing).toBe(true);
    const from = player.time;
    playFor(player, 0, 1000);
    expect(player.time - from).toBeGreaterThan(900);
    expect(player.status).toBe('playing');
  });

  it('tells when the simulation is ready to be handed over, and leaves it running', () => {
    const host = new FakeHost();
    host.instantSim = false;
    const player = new CoursePlayer(recording, host);
    player.seek(runStart + 4000);
    // The simulation is computed out of sight: here it is half way.
    expect(player.simulationClock).toEqual({ epoch: 0, cycles: 4000 * CYCLES_PER_MILLI });
    expect(player.simulationReady).toBe(false);
    expect(player.simulationProgress).toBe(0);
    host.position = { epoch: 0, cycles: 2000 * CYCLES_PER_MILLI };
    expect(player.simulationProgress).toBeCloseTo(0.5, 5);
    expect(player.simulationReady).toBe(false);
    host.position = { epoch: 0, cycles: 4000 * CYCLES_PER_MILLI };
    expect(player.simulationReady).toBe(true);

    player.handOverSimulation();
    expect(host.log).toEqual([`start@${runStart}`]);
    expect(player.simulationClock).toBeNull();
    // Back to the course: its simulation is computed again from the launch.
    player.seek(runStart + 4000);
    expect(host.log).toEqual([`start@${runStart}`, `start@${runStart}`]);

    // Where no simulation runs there is nothing to hand over.
    player.seek(runStart - 1000);
    expect(player.simulationReady).toBe(false);
    expect(player.simulationClock).toBeNull();
  });

  it('waits for the simulation of a recording without the display (format 1), then goes on', () => {
    const host = new FakeHost();
    host.instantSim = false;
    const player = new CoursePlayer({ ...recording, format: 1 }, host);
    expect(player.tracked).toBe(false);
    player.play(0);
    player.seek(runStart + 3000);
    expect(player.status).toBe('waiting');
    expect(host.voice.playing).toBe(false);

    const heldAt = player.time;
    let now = playFor(player, 0, 500);
    expect(player.time).toBe(heldAt);

    host.position = { epoch: 0, cycles: 3000 * CYCLES_PER_MILLI };
    now = playFor(player, now, 32);
    expect(player.status).toBe('playing');
    expect(host.voice).toMatchObject({ playing: true });
    expect(player.time).toBeGreaterThan(heldAt);

    // The simulation stalls: after 400 ms of delay the course holds again.
    playFor(player, now, 600);
    expect(player.status).toBe('waiting');
  });
});

// ------------------------------------------------- What the simulation showed

function shot(over: Partial<SimulationSnapshot> = {}): SimulationSnapshot {
  return {
    running: true,
    paused: false,
    autoPauseReason: null,
    simTimeMs: 0,
    cycles: 0,
    epoch: 0,
    speedPercent: 100,
    slowSpeedWarning: false,
    ledL: false,
    ledTX: false,
    ledRX: false,
    serialBaud: 9600,
    pinVoltages: {},
    pinOverload: {},
    componentVisuals: {},
    problems: [],
    ...over,
  };
}

describe('what the simulation showed', () => {
  it('describes what changed between two views and rebuilds the second', () => {
    const before = viewOf(shot({
      pinVoltages: { 13: 4.98765, A0: 2.5 },
      componentVisuals: { led1: { brightness: 0.123456, currentMa: 9.87654 }, lcd1: { lcd: { lines: ['Bonjour', ''], backlight: true, cursorCol: 0, cursorRow: 0, cursorVisible: false, blink: false } } },
    }));
    expect(before.volts['13']).toBe(4.99);
    expect(before.parts.led1).toEqual({ brightness: 0.12, currentMa: 9.88 });

    const after = viewOf(shot({
      ledL: true,
      ledTX: true,
      serialBaud: 115200,
      pinVoltages: { 13: 0, A1: 1.1 },
      pinOverload: { 9: true },
      componentVisuals: { led1: { brightness: 0.5 }, servo1: { servoAngle: 91.2, servoPulseUs: 1500 } },
      problems: [{ id: 'rt:x', severity: 'warning', source: 'runtime', message: 'm' }],
    }));
    const patch = diffView(before, after)!;
    expect(patch.volts).toEqual({ 13: 0, A1: 1.1, A0: null });
    expect(patch.parts).toEqual({ led1: { brightness: 0.5 }, servo1: { servoAngle: 91.2, servoPulseUs: 1500 }, lcd1: null });
    const rebuilt = applyViewPatch(before, JSON.parse(JSON.stringify(patch)));
    expect(rebuilt).toEqual(after);
    expect(diffView(after, rebuilt)).toBeNull();

    // What did not change is the same object: nothing is redrawn for it. What changed is a new one.
    const lit = applyViewPatch(after, { ledL: false });
    expect(lit.parts).toBe(after.parts);
    expect(lit.volts).toBe(after.volts);
    const moved = applyViewPatch(after, { parts: { servo1: { servoAngle: 10 } } });
    expect(moved.parts).not.toBe(after.parts);
    expect(after.parts.servo1!.servoAngle).toBe(91.2);

    // The first view of a run is recorded even when everything is off.
    expect(diffView(undefined, viewOf(shot({ serialBaud: 0 })))).toEqual({});
  });

  /** Forty seconds of a simulation that shows something new twenty times a second. */
  function recordShow() {
    const clock = fakeClock();
    const recorder = new CourseRecorder({ montage: baseMontage(), out: 'reste\n', locale: 'fr', now: clock.now });
    const truth: Array<{ t: number; view: SimView | null; out: string }> = [];
    let view: SimView | null = null;
    let out = 'reste\n';
    let epoch = 0;
    let step = 0;
    let line = 0;
    const keep = () => truth.push({ t: recorder.time, view: clone(view), out });
    /** The simulation runs for `ms`: a new view every 50 ms, a line of text every 200 ms. */
    const run = (ms: number) => {
      for (let elapsed = 0; elapsed < ms; elapsed += 50) {
        clock.advance(50);
        step++;
        const snapshot = shot({
          epoch,
          cycles: step * 50 * CYCLES_PER_MILLI,
          ledL: step % 10 < 5,
          ledTX: step % 4 === 0,
          pinVoltages: { 9: (step % 20) / 4, A0: 3.3 },
          componentVisuals: {
            led1: { brightness: (step % 20) / 20, currentMa: (step % 20) * 0.75 },
            servo1: { servoAngle: (step * 3) % 180, servoPulseUs: 1000 + (step % 100) * 10 },
            lcd1: { lcd: { lines: [`Tour ${Math.floor(step / 20)}`, ''], backlight: true, cursorCol: 0, cursorRow: 0, cursorVisible: false, blink: false } },
          },
          problems: step > 300 ? [{ id: 'rt:floating-A1', severity: 'warning', source: 'runtime', message: 'en l’air' }] : [],
        });
        recorder.simView(snapshot);
        recorder.simClock(epoch, snapshot.cycles);
        view = viewOf(snapshot);
        if (step % 4 === 0) {
          const text = `ligne ${++line}\n`;
          recorder.simOutput(text);
          out += text;
        }
        if (step % 20 === 0) recorder.tick();
        if (step % 33 === 0) keep();
      }
    };

    recorder.start();
    clock.advance(2000);
    keep();
    clock.advance(10);
    recorder.simStarted(PROGRAM);
    out = '';
    view = null;
    run(13_000);
    recorder.serialCleared();
    out = '';
    run(9000);
    // The board is reset: the program and its text start over.
    recorder.simAction({ t: 0, c: step * 50 * CYCLES_PER_MILLI, act: 'sim:reset', p: {} });
    epoch = 1;
    out = '';
    run(6000);
    // A pause: what the program still printed joins the recording when it resumes.
    recorder.pause();
    recorder.simOutput('pendant la pause\n');
    out += 'pendant la pause\n';
    clock.advance(30_000);
    recorder.start();
    run(7000);
    // Stopped: the lights go out, the text stays.
    recorder.simStopped();
    view = null;
    clock.advance(1500);
    recorder.tick();
    keep();
    clock.advance(1000);
    return { recording: recorder.finish(), truth };
  }

  it('gives at any instant what the instructor saw, with or without the 10-second states', () => {
    const { recording, truth } = recordShow();
    expect(recording.format).toBe(2);
    expect(isCourseRecording(JSON.parse(JSON.stringify(recording)))).toBe(true);
    expect(truth.length).toBeGreaterThan(20);
    expect(recording.snapshots.length).toBeGreaterThanOrEqual(3);

    const read = JSON.parse(JSON.stringify(recording)) as CourseRecording;
    const bare: CourseRecording = { ...read, snapshots: [] };
    for (const moment of truth) {
      for (const course of [read, bare]) {
        const { state } = stateAt(course, moment.t);
        expect(state.sim?.view ?? null).toEqual(moment.view);
        expect(state.out).toBe(moment.out);
      }
    }
    // At the end the simulation is stopped and the monitor still shows the last run.
    const end = stateAt(read, read.duration).state;
    expect(end.sim).toBeNull();
    expect(end.out).toContain('pendant la pause\n');
    expect(end.out!.startsWith('ligne')).toBe(true);
    // Before the launch the monitor shows what it held when the recording began.
    expect(stateAt(read, 1000).state.out).toBe('reste\n');
  });

  it('keeps the serial monitor\'s text out of the 10-second states', () => {
    const { recording } = recordShow();
    for (const snapshot of recording.snapshots) {
      expect(snapshot.state.out).toBeUndefined();
      expect(snapshot.outFrom).toBeGreaterThanOrEqual(0);
    }
    const withText = recording.snapshots.filter(snapshot => stateAt(recording, snapshot.t).state.out);
    expect(withText.length).toBeGreaterThan(2);
  });

  it('shows the recorded simulation through the player, wherever it jumps', () => {
    const { recording, truth } = recordShow();
    const host = new FakeHost();
    host.instantSim = false;
    const player = new CoursePlayer(recording, host);
    for (const moment of [...truth].reverse()) {
      player.seek(moment.t);
      expect(player.currentState.sim?.view ?? null).toEqual(moment.view);
      expect(player.currentState.out).toBe(moment.out);
    }
    // Played from the start, event by event, it ends on the same picture as a jump.
    player.seek(0);
    player.play(0);
    const target = truth[10]!;
    let now = 0;
    while (player.time < target.t) {
      now += 10;
      player.tick(now);
    }
    const jumped = stateAt(recording, player.time).state;
    expect(player.currentState.sim?.view).toEqual(jumped.sim?.view);
    expect(player.currentState.out).toBe(jumped.out);
  });
});

// ---------------------------------------------------------------- Simulation

const SKETCH = `#include <EEPROM.h>

volatile int count = 0;
volatile unsigned long lastEdge = 0;
int lastCount = -1;
int lastPot = -100;

void onPress() {
  count++;
  lastEdge = micros();
}

void setup() {
  Serial.begin(115200);
  byte boots = EEPROM.read(0);
  if (boots == 255) boots = 0;
  boots++;
  EEPROM.write(0, boots);
  pinMode(2, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(2), onPress, FALLING);
  Serial.print("boot ");
  Serial.println(boots);
}

void loop() {
  noInterrupts();
  int c = count;
  unsigned long edge = lastEdge;
  interrupts();
  if (c != lastCount) {
    lastCount = c;
    Serial.print("n=");
    Serial.print(c);
    Serial.print(" at ");
    Serial.println(edge);
  }
  int pot = analogRead(A0);
  if (abs(pot - lastPot) > 2) {
    lastPot = pot;
    Serial.print("pot=");
    Serial.println(pot);
  }
  while (Serial.available()) {
    Serial.print("rx:");
    Serial.println((char)Serial.read());
  }
}
`;

/** A push button that bounces on pin 2 and a potentiometer on A0. */
function gestureMontage(): ArduinoMontage {
  const montage = exampleMontage('ex-05-interrupt-counter');
  const pot = exampleMontage('ex-06-potentiometer');
  montage.parts.find(part => part.id === 'btn1')!.props!.bounce = true;
  montage.parts.push(pot.parts.find(part => part.id === 'pot1')!);
  pot.wires.forEach((wire, index) => montage.wires.push({ ...wire, id: `wp${index}` }));
  montage.code.text = SKETCH;
  return montage;
}

function watchRunner() {
  const serial: number[] = [];
  const actions: ActionLogEntry[] = [];
  const seen = { last: null as SimulationSnapshot | null, eeprom: null as Uint8Array | null, errors: [] as string[] };
  const runner = new RealtimeRunner({
    onSnapshot: (snapshot) => { seen.last = snapshot; },
    onSerial: (bytes) => { serial.push(...bytes); },
    onAction: (entry) => { actions.push(entry); },
    onError: (message) => { seen.errors.push(message); },
    onStarted: (eeprom) => { seen.eeprom = eeprom; },
  });
  return { runner, serial, actions, seen };
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function until(condition: () => boolean, what: string): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    await sleep(5);
  }
}

const text = (bytes: number[]) => new TextDecoder().decode(Uint8Array.from(bytes));

describe('replay of the simulation', () => {
  it('gives the recorded simulation again: same gestures at the same cycles, same output', async () => {
    const montage = gestureMontage();
    const hex = await compileHex(SKETCH);

    // --- The instructor's run, in real time, recorded as a course.
    const recorder = new CourseRecorder({ montage, locale: 'fr', now: () => performance.now() });
    const original = watchRunner();
    const feed = () => {
      while (original.actions.length > 0) recorder.simAction(original.actions.shift()!);
      const last = original.seen.last;
      if (last?.running) recorder.simClock(last.epoch, last.cycles);
    };
    recorder.start();
    recorder.simStarted({ hex, flash: { used: 0, max: 32256 }, ram: { used: 0, max: 2048 } });
    original.runner.start({ montage, hex, locale: 'fr' });
    recorder.simEeprom(original.seen.eeprom);

    const gestures: Array<() => void> = [
      () => original.runner.setButtonPressed('btn1', true),
      () => original.runner.setButtonPressed('btn1', false),
      () => original.runner.updateSensor('pot1', { value: 0.8 }),
      () => original.runner.serialWrite(new TextEncoder().encode('ok')),
      () => original.runner.setButtonPressed('btn1', true),
      () => original.runner.reset(),
      () => original.runner.setButtonPressed('btn1', false),
      () => original.runner.updateSensor('pot1', { value: 0.1 }),
      () => original.runner.setButtonPressed('btn1', true),
      () => original.runner.setButtonPressed('btn1', false),
    ];
    for (const gesture of gestures) {
      await sleep(90 + Math.round(Math.random() * 60));
      feed();
      gesture();
      feed();
    }
    await sleep(150);
    original.runner.pause();
    feed();
    const end = { epoch: original.seen.last!.epoch, cycles: original.seen.last!.cycles };
    original.runner.stop();
    recorder.simStopped();
    const recording = recorder.finish();
    expect(original.seen.errors).toEqual([]);
    expect(end.epoch).toBe(1);

    const recorded = text(original.serial);
    expect(recorded).toContain('boot 1');
    expect(recorded).toContain('boot 2');
    expect(recorded).toContain('rx:o');
    expect(recorded).toMatch(/n=[1-9]\d* at \d+/);
    expect(recorded).toMatch(/pot=8\d\d/);

    // --- The same course, read back from its file.
    const course = JSON.parse(JSON.stringify(recording)) as CourseRecording;
    const run = indexSimRuns(course)[0]!;
    expect(run.items.map(item => item.kind)).toEqual([
      'press', 'release', 'sensor', 'serial', 'press', 'reset', 'release', 'sensor', 'press', 'release',
    ]);
    expect(run.eeprom).toBeNull();
    const script = (): RunnerScript => ({ items: run.items, eeprom: null });

    // Replayed in one go, as after a jump to the end of the run.
    const atOnce = watchRunner();
    atOnce.runner.start({ montage: run.montage, hex, locale: 'fr', script: script() });
    atOnce.runner.setTarget(end.epoch, end.cycles);
    await until(
      () => atOnce.seen.last?.epoch === end.epoch && (atOnce.seen.last?.cycles ?? 0) >= end.cycles,
      'the replay to reach the end',
    );
    expect(atOnce.seen.last!.cycles).toBe(end.cycles);
    expect(text(atOnce.serial)).toBe(recorded);

    // Handed over to the viewer: the same simulation goes on, now in real time and with their gestures.
    const counts = [...recorded.matchAll(/n=(\d+)/g)].map(match => Number(match[1]));
    const lastCount = counts[counts.length - 1]!;
    atOnce.runner.goLive();
    await sleep(120);
    atOnce.runner.setButtonPressed('btn1', true);
    await sleep(80);
    atOnce.runner.setButtonPressed('btn1', false);
    await until(() => text(atOnce.serial).length > recorded.length + 4, 'the viewer\'s press to show');
    await sleep(100);
    const after = text(atOnce.serial);
    expect(after.startsWith(recorded)).toBe(true);
    const added = after.slice(recorded.length);
    // Not a new start: the program did not boot again and its counter goes on from where it was.
    expect(added).not.toContain('boot');
    const next = [...added.matchAll(/n=(\d+)/g)].map(match => Number(match[1]));
    expect(next.length).toBeGreaterThan(0);
    expect(next[0]).toBeGreaterThan(lastCount);
    expect(atOnce.seen.last!.epoch).toBe(end.epoch);
    expect(atOnce.seen.last!.cycles).toBeGreaterThan(end.cycles);
    expect(atOnce.seen.errors).toEqual([]);
    atOnce.runner.stop();

    // Replayed along the course's clock, as during normal playback.
    const along = watchRunner();
    along.runner.start({ montage: run.montage, hex, locale: 'fr', script: script() });
    for (let t = run.startT; t <= run.endT + 40; t += 40) {
      const target = simTargetAt(run, t);
      along.runner.setTarget(target.epoch, target.cycles);
      await until(
        () => along.seen.last !== null
          && (along.seen.last.epoch > target.epoch
            || (along.seen.last.epoch === target.epoch && along.seen.last.cycles >= target.cycles)),
        `the replay to reach ${t} ms`,
      );
    }
    along.runner.setTarget(end.epoch, end.cycles);
    await until(
      () => along.seen.last?.epoch === end.epoch && (along.seen.last?.cycles ?? 0) >= end.cycles,
      'the replay to reach the end',
    );
    expect(text(along.serial)).toBe(recorded);
    along.runner.stop();

    // A run recorded with a non-blank EEPROM starts from that content.
    const eeprom = new Uint8Array(1024).fill(0xff);
    eeprom[0] = 7;
    const withMemory = watchRunner();
    withMemory.runner.start({ montage: run.montage, hex, locale: 'fr', script: { items: [], eeprom } });
    withMemory.runner.setTarget(0, 100 * CYCLES_PER_MILLI);
    await until(() => (withMemory.seen.last?.cycles ?? 0) >= 100 * CYCLES_PER_MILLI, 'the replay with an EEPROM');
    expect(text(withMemory.serial)).toContain('boot 8');
    withMemory.runner.stop();
  });
});
