import { afterEach, describe, expect, it } from 'vitest';
import type { ArduinoMontage, SimulationSnapshot } from '~/types/arduino';
import { recordingProblem } from '~/lib/arduino/course/check';
import { CourseRecorder } from '~/lib/arduino/course/recorder';
import { replaceChapter } from '~/lib/arduino/course/retake';
import { clone, indexSimRuns, runAt, simTargetAt, stateAt } from '~/lib/arduino/course/state';
import type { CourseEvent, CourseRecording } from '~/lib/arduino/course/types';
import { checkEvents } from '~/lib/arduino/live/check';
import { ArduinoSimCore, CYCLES_PER_MILLI } from '~/lib/arduino/sim/core';
import { DebugMap, debugOk, traceOk } from '~/lib/arduino/sim/debug';
import { compileCacheKey } from '~~/server/utils/arduino-compiler';
import { compileHex, compileSteps } from './helpers';
import { bench, lineOf, Session } from './step-walk';

/** The commands of a program run line by line, and the courses recorded this way: nothing may be lost, added or moved. */

const sessions: Session[] = [];
const open = () => {
  const session = new Session();
  sessions.push(session);
  return session;
};
afterEach(() => {
  for (const session of sessions.splice(0)) session.runner.stop();
});
const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));

const montage = (): ArduinoMontage => bench([
  { id: 'btn1', type: 'pushbutton', x: 0, y: -20, rot: 0 },
  { id: 'pot1', type: 'potentiometer', x: 20, y: -20, rot: 0, props: { value: 0.5 } },
  { id: 'led1', type: 'led', x: 40, y: -20, rot: 0, props: { color: 'red' } },
  { id: 'r1', type: 'resistor', x: 40, y: -10, rot: 0, props: { ohms: 220 } },
] as never, [['uno1:2', 'btn1:1.l'], ['btn1:2.l', 'uno1:GND.1'], ['uno1:5V', 'pot1:VCC'], ['pot1:SIG', 'uno1:A0'], ['pot1:GND', 'uno1:GND.2'], ['uno1:9', 'r1:1'], ['r1:2', 'led1:A'], ['led1:C', 'uno1:GND.3']]);

const SKETCH = `int tours = 0;
int appui = 0;
int pot = 0;
int recu = -1;
int demi(int n) {
  int moitie = n / 2;
  return moitie;
}
void setup() {
  Serial.begin(115200);
  pinMode(2, INPUT_PULLUP);
  pinMode(9, OUTPUT);
}
void loop() {
  tours++;
  appui = digitalRead(2) == LOW;
  pot = demi(analogRead(A0));
  if (Serial.available()) {
    recu = Serial.read();
  }
  digitalWrite(9, tours % 2);
  Serial.println(tours);
  delay(20);
}
`;
const LOOP = lineOf(SKETCH, 'tours++');

async function started(code = SKETCH, board = montage()) {
  const session = open();
  session.runner.start({ montage: board, locale: 'fr', ...await compileSteps(code) });
  await session.until(shot => shot.trace?.held === true);
  return session;
}

