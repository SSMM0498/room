import { afterEach, describe, expect, it } from 'vitest';
import type { ArduinoMontage, SimTrace, SimulationSnapshot } from '~/types/arduino';
import { recordingProblem } from '~/lib/arduino/course/check';
import { CourseRecorder } from '~/lib/arduino/course/recorder';
import { indexSimRuns, simTargetAt, stateAt } from '~/lib/arduino/course/state';
import type { CourseRecording } from '~/lib/arduino/course/types';
import { ArduinoSimCore, CYCLES_PER_MILLI } from '~/lib/arduino/sim/core';
import { debugOk, DebugMap, traceOk } from '~/lib/arduino/sim/debug';
import type { RunnerScript } from '~/lib/arduino/sim/runner';
import { compileSteps } from './helpers';
import { Session } from './step-walk';

/** A program run line by line: where it stops, what its variables hold, and its exact replay. */

const SKETCH = `#include <Servo.h>
const int LED = 9;
int valeurs[4] = {3, 8, 5, 1};
int total;
float moyenne = 0;
bool allume = false;
char lettre = 'A';
String nom = "rOOm";
enum Etat { REPOS, ALERTE };
Etat etat = REPOS;
struct Point { int x; byte y; };
Point p = {4, 5};
unsigned long dernier;
Servo moteur;
const char* mot = "salut";

int additionner(int a, int b) {
  int somme = a + b;
  return somme;
}

void setup() {
  Serial.begin(9600);
  pinMode(LED, OUTPUT);
}

void loop() {
  static int tours = 0;
  tours++;
  total = 0;
  for (int i = 0; i < 4; i++) {
    int v = valeurs[i];
    total = additionner(total, v);
  }
  moyenne = total / 4.0;
  if (moyenne > 4 && !allume) {
    digitalWrite(LED, HIGH);
    allume = true;
    etat = ALERTE;
  }
  dernier = millis();
  nom += "!";
  delay(60);
}
`;

const led = (pin: string): ArduinoMontage => ({
  format: 1,
  parts: [
    { id: 'uno1', type: 'arduino-uno', x: 0, y: 0, rot: 0 },
    { id: 'led1', type: 'led', x: 30, y: 0, rot: 0, props: { color: 'red' } },
    { id: 'r1', type: 'resistor', x: 30, y: 10, rot: 0, props: { ohms: 220 } },
    { id: 'btn1', type: 'pushbutton', x: 40, y: 10, rot: 0 },
  ],
  wires: [
    { id: 'w1', from: `uno1:${pin}`, to: 'r1:1', color: 'red', bends: [] },
    { id: 'w2', from: 'r1:2', to: 'led1:A', color: 'red', bends: [] },
    { id: 'w3', from: 'led1:C', to: 'uno1:GND.1', color: 'black', bends: [] },
    { id: 'w4', from: 'btn1:1.l', to: 'uno1:2', color: 'blue', bends: [] },
    { id: 'w5', from: 'btn1:2.l', to: 'uno1:GND.2', color: 'black', bends: [] },
  ],
  code: { mode: 'text', text: '' },
} as unknown as ArduinoMontage);

const lineOf = (sketch: string, text: string) => sketch.split('\n').findIndex(line => line.includes(text)) + 1;

/** Goes from line to line on the core alone, without waiting. */
async function walk(sketch: string, montage = led('9')) {
  const { hex, debug } = await compileSteps(sketch);
  const core = new ArduinoSimCore({ montage, hex });
  const map = new DebugMap(debug);
  const seen: number[] = [];
  return {
    core,
    /** Goes on to this line. */
    to(line: number): void {
      for (let i = 0; i < 60; i++) {
        seen.push(this.next());
        if (seen.at(-1) === line) return;
      }
      throw new Error(`Line ${line} never came: ${seen.join(' ')}`);
    },
    /** The next line, or 0 when none comes within a second. */
    next(): number {
      return core.runUntil(core.cycles + 1000 * CYCLES_PER_MILLI, map.stops) ? map.lineAt(core.cpu.pc) : 0;
    },
    get vars() {
      return map.read(core.cpu);
    },
    get fn() {
      return map.functionAt(core.cpu.pc);
    },
    value(name: string) {
      return Object.values(map.read(core.cpu)).find(one => one.n === name)?.v;
    },
  };
}

