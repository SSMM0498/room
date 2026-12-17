import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { ArduinoMontage, SimulationSnapshot } from '~/types/arduino';
import { CourseRecorder } from '~/lib/arduino/course/recorder';
import type { CourseRecording } from '~/lib/arduino/course/types';
import { ArduinoSimCore, CYCLES_PER_MILLI } from '~/lib/arduino/sim/core';
import { compileHex, exampleMontage } from './helpers';

/**
 * How much a course weighs once it holds what the simulation showed (format 2),
 * against the same course without it (format 1).
 *
 * Five scripted sessions are recorded with the real simulation core and the
 * real recorder, simulated time standing for recording time. It reports and
 * asserts nothing about the sizes. It takes several minutes: it runs only with
 * ARDUINO_SIZE_BENCH=1; ARDUINO_SIZE_MINUTES sets the length of each session (5).
 */

const MINUTES = Number(process.env.ARDUINO_SIZE_MINUTES ?? 5);
const SESSION_MS = MINUTES * 60_000;
/** The page receives this many snapshots per second from the simulation. */
const FRAME_MS = 1000 / 60;
/** Size of the voice measured in Chrome (webm/opus, 7.03 s → 105 663 bytes). */
const VOICE_BYTES_PER_MINUTE = Math.round(105_663 / 7.034 * 60);
/** The simulation runs about twice as fast as real time here: a session takes about half its length, or less. */
const SESSION_TIMEOUT_MS = SESSION_MS + 120_000;

/** One session being recorded: a montage, a clock, the instructor's pointer, and a simulation when it runs. */
class Session {
  readonly recorder: CourseRecorder;
  montage: ArduinoMontage;
  private now = 0;
  private core: ArduinoSimCore | null = null;
  private simMs = 0;
  private decoder = new TextDecoder();
  private pointer = { x: 0, y: -300 };
  private lastTick = 0;
  private lastPointer = 0;

  constructor(montage: ArduinoMontage) {
    this.montage = montage;
    this.recorder = new CourseRecorder({ montage, locale: 'fr', now: () => this.now });
    this.recorder.start();
  }

  get time(): number {
    return this.now;
  }

  /** Time passes: the pointer moves, the simulation (if any) runs, the page reports what it shows. */
  wait(ms: number, during?: (t: number) => void): void {
    const end = this.now + ms;
    while (this.now < end) {
      const step = Math.min(FRAME_MS, end - this.now);
      this.now += step;
      if (this.now - this.lastPointer >= 50) {
        this.lastPointer = this.now;
        this.pointer = {
          x: this.pointer.x + Math.round(Math.sin(this.now / 700) * 12),
          y: this.pointer.y + Math.round(Math.cos(this.now / 900) * 9),
        };
        this.recorder.setPointer(this.pointer);
      }
      during?.(this.now);
      if (this.core) this.frame(step);
      if (this.now - this.lastTick >= 1000) {
        this.lastTick = this.now;
        this.recorder.tick();
      }
    }
  }

  /** The instructor types `text` at the end of the program, eight characters a second. */
  type(text: string): void {
    for (const char of text) {
      this.montage.code.text += char;
      this.recorder.captureMontage(this.montage);
      this.wait(125);
    }
  }

  /** Opens another montage, as the examples menu does. */
  open(montage: ArduinoMontage): void {
    this.stop();
    this.montage = montage;
    this.recorder.captureMontage(montage);
    this.wait(1500);
  }

  start(hex: string): void {
    this.recorder.captureMontage(this.montage);
    this.core = new ArduinoSimCore({
      montage: this.montage,
      hex,
      locale: 'fr',
      onAction: entry => this.recorder.simAction(entry),
    });
    this.simMs = 0;
    this.decoder = new TextDecoder();
    this.recorder.simStarted({ hex, flash: { used: 0, max: 32256 }, ram: { used: 0, max: 2048 } });
  }

  stop(): void {
    if (!this.core) return;
    this.core = null;
    this.recorder.simStopped();
  }

  press(id: string, pressed: boolean): void {
    this.core?.setButtonPressed(id, pressed);
  }

  /** A dial or a sensor moved: the simulation and the montage both take the new value, as on the page. */
  sensor(id: string, patch: Record<string, number>): void {
    const part = this.montage.parts.find(candidate => candidate.id === id);
    if (part) part.props = { ...(part.props ?? {}), ...patch };
    this.recorder.captureMontage(this.montage);
    this.core?.updateSensor(id, patch);
  }

  finish(): CourseRecording {
    this.stop();
    return this.recorder.finish();
  }

  private frame(stepMs: number): void {
    const core = this.core!;
    this.simMs += stepMs;
    core.runUntil(Math.round(this.simMs * CYCLES_PER_MILLI));
    const text = this.decoder.decode(core.takeSerialOutput(), { stream: true });
    if (text) this.recorder.simOutput(text);
    const snap = core.snapshot();
    const snapshot: SimulationSnapshot = {
      running: true,
      paused: false,
      autoPauseReason: null,
      simTimeMs: snap.simTimeMs,
      cycles: core.cycles,
      epoch: 0,
      speedPercent: 100,
      slowSpeedWarning: false,
      ledL: snap.ledL,
      ledTX: snap.ledTX,
      ledRX: snap.ledRX,
      serialBaud: snap.serialBaud,
      pinVoltages: snap.pinVoltages,
      pinOverload: snap.pinOverload,
      componentVisuals: snap.componentVisuals,
      problems: snap.problems,
    };
    this.recorder.simClock(0, core.cycles);
    this.recorder.simView(snapshot);
  }
}