describe('the commands', () => {
  it('85. moves one line for one press, however fast they come', async () => {
    const at = await started();
    for (let i = 0; i < 6; i++) at.runner.step('next');
    await sleep(120);
    expect(at.last.trace).toMatchObject({ held: true, mode: 'step', line: 11 });
  });
  it('86. does not keep the presses made during a delay for later', async () => {
    const at = await started('int n = 0;\nvoid setup() {\n  delay(150);\n  n = 1;\n  n = 2;\n}\nvoid loop() {}\n');
    const start = performance.now();
    for (let i = 0; i < 5; i++) {
      at.runner.step('next');
      await sleep(15);
    }
    await at.until(shot => shot.trace!.held && shot.trace!.line === 4);
    expect(performance.now() - start).toBeGreaterThan(130);
    await sleep(60);
    expect(at.last.trace!.line).toBe(4);
  });
  it('87. does nothing when asked to stop where it is stopped', async () => {
    const at = await started();
    const before = at.last;
    at.runner.step('hold');
    await sleep(40);
    expect(at.last.cycles).toBe(before.cycles);
    expect(at.last.trace).toEqual(before.trace);
  });
  it('88. leaves a slow reading for the next line, and stays there', async () => {
    const at = await started();
    at.runner.step('slow');
    await at.until(shot => shot.trace!.held && shot.trace!.line === 11);
    at.runner.step('next');
    await at.until(shot => shot.trace!.held && shot.trace!.line === 12);
    await sleep(1150);
    expect(at.last.trace).toMatchObject({ line: 12, mode: 'step' });
  });
  it('89. stays at its line when a slow reading is stopped', async () => {
    const at = await started();
    at.runner.step('slow');
    await at.until(shot => shot.trace!.held && shot.trace!.line === 11);
    at.runner.step('hold');
    const { cycles } = at.last;
    await sleep(1150);
    expect(at.last).toMatchObject({ cycles, trace: { line: 11, held: true, mode: 'step' } });
  });
  it('90. goes from full speed to a slow reading and back', async () => {
    const at = await started();
    at.runner.step('free');
    await sleep(80);
    at.runner.step('slow');
    await at.until(shot => shot.trace!.held);
    expect(at.last.trace!.mode).toBe('slow');
    at.runner.step('free');
    const { cycles } = at.last;
    await sleep(80);
    expect(at.last.trace!.mode).toBe('free');
    expect(at.last.cycles).toBeGreaterThan(cycles + 40 * CYCLES_PER_MILLI);
  });
  it('91. forgets everything when it is stopped, and starts again', async () => {
    const at = await started();
    at.runner.stop();
    expect(at.last).toMatchObject({ running: false });
    expect(at.last.trace).toBeUndefined();
    expect(at.last.vars).toBeUndefined();
    const count = at.shots.length;
    for (const command of ['next', 'slow', 'free', 'hold'] as const) at.runner.step(command);
    await sleep(40);
    expect(at.shots.length).toBe(count);
    at.runner.start({ montage: montage(), locale: 'fr', hex: await compileHex(SKETCH) });
    await sleep(80);
    expect(at.last.trace).toBeUndefined();
    expect(at.last.cycles).toBeGreaterThan(20 * CYCLES_PER_MILLI);
    at.runner.step('next');
    expect(at.last.trace).toBeUndefined();
  });
  it('92. starts over at the first line after a reset, from any speed', async () => {
    const at = await started();
    for (const [index, command] of (['free', 'slow', 'next'] as const).entries()) {
      at.runner.step(command);
      await sleep(50);
      at.runner.reset();
      const again = await at.until(shot => shot.epoch === index + 1 && shot.trace?.held === true);
      expect(again.trace).toEqual({ mode: 'step', held: true, line: 10, fn: 'setup' });
      expect(at.value('tours')!.v).toBe('0');
    }
  });
  it('93. can be suspended between two lines and in the middle of a delay', async () => {
    const at = await started('int n = 0;\nvoid setup() {\n  delay(120);\n  n = 1;\n}\nvoid loop() {}\n');
    at.runner.pause('hidden');
    at.runner.step('next');
    await sleep(40);
    expect(at.last).toMatchObject({ paused: true, trace: { line: 3, held: true } });
    at.runner.resume();
    at.runner.step('next');
    await sleep(40);
    at.runner.pause();
    const { cycles } = at.last;
    await sleep(60);
    expect(at.last.cycles).toBe(cycles);
    at.runner.resume();
    const shot = await at.until(one => one.trace!.held && one.trace!.line === 4);
    expect(shot.simTimeMs).toBeGreaterThan(119);
    expect(shot.simTimeMs).toBeLessThan(124);
  });
  it('94. gives the program what was typed and turned while it was stopped', async () => {
    const at = await started();
    await at.to(LOOP);
    at.runner.serialWrite(new TextEncoder().encode('A'));
    at.runner.updateSensor('pot1', { value: 1 });
    at.runner.setButtonPressed('btn1', true);
    await at.to(lineOf(SKETCH, 'Serial.println'));
    expect([at.value('recu')!.v, at.value('pot')!.v, at.value('appui')!.v]).toEqual(['65', '511', '1']);
  });
  it('95. marks only what has changed: not the variables of a function one comes back to', async () => {
    const code = 'int r = 0;\nint fact(int n) {\n  if (n <= 1) {\n    return 1;\n  }\n  int avant = fact(n - 1);\n  return n * avant;\n}\nvoid setup() {\n  r = fact(3);\n}\nvoid loop() {}\n';
    const at = await started(code);
    const changed = () => Object.values(at.last.vars!).filter(one => one.c).map(one => `${one.n}=${one.v}`);
    await at.to(3);
    expect(changed()).toEqual(['n=3']);
    await at.to(3 + 1);
    await at.to(7);
    expect(changed()).toEqual(['avant=1']);
    await at.next();
    await at.next();
    expect(at.last.trace!.line).toBe(7);
    expect(changed()).toEqual(['avant=2']);
  });
  it('96. marks the parameters of a new call, even with the same values', async () => {
    const at = await started('int r = 0;\nint plus(int n) {\n  return n + 1;\n}\nvoid setup() {\n  r = plus(5);\n  r = plus(5);\n}\nvoid loop() {}\n');
    await at.to(3);
    expect(at.value('n')!.c).toEqual([0]);
    await at.to(7);
    await at.to(3);
    expect(at.value('n')!.c).toEqual([0]);
  });
  it('97. does not flood the page with values at full speed, and has the last ones when it stops', async () => {
    const at = await started('int t[100];\nlong n = 0;\nvoid setup() {}\nvoid loop() {\n  n++;\n  t[n % 100] = n;\n  delayMicroseconds(50);\n}\n');
    at.runner.step('free');
    await sleep(600);
    const values = new Set(at.shots.filter(shot => shot.trace?.mode === 'free').map(shot => JSON.stringify(shot.vars)));
    expect(values.size).toBeGreaterThan(2);
    expect(values.size).toBeLessThanOrEqual(8);
    at.runner.step('hold');
    await at.until(shot => shot.trace!.held);
    const n = Number(at.value('n')!.v);
    expect((at.value('t')!.v as string[]).map(Number).some(value => Math.abs(value - n) <= 1)).toBe(true);
  });
});