describe('lines and variables of a program', () => {
  it('goes through the lines in the order they are executed', async () => {
    const run = await walk(SKETCH);
    const at = (text: string) => lineOf(SKETCH, text);
    const lines = Array.from({ length: 12 }, () => run.next());
    expect(lines).toEqual([
      at('Serial.begin'), at('pinMode'), at('pinMode') + 1,
      at('tours++'), at('total = 0'), at('for (int i'), at('int v ='), at('total = additionner'),
      at('int somme'), at('return somme'), at('return somme') + 1, at('for (int i'),
    ]);
  });

  it('reads every kind of variable', async () => {
    const run = await walk(SKETCH);
    run.to(lineOf(SKETCH, 'delay(60)'));
    expect(run.fn).toBe('loop');
    expect(run.value('valeurs')).toEqual(['3', '8', '5', '1']);
    expect(run.value('total')).toBe('17');
    expect(run.value('moyenne')).toBe('4.25');
    expect(run.value('allume')).toBe('true');
    expect(run.value('lettre')).toBe('\'A\'');
    expect(run.value('nom')).toBe('"rOOm!"');
    expect(run.value('etat')).toBe('ALERTE');
    expect(run.value('mot')).toBe('"salut"');
    expect(run.value('tours')).toBe('1');
    const point = Object.values(run.vars).find(one => one.n === 'p')!;
    expect(point).toMatchObject({ v: ['4', '5'], f: ['x', 'y'], t: 'Point' });
    // Constants never change, and what is inside a library's object says nothing to a learner.
    expect(run.value('LED')).toBeUndefined();
    expect(run.value('moteur')).toBeUndefined();
  });

  it('shows the variables of the function in progress, once they have a value', async () => {
    const run = await walk(SKETCH);
    run.to(lineOf(SKETCH, 'int somme'));
    expect(run.value('a')).toBe('0');
    expect(run.value('b')).toBe('3');
    expect(run.value('somme')).toBeUndefined();
    expect(run.value('i')).toBeUndefined();
    run.next();
    expect(run.value('somme')).toBe('3');
    run.to(lineOf(SKETCH, 'int v ='));
    expect(run.value('i')).toBe('1');
    run.to(lineOf(SKETCH, 'moyenne = total'));
    expect(run.value('i')).toBeUndefined();
  });

  it('gives places a recording can carry, and refuses damaged ones', async () => {
    const { debug } = await compileSteps(SKETCH);
    expect(debugOk(JSON.parse(JSON.stringify(debug)))).toBe(true);
    expect(debugOk(null)).toBe(false);
    expect(debugOk({ ...debug, lines: [[1e9, 3]] })).toBe(false);
    expect(debugOk({ ...debug, globals: [{ name: 'x', type: { k: 'int', n: 'int', s: 1e9 }, at: 256 }] })).toBe(false);
    expect(debugOk({ ...debug, globals: [{ name: 'x', type: { k: 'array', n: 'int[]', c: 1e6, of: { k: 'int', n: 'int', s: 2 } }, at: 256 }] })).toBe(false);
  });
});