async function hexOf(id: string): Promise<string> {
  return compileHex(exampleMontage(id).code.text);
}

const COMMENT = '\n// Observez bien ce qui se passe quand on lance le programme.\n';

/** The five sessions. Each one fills `SESSION_MS`. */
const SESSIONS: Array<{ name: string; record: () => Promise<CourseRecording> }> = [
  {
    name: '1 · clignotement (ex-01)',
    async record() {
      const session = new Session(exampleMontage('ex-01-blink'));
      session.type(COMMENT);
      session.start(await hexOf('ex-01-blink'));
      session.wait(SESSION_MS - session.time);
      return session.finish();
    },
  },
  {
    name: '2 · fondu PWM puis servo (ex-02, ex-10)',
    async record() {
      const session = new Session(exampleMontage('ex-02-pwm-led'));
      session.start(await hexOf('ex-02-pwm-led'));
      session.wait(SESSION_MS / 2);
      session.open(exampleMontage('ex-10-servo'));
      session.start(await hexOf('ex-10-servo'));
      session.wait(SESSION_MS - session.time);
      return session.finish();
    },
  },
  {
    name: '3 · bouton et compteur série (ex-05)',
    async record() {
      const montage = exampleMontage('ex-05-interrupt-counter');
      montage.parts.find(part => part.id === 'btn1')!.props!.bounce = true;
      const session = new Session(montage);
      session.type(COMMENT);
      session.start(await hexOf('ex-05-interrupt-counter'));
      // A press every three seconds, held 200 ms.
      let next = session.time + 3000;
      let release = Infinity;
      session.wait(SESSION_MS - session.time, (t) => {
        if (t >= next) {
          session.press('btn1', true);
          release = t + 200;
          next = t + 3000;
        }
        if (t >= release) {
          session.press('btn1', false);
          release = Infinity;
        }
      });
      return session.finish();
    },
  },
  {
    name: '4 · potentiomètre lu 4×/s, moniteur bavard (ex-06)',
    async record() {
      const session = new Session(exampleMontage('ex-06-potentiometer'));
      session.start(await hexOf('ex-06-potentiometer'));
      // The dial is turned back and forth, twice a second.
      let next = session.time;
      session.wait(SESSION_MS - session.time, (t) => {
        if (t < next) return;
        next = t + 500;
        session.sensor('pot1', { value: Math.round((0.5 + 0.5 * Math.sin(t / 4000)) * 100) / 100 });
      });
      return session.finish();
    },
  },
  {
    name: '5 · écran I2C puis ultrasons (ex-12, ex-11)',
    async record() {
      const session = new Session(exampleMontage('ex-12-lcd-i2c'));
      session.start(await hexOf('ex-12-lcd-i2c'));
      session.wait(SESSION_MS / 2);
      session.open(exampleMontage('ex-11-hcsr04'));
      session.start(await hexOf('ex-11-hcsr04'));
      // An obstacle moves in front of the sensor every two seconds.
      let next = session.time;
      session.wait(SESSION_MS - session.time, (t) => {
        if (t < next) return;
        next = t + 2000;
        session.sensor('us1', { distanceCm: Math.round(60 + 50 * Math.sin(t / 7000)) });
      });
      return session.finish();
    },
  },
];

/** The same course without what the simulation showed: what format 1 would have stored. */
function withoutDisplay(recording: CourseRecording): CourseRecording {
  return {
    ...recording,
    format: 1,
    events: recording.events.filter(event => event.a !== 'sim:view' && event.a !== 'sim:out'),
    snapshots: recording.snapshots.map(({ t, i, state }) => ({
      t,
      i,
      state: { ...state, sim: state.sim && { program: state.sim.program, pressed: state.sim.pressed } },
    })),
  };
}

function sizes(recording: CourseRecording) {
  const json = JSON.stringify(recording);
  return { raw: Buffer.byteLength(json), gzip: gzipSync(json).length };
}

const kb = (bytes: number) => `${(bytes / 1024).toFixed(0)} Ko`;

describe.skipIf(process.env.ARDUINO_SIZE_BENCH !== '1')('size of a course', () => {
  const rows: string[] = [];

  it.each(SESSIONS.map(session => [session.name, session]))('%s', async (_name, session) => {
    const recording = JSON.parse(JSON.stringify(await session.record())) as CourseRecording;
    const minutes = recording.duration / 60_000;
    const before = sizes(withoutDisplay(recording));
    const after = sizes(recording);
    const views = recording.events.filter(event => event.a === 'sim:view').length;
    const outs = recording.events.filter(event => event.a === 'sim:out').length;
    const voice = VOICE_BYTES_PER_MINUTE * minutes;
    rows.push([
      session.name,
      `${minutes.toFixed(1)} min`,
      `sans piste ${kb(before.raw)} (gzip ${kb(before.gzip)})`,
      `avec piste ${kb(after.raw)} (gzip ${kb(after.gzip)})`,
      `×${(after.raw / before.raw).toFixed(1)} brut, ×${(after.gzip / before.gzip).toFixed(1)} gzip`,
      `${kb(after.gzip / minutes)}/min gzip`,
      `${views} vues, ${outs} sorties série`,
      `voix ${kb(voice)} → piste = ${Math.round(((after.gzip - before.gzip) / voice) * 100)} % de la voix (gzip)`,
    ].join(' | '));
    expect(recording.duration).toBeGreaterThan(SESSION_MS - 1000);
  }, SESSION_TIMEOUT_MS);

  it('reports', () => {
    process.stdout.write(`\n${rows.join('\n')}\n\n`);
  });
});