// ------------------------------------------------------------------ Courses

/** A teacher whose session is recorded the way the page does it. */
async function studio(code = SKETCH, board = montage()) {
  const program = await compileSteps(code);
  const recorder = new CourseRecorder({ montage: board, locale: 'fr', now: () => performance.now() });
  const began = performance.now();
  const teacher = open();
  /** What was on the teacher's screen, and when. */
  const truth: { t: number; shot: SimulationSnapshot }[] = [];
  teacher.hears = {
    action: entry => recorder.simAction(entry),
    text: text => recorder.simOutput(text),
    shot: (shot) => {
      if (shot.running && !shot.paused) recorder.simClock(shot.epoch, shot.cycles, shot.trace?.held);
      recorder.simView(shot);
      truth.push({ t: performance.now() - began, shot });
    },
  };
  recorder.start();
  recorder.simStarted({ ...program, flash: { used: 1, max: 32256 }, ram: { used: 1, max: 2048 } }, []);
  teacher.runner.start({ montage: board, locale: 'fr', ...program });
  await teacher.until(shot => shot.trace?.held === true);
  return {
    teacher, truth, program, recorder,
    now: () => performance.now() - began,
    finish: () => JSON.parse(JSON.stringify(recorder.finish())) as CourseRecording,
  };
}