describe('running line by line', () => {
  const sessions: Session[] = [];
  const open = () => {
    const session = new Session();
    sessions.push(session);
    return session;
  };
  afterEach(() => {
    for (const session of sessions.splice(0)) session.runner.stop();
  });

  const BLINK = `int tours = 0;
void setup() {
  pinMode(9, OUTPUT);
  pinMode(2, INPUT_PULLUP);
}
void loop() {
  tours++;
  digitalWrite(9, HIGH);
  int lu = digitalRead(2);
  delay(80);
  analogWrite(9, 64);
  digitalWrite(9, LOW);
}
`;

  it('stops before the first line, and time with it', async () => {
    const session = open();
    session.runner.start({ montage: led('9'), locale: 'fr', ...await compileSteps(BLINK) });
    const first = await session.until(shot => shot.trace?.held === true);
    expect(first.trace).toEqual({ mode: 'step', held: true, line: 3, fn: 'setup' });
    expect(session.value('tours')).toMatchObject({ v: '0' });
    expect(session.value('tours')!.c).toBeUndefined();
    await new Promise(done => setTimeout(done, 80));
    expect(session.last.cycles).toBe(first.cycles);
  });

  it('shows what each line has just done: the variable, the light, the PWM', async () => {
    const session = open();
    session.runner.start({ montage: led('9'), locale: 'fr', ...await compileSteps(BLINK) });
    await session.until(shot => shot.trace?.held === true);
    const brightness = () => session.last.componentVisuals.led1?.brightness ?? 0;
    await session.to(lineOf(BLINK, 'digitalWrite(9, HIGH)'));
    expect(session.value('tours')).toMatchObject({ v: '1', c: [0] });
    expect(brightness()).toBe(0);
    await session.next();
    expect(session.value('tours')!.c).toBeUndefined();
    const full = brightness();
    expect(full).toBeGreaterThan(0.5);
    await session.next();
    expect(session.value('lu')).toMatchObject({ v: '1', c: [0], s: 1 });

    // delay is one line, which lasts what it says.
    const before = session.last.simTimeMs;
    await session.next();
    expect(session.last.trace!.line).toBe(lineOf(BLINK, 'analogWrite'));
    expect(session.last.simTimeMs - before).toBeGreaterThanOrEqual(79);
    await session.next();
    expect(brightness()).toBeGreaterThan(0);
    expect(brightness()).toBeLessThan(full * 0.7);
    await session.next();
    expect(brightness()).toBe(0);
  });

  it('takes a button held down while the program is stopped', async () => {
    const session = open();
    session.runner.start({ montage: led('9'), locale: 'fr', ...await compileSteps(BLINK) });
    await session.until(shot => shot.trace?.held === true);
    await session.to(lineOf(BLINK, 'int lu'));
    session.runner.setButtonPressed('btn1', true);
    await session.next();
    expect(session.value('lu')!.v).toBe('0');
  });

  it('goes on slowly, then freely, and stops again when asked', async () => {
    const session = open();
    session.runner.start({ montage: led('9'), locale: 'fr', ...await compileSteps(BLINK) });
    await session.until(shot => shot.trace?.held === true);
    session.runner.step('slow');
    const started = performance.now();
    await session.until(shot => shot.trace!.held && shot.trace!.line === 4);
    await session.until(shot => shot.trace!.held && shot.trace!.line === 5);
    expect(performance.now() - started).toBeGreaterThan(900);

    session.runner.step('free');
    await session.until(shot => shot.trace!.mode === 'free' && Object.values(shot.vars!).some(one => one.n === 'tours' && Number(one.v) >= 3));
    session.runner.step('hold');
    const held = await session.until(shot => shot.trace!.held);
    expect(held.trace!.mode).toBe('step');
    expect(held.trace!.fn).toBe('loop');
  });

  it('is replayed to the same line, and handed over there', async () => {
    const program = await compileSteps(BLINK);
    const teacher = open();
    teacher.runner.start({ montage: led('9'), locale: 'fr', ...program });
    await teacher.until(shot => shot.trace?.held === true);
    await teacher.to(lineOf(BLINK, 'int lu'));
    teacher.runner.setButtonPressed('btn1', true);
    for (let i = 0; i < 9; i++) await teacher.next();
    const { cycles, trace, vars } = teacher.last;

    const script: RunnerScript = { items: teacher.gestures.map(({ c, p }) => ({ c, kind: 'press', id: String(p.id) })), eeprom: null };
    const learner = open();
    learner.runner.start({ montage: led('9'), locale: 'fr', ...program, script });
    learner.runner.setTarget(0, cycles);
    await learner.until(shot => shot.cycles === cycles);
    expect(learner.last.trace).toBeUndefined();
    learner.runner.goLive(trace);
    expect(learner.last.trace).toEqual(trace);
    const values = (from: typeof vars) => Object.fromEntries(Object.entries(from!).map(([id, one]) => [id, one.v]));
    expect(values(learner.last.vars)).toEqual(values(vars));

    // From here on they go at their own pace, through the same lines.
    await learner.next();
    await teacher.next();
    expect(learner.last.cycles).toBe(teacher.last.cycles);
    expect(learner.last.trace).toEqual(teacher.last.trace);
  });

  it('starts over at the first line when the board is reset', async () => {
    const session = open();
    session.runner.start({ montage: led('9'), locale: 'fr', ...await compileSteps(BLINK) });
    await session.until(shot => shot.trace?.held === true);
    await session.next();
    session.runner.reset();
    const again = await session.until(shot => shot.epoch === 1 && shot.trace?.held === true);
    expect(again.trace!.line).toBe(3);
  });
});

describe('what a recording says of the line and the variables', () => {
  it('is checked', () => {
    const trace = { mode: 'step', held: true, line: 3, fn: 'loop' };
    const x = { o: 0, n: 'x', t: 'int', v: '4' };
    expect(traceOk({ trace, vars: { x } }, false)).toBe(true);
    expect(traceOk({ trace: null, vars: { x: null } }, true)).toBe(true);
    expect(traceOk({ trace: null }, false)).toBe(false);
    expect(traceOk({ trace: { ...trace, line: 'x' } }, false)).toBe(false);
    expect(traceOk({ vars: { x: { ...x, v: { a: 1 } } } }, false)).toBe(false);
    expect(traceOk({ vars: { x: { ...x, v: Array.from({ length: 5000 }, () => '1') } } }, false)).toBe(false);
  });
});