/** What the page does when a learner takes control at this time. */
async function takeOver(recording: CourseRecording, t: number) {
  const run = runAt(indexSimRuns(recording), t)!;
  const learner = open();
  const { hex, debug } = recording.programs[run.program]!;
  learner.runner.start({ montage: run.montage, locale: 'fr', hex, debug, script: { items: run.items, eeprom: null } });
  const target = simTargetAt(run, t);
  learner.runner.setTarget(target.epoch, target.cycles, target.gestures);
  await learner.until(shot => shot.epoch === target.epoch && shot.cycles === target.cycles && (target.gestures === undefined || shot.gestures === target.gestures), 8000);
  learner.runner.goLive(stateAt(recording, t).state.sim!.view!.trace);
  return learner;
}
const plain = (vars: SimulationSnapshot['vars']) => Object.fromEntries(Object.entries(vars ?? {}).map(([id, one]) => [id, one.v]));

/** Always the same numbers for the same seed. */
const random = (seed: number) => () => {
  seed = Math.imul(seed ^ seed >>> 15, 1 | seed) + 0x6D2B79F5 | 0;
  return ((seed ^ seed >>> 14) >>> 0) / 4294967296;
};

/** A teacher who does everything, in any order. */
async function busySession(seed: number, count = 40) {
  const s = await studio();
  const dice = random(seed);
  let pressed = false;
  for (let i = 0; i < count; i++) {
    const which = dice();
    if (which < 0.55) await s.teacher.next();
    else if (which < 0.65) s.teacher.runner.setButtonPressed('btn1', pressed = !pressed);
    else if (which < 0.75) s.teacher.runner.updateSensor('pot1', { value: Math.round(dice() * 100) / 100 });
    else if (which < 0.82) s.teacher.runner.serialWrite(Uint8Array.of(65 + i));
    else if (which < 0.86) {
      s.teacher.runner.reset();
      const epoch = s.teacher.gestures.filter(one => one.act === 'sim:reset').length;
      await s.teacher.until(shot => shot.epoch === epoch && shot.trace?.held === true);
    } else {
      s.teacher.runner.step('free');
      await sleep(20 + dice() * 60);
      s.teacher.runner.step('hold');
      await s.teacher.until(shot => shot.trace!.held);
    }
    await sleep(dice() * 12);
  }
  const recording = s.finish();
  return { ...s, recording };
}

describe('a recorded session', () => {
  it.each([[98, 1], [99, 7], [100, 42]])('%i. shows at any instant what the teacher saw (session %i)', async (_, seed) => {
    const { recording, truth } = await busySession(seed);
    expect(recordingProblem(recording)).toBeNull();
    let compared = 0;
    for (const [index, { t, shot }] of truth.entries()) {
      const next = truth[index + 1];
      // Instants where the screen did not change just before nor just after.
      if (!shot.trace?.held || !next || next.t - t < 4) continue;
      const view = stateAt(recording, (t + next.t) / 2).state.sim!.view!;
      expect(view.trace).toEqual(shot.trace);
      expect(view.vars).toEqual(shot.vars);
      compared++;
    }
    expect(compared).toBeGreaterThan(20);
  });

  it.each([[101, 3], [102, 11]])('%i. hands over the very same simulation at any line (session %i)', async (_, seed) => {
    const { recording, truth } = await busySession(seed, 30);
    const quiet = truth.filter(({ t, shot }, index) => shot.trace?.held && truth[index + 1] && truth[index + 1]!.t - t > 4);
    for (const { t, shot } of quiet.filter((_, index) => index % 4 === 0)) {
      const learner = await takeOver(recording, t + 2);
      expect(learner.last).toMatchObject({ epoch: shot.epoch, cycles: shot.cycles });
      expect(learner.last.trace).toEqual({ ...shot.trace, mode: 'step' });
      expect(plain(learner.last.vars)).toEqual(plain(shot.vars));
      await learner.next();
      expect(learner.last.cycles).toBeGreaterThan(shot.cycles);
      learner.runner.stop();
    }
  });

  it('103. does not press a button before the teacher does, while the program is stopped', async () => {
    const s = await studio();
    await s.teacher.to(lineOf(SKETCH, 'digitalRead(2)'));
    await sleep(30);
    const before = s.now();
    await sleep(30);
    s.teacher.runner.setButtonPressed('btn1', true);
    await sleep(30);
    const after = s.now();
    await sleep(30);
    await s.teacher.next();
    const recording = s.finish();
    for (const [t, expected] of [[before, '0'], [after, '1']] as const) {
      const learner = await takeOver(recording, t);
      await learner.next();
      expect(learner.value('appui')!.v).toBe(expected);
    }
  });

  it('104. does not turn a potentiometer nor send a text too early either', async () => {
    const s = await studio();
    await s.teacher.to(LOOP);
    await sleep(30);
    const before = s.now();
    await sleep(30);
    s.teacher.runner.updateSensor('pot1', { value: 1 });
    s.teacher.runner.serialWrite(Uint8Array.of(66));
    await sleep(30);
    const after = s.now();
    await sleep(30);
    const recording = s.finish();
    for (const [t, pot, recu] of [[before, '256', '-1'], [after, '511', '66']] as const) {
      const learner = await takeOver(recording, t);
      await learner.to(lineOf(SKETCH, 'Serial.println'));
      expect([Number(learner.value('pot')!.v), learner.value('recu')!.v]).toEqual([expect.closeTo(Number(pot), -1), recu]);
    }
  });

  it('105. does not reset the board before the teacher does', async () => {
    const s = await studio();
    await s.teacher.to(lineOf(SKETCH, 'digitalRead(2)'));
    await sleep(30);
    const before = s.now();
    await sleep(30);
    s.teacher.runner.reset();
    await s.teacher.until(shot => shot.epoch === 1 && shot.trace?.held === true);
    await sleep(30);
    const after = s.now();
    await sleep(20);
    const recording = s.finish();
    const early = await takeOver(recording, before);
    expect(early.last).toMatchObject({ epoch: 0, trace: { line: lineOf(SKETCH, 'digitalRead(2)') } });
    const late = await takeOver(recording, after);
    expect(late.last).toMatchObject({ epoch: 1, trace: { line: 10 } });
    expect(late.value('tours')!.v).toBe('0');
  });

  it('106. prints the same text up to the line where it is taken over', async () => {
    const s = await studio();
    for (let turn = 0; turn < 3; turn++) {
      await s.teacher.next();
      await s.teacher.to(lineOf(SKETCH, 'delay(20)'));
    }
    await sleep(30);
    const t = s.now();
    await sleep(20);
    const recording = s.finish();
    const learner = await takeOver(recording, t);
    expect(learner.output).toBe(stateAt(recording, t).state.out);
    expect(learner.output).toMatch(/^1\r\n2/);
  });

  it('107. lets the learner go on at full speed from a run at full speed', async () => {
    const s = await studio();
    s.teacher.runner.step('free');
    await sleep(350);
    const t = s.now();
    await sleep(300);
    const recording = s.finish();
    const learner = await takeOver(recording, t);
    expect(learner.last.trace).toMatchObject({ mode: 'free', held: false });
    const { cycles } = learner.last;
    await sleep(80);
    expect(learner.last.cycles).toBeGreaterThan(cycles + 40 * CYCLES_PER_MILLI);
    learner.runner.step('hold');
    await learner.until(shot => shot.trace!.held);
  });

  it('108. stays light, even with large tables that change all the time', async () => {
    const s = await studio('int t[200];\nint n = 0;\nvoid setup() {}\nvoid loop() {\n  for (int i = 0; i < 200; i++) {\n    t[i] = n + i;\n  }\n  n++;\n  delay(5);\n}\n', bench());
    s.teacher.runner.step('free');
    await sleep(2000);
    const recording = s.finish();
    expect(recordingProblem(recording)).toBeNull();
    // Per second; the server takes 32 MB in all, and a course may last an hour.
    const size = recording.events.reduce((sum, event) => sum + JSON.stringify(event).length, 0) / 2;
    expect(size).toBeLessThan(8000);
  });

  it('109. is accepted by the server with every kind of variable', async () => {
    const s = await studio('struct Point { int x; char nom[5]; };\nenum Feu { ROUGE, VERT };\nbyte cube[2][16][32];\nfloat f = 1.0 / 3;\nString s = "\\u00e9\\n\\"";\nPoint points[3];\nFeu feu = VERT;\nint *p = 0;\nuint64_t grand = 1;\nstruct { bool a; } sans;\nvoid voir(int &r, const String &t, byte *b) {\n  Point q = points[2];\n  r++;\n  q.x = t.length() + b[0];\n}\nvoid setup() {\n  p = &points[1].x;\n  voir(points[0].x, s, cube[1][2]);\n  cube[1][15][31] = 255; f *= grand; feu = ROUGE; sans.a = !p;\n}\nvoid loop() {}\n', bench());
    for (let i = 0; i < 8; i++) await s.teacher.next();
    const recording = s.finish();
    expect(recordingProblem(recording)).toBeNull();
    const names = new Set(s.truth.flatMap(({ shot }) => Object.values(shot.vars ?? {}).map(one => one.n)));
    expect([...names].sort()).toEqual(['b', 'cube', 'f', 'feu', 'grand', 'p', 'points', 'q', 'r', 's', 'sans', 't']);
  });

  it('110. is accepted event by event by the room of a live', async () => {
    const { recording } = await busySession(5, 20);
    expect(checkEvents(recording.events)).toBe(true);
    // Those who follow have no lines: the program goes on for them without stopping.
    const run = indexSimRuns(recording)[0]!;
    const guest = open();
    guest.runner.start({ montage: run.montage, locale: 'fr', hex: recording.programs[run.program]!.hex, script: { items: run.items, eeprom: null } });
    guest.runner.setTarget(0, 1);
    await sleep(20);
    guest.runner.goLive({ mode: 'step', held: true, line: 11, fn: 'setup' });
    await sleep(60);
    expect(guest.last.trace).toBeUndefined();
    expect(guest.last.cycles).toBeGreaterThan(20 * CYCLES_PER_MILLI);
  });

  it('111. keeps a program stopped at its line when the chapter before is recorded again', async () => {
    const s = await studio();
    s.recorder.addChapter('Un');
    await s.teacher.to(LOOP);
    await sleep(40);
    s.recorder.addChapter('Deux');
    await sleep(60);
    await s.teacher.next();
    await sleep(40);
    const course = s.finish();
    let now = 0;
    const take = new CourseRecorder({ montage: clone(course.initial.montage), locale: 'fr', now: () => now });
    take.start();
    now = 500;
    const next = replaceChapter(course, 0, JSON.parse(JSON.stringify(take.finish())) as CourseRecording, { course: null, take: null }).recording;
    expect(recordingProblem(next)).toBeNull();
    const old = course.chapters.at(-1)!.t;
    const moved = next.chapters.at(-1)!.t;
    const [a, b] = [stateAt(course, old + 30).state.sim!, stateAt(next, moved + 30).state.sim!];
    expect(b.view!.trace).toEqual(a.view!.trace);
    expect(plain(b.view!.vars)).toEqual(plain(a.view!.vars));
    const target = (from: CourseRecording, t: number) => simTargetAt(runAt(indexSimRuns(from), t)!, t);
    expect(target(next, moved + 30)).toMatchObject({ cycles: target(course, old + 30).cycles, held: true });
    const learner = await takeOver(next, moved + 30);
    expect(learner.last.trace!.line).toBe(LOOP);
  });

  it('112. leaves the courses recorded before as they were', async () => {
    const recorder = new CourseRecorder({ montage: montage(), locale: 'fr', now: () => performance.now() });
    recorder.start();
    recorder.simStarted({ hex: await compileHex(SKETCH), flash: { used: 1, max: 2 }, ram: { used: 1, max: 2 } }, []);
    const teacher = open();
    teacher.hears = { shot: (shot) => {
      if (shot.running) recorder.simClock(shot.epoch, shot.cycles, shot.trace?.held);
      recorder.simView(shot);
    } };
    teacher.runner.start({ montage: montage(), locale: 'fr', hex: await compileHex(SKETCH) });
    await sleep(300);
    const recording = JSON.parse(JSON.stringify(recorder.finish())) as CourseRecording;
    expect(JSON.stringify(recording)).not.toMatch(/"(trace|vars|debug|h)":/);
    expect(simTargetAt(indexSimRuns(recording)[0]!, 150)).not.toHaveProperty('held');
  });
});