describe('a course recorded line by line', () => {
  const view = (cycles: number, trace: SimTrace | undefined, value: string): SimulationSnapshot => ({
    running: true, paused: false, autoPauseReason: null, simTimeMs: cycles / CYCLES_PER_MILLI, cycles, epoch: 0, speedPercent: 100, slowSpeedWarning: false,
    ledL: false, ledTX: false, ledRX: false, serialBaud: 0, pinVoltages: {}, pinOverload: {}, componentVisuals: {}, problems: [],
    ...(trace ? { trace, vars: { 'g:tours': { o: 0, n: 'tours', t: 'int', v: value } } } : {}),
  });
  const at = (line: number): SimTrace => ({ mode: 'step', held: true, line, fn: 'loop' });

  async function recorded() {
    const { hex, debug } = await compileSteps(SKETCH);
    let now = 0;
    const recorder = new CourseRecorder({ montage: led('9'), locale: 'fr', now: () => now });
    recorder.start();
    now = 100;
    recorder.setTab('vars');
    recorder.simStarted({ hex, debug, flash: { used: 1, max: 2 }, ram: { used: 1, max: 2 } }, []);
    // Two lines in ten milliseconds, a long stop, then full speed.
    const show = (ms: number, shot: SimulationSnapshot) => {
      now = ms;
      recorder.simClock(shot.epoch, shot.cycles, shot.trace?.held);
      recorder.simView(shot);
    };
    show(200, view(1000, at(7), '0'));
    show(205, view(1000, at(7), '0'));
    show(210, view(1500, at(8), '1'));
    show(9000, view(1500, { mode: 'free', held: false, line: 0, fn: '' }, '1'));
    show(9010, view(1500 + 10 * CYCLES_PER_MILLI, { mode: 'free', held: false, line: 0, fn: '' }, '2'));
    now = 9600;
    recorder.simStopped();
    now = 10_000;
    return JSON.parse(JSON.stringify(recorder.finish())) as CourseRecording;
  }

  it('keeps every line, however close to the one before, and is accepted by the server', async () => {
    const recording = await recorded();
    expect(recordingProblem(recording)).toBeNull();
    expect(Object.values(recording.programs)[0]!.debug).toBeDefined();
    const shown = (t: number) => stateAt(recording, t).state;
    expect(shown(207).sim!.view).toMatchObject({ trace: at(7), vars: { 'g:tours': { v: '0' } } });
    expect(shown(5000).sim!.view).toMatchObject({ trace: at(8), vars: { 'g:tours': { v: '1' } } });
    expect(shown(5000).ui.tab).toBe('vars');
    expect(shown(9005).sim!.view!.trace!.mode).toBe('free');
  });

  it('keeps the simulation out of sight at the same cycle while the program is stopped', async () => {
    const recording = await recorded();
    const [run] = indexSimRuns(recording);
    expect(simTargetAt(run!, 220)).toMatchObject({ cycles: 1500, held: true });
    expect(simTargetAt(run!, 8999)).toMatchObject({ cycles: 1500, held: true });
    const later = simTargetAt(run!, 9200);
    expect(later.held).toBeUndefined();
    expect(later.cycles).toBeGreaterThan(1500);
  });

  it('refuses damaged places, values and lines', async () => {
    const spoil = async (change: (recording: CourseRecording) => void) => {
      const recording = await recorded();
      change(recording);
      return recordingProblem(recording);
    };
    const event = (recording: CourseRecording, a: string) => recording.events.find(one => one.a === a) as unknown as { p: Record<string, unknown>; h?: unknown };
    expect(await spoil((r) => { Object.values(r.programs)[0]!.debug = { lines: 'x' } as never; })).toBe('bad-programs');
    expect(await spoil((r) => { event(r, 'sim:view').p.trace = { mode: 'step', held: true, line: '<b>', fn: '' }; })).not.toBeNull();
    expect(await spoil((r) => { event(r, 'sim:clock').h = { a: 1 }; })).not.toBeNull();
    expect(await spoil((r) => { event(r, 'ui:tab').p.tab = 'elsewhere'; })).not.toBeNull();
  });
});