describe('what may come from elsewhere', () => {
  /** Changes one thing at random in a document. */
  function spoil(document: unknown, dice: () => number): unknown {
    const copy = clone(document);
    let at = copy as Record<string, unknown>;
    for (let depth = 0; depth < 12; depth++) {
      const keys = Object.keys(at);
      if (keys.length === 0) break;
      const key = keys[Math.floor(dice() * keys.length)]!;
      const inside = at[key];
      if (typeof inside === 'object' && inside !== null && dice() < 0.8) {
        at = inside as Record<string, unknown>;
        continue;
      }
      const poison = [null, -1, 1e12, 0.5, NaN, '', 'x'.repeat(5000), [], {}, true, '__proto__', { k: 'array', n: 'a', c: 256, of: null }, { k: 'ref', n: 'r', of: { k: 'int', n: 'int', s: 2 } }];
      if (dice() < 0.15) Reflect.deleteProperty(at, key);
      else at[key] = poison[Math.floor(dice() * poison.length)];
      break;
    }
    // As it comes: from a file or the network.
    return JSON.parse(JSON.stringify(copy));
  }

  it('113. never breaks on a damaged description of a program', async () => {
    const { hex, debug } = await compileSteps(SKETCH);
    const core = new ArduinoSimCore({ montage: montage(), hex, locale: 'fr' });
    core.runUntil(3 * CYCLES_PER_MILLI);
    const dice = random(2026);
    let refused = 0;
    for (let i = 0; i < 1500; i++) {
      const damaged = spoil(debug, dice);
      if (!debugOk(damaged)) {
        refused++;
        continue;
      }
      // What is accepted can be used, and gives something a recording accepts.
      expect(traceOk({ vars: new DebugMap(damaged).read(core.cpu) }, false)).toBe(true);
    }
    expect(refused).toBeGreaterThan(300);
  });
  it('114. never breaks on damaged values', async () => {
    const { recording } = await busySession(9, 12);
    const dice = random(77);
    for (let i = 0; i < 400; i++) {
      const events = spoil(recording.events, dice) as CourseEvent[];
      if (!Array.isArray(events) || !checkEvents(events)) continue;
      const damaged = { ...recording, events };
      if (recordingProblem(damaged) !== null) continue;
      for (const t of [0, recording.duration / 2, recording.duration]) expect(() => stateAt(damaged, t)).not.toThrow();
    }
  });
  it('115. does not take a program for a launch for one to be run line by line', () => {
    const normal = compileCacheKey('uno', 'tools@1', 'void loop() {}');
    expect(compileCacheKey('uno', 'tools@1', 'void loop() {}', false)).toBe(normal);
    expect(compileCacheKey('uno', 'tools@1', 'void loop() {}', true)).not.toBe(normal);
  });
});
