import type { ArduinoDebugInfo } from '~~/shared/utils/arduino';
import type { ActionLogEntry, ArduinoMontage, SimTrace, SimulationSnapshot, TraceVar } from '~/types/arduino';
import type { ScriptItem } from '../course/types';
import { ArduinoSimCore, CYCLES_PER_MILLI } from './core';
import { DebugMap, SeenVars } from './debug';

/**
 * Drives a simulation core at the pace of real time.
 *
 * The core itself is timeless (see core.ts). The runner decides, every few
 * milliseconds, how many cycles bring the simulation back to real time, and
 * publishes what the page shows: snapshots (60 per second at most) and serial
 * output (30 per second at most). It normally lives in a Web Worker, so that the
 * processor never competes with the display for the main thread.
 *
 * A course is replayed in a second mode, "scripted": the runner then follows
 * the cycle the player asks for instead of real time, and applies the recorded
 * gestures at the exact cycles they were made at. Same program, same montage,
 * same gestures at the same cycles: the simulation is the one that was recorded.
 *
 * A program compiled for it (`debug`) can also be run line by line: the
 * processor then stops before each line of the sketch, and time with it. What
 * a line calls (`delay`, a library) runs at once, at the pace of real time.
 */

/** The simulation never runs more than this much simulated time in one go. */
const MAX_CATCH_UP_MS = 50;
/** Wall-clock time one tick may spend computing before yielding to messages. */
const TICK_BUDGET_MS = 20;
const SNAPSHOT_INTERVAL_MS = 1000 / 60;
const SERIAL_INTERVAL_MS = 1000 / 30;
/** At full speed the variables are read this often: more could not be followed, and would fill the recordings. */
const VARS_INTERVAL_MS = 250;
const SPEED_SAMPLE_MS = 500;
const SLOW_SPEED_PERCENT = 95;
const SLOW_SPEED_AFTER_MS = 2000;
const IDLE_PAUSE_MS = 10 * 60 * 1000;
const EEPROM_BYTES = 1024;
/** A slow reading stays this long on each line. */
const SLOW_LINE_MS = 1000;

/** `next`: one line. `slow`: one line a second. `free`: without stopping. `hold`: stop at the next line. */
export type StepCommand = 'next' | 'slow' | 'free' | 'hold';

export interface RunnerEvents {
  onSnapshot: (snapshot: SimulationSnapshot) => void;
  onSerial: (bytes: Uint8Array) => void;
  onAction: (entry: ActionLogEntry) => void;
  onError: (message: string) => void;
  /** A launch (not a reset) has begun, with this EEPROM content; null when it is blank. */
  onStarted?: (eeprom: Uint8Array | null) => void;
  /** The board was reset: the program starts over, and so does what it prints. */
  onReset?: () => void;
}

/** The gestures of a recorded run, and the EEPROM it started with (null: blank). */
export interface RunnerScript {
  items: ScriptItem[];
  eeprom: Uint8Array | null;
}

export interface RunnerProgram {
  montage: ArduinoMontage;
  hex: string;
  locale: 'fr' | 'en';
  /** Given to replay a recorded run instead of following real time. */
  script?: RunnerScript;
  /** Given to run the program line by line. */
  debug?: ArduinoDebugInfo;
}

export class RealtimeRunner {
  private core: ArduinoSimCore | null = null;
  private program: RunnerProgram | null = null;
  /** Kept from one launch to the next, for as long as the montage stays open. */
  private eeprom = new Uint8Array(EEPROM_BYTES).fill(0xff);

  /** Resets of the board since the launch. */
  private epoch = 0;
  /** Scripted mode: the next gesture to apply, and where the player wants the simulation. */
  private scriptNext = 0;
  private target: { epoch: number; cycles: number; gestures?: number } = { epoch: 0, cycles: 0 };

  /** Line by line: the lines and variables of the program, where it is, and what the variables held there. */
  private map: DebugMap | null = null;
  private trace: SimTrace | null = null;
  private vars: Record<string, TraceVar> = {};
  private seen = new SeenVars();
  private lastVarsMs = 0;
  /** A slow reading goes to the next line at this time. */
  private nextLineMs = 0;

  private paused = false;
  private autoPauseReason: 'hidden' | 'idle' | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  private lastTickMs = 0;
  /** Simulated time the simulation still owes to real time, in milliseconds. */
  private owedMs = 0;
  private lastSnapshotMs = 0;
  private lastSerialMs = 0;
  private lastInteractionMs = 0;

  private speedSampleMs = 0;
  private speedSampleCycles = 0;
  private speedPercent = 100;
  private slowSinceMs: number | null = null;
  private slowSpeedWarning = false;

  constructor(
    private readonly events: RunnerEvents,
    /** Lower on the main thread, where a long tick freezes the page. */
    private readonly tickBudgetMs = TICK_BUDGET_MS,
  ) {}

  start(program: RunnerProgram): void {
    this.halt();
    this.program = program;
    this.epoch = 0;
    this.scriptNext = 0;
    this.target = { epoch: 0, cycles: 0 };
    this.map = program.debug ? new DebugMap(program.debug) : null;
    if (program.script) {
      // A recorded run starts from the EEPROM it had, not from the visitor's.
      if (program.script.eeprom) this.eeprom.set(program.script.eeprom.subarray(0, EEPROM_BYTES));
      else this.eeprom.fill(0xff);
    }
    this.events.onStarted?.(this.eeprom.every(byte => byte === 0xff) ? null : this.eeprom.slice());
    this.boot();
  }

  /** Builds a fresh board on the current program: used by a launch and by a reset. */
  private boot(): void {
    const program = this.program;
    if (!program) return;
    this.cancelTimer();
    try {
      this.core = new ArduinoSimCore({
        montage: program.montage,
        hex: program.hex,
        eeprom: this.eeprom,
        locale: program.locale,
        onAction: entry => this.events.onAction(entry),
      });
    } catch (error) {
      this.core = null;
      this.events.onError(error instanceof Error ? error.message : String(error));
      this.publishSnapshot();
      return;
    }

    const now = performance.now();
    this.trace = this.map && !program.script ? { mode: 'step', held: false, line: 0, fn: '' } : null;
    this.vars = {};
    this.seen = new SeenVars();
    this.lastVarsMs = 0;
    this.paused = false;
    this.autoPauseReason = null;
    this.lastTickMs = now;
    this.owedMs = 0;
    this.lastSerialMs = now;
    this.lastInteractionMs = now;
    this.speedSampleMs = now;
    this.speedSampleCycles = 0;
    this.speedPercent = 100;
    this.slowSinceMs = null;
    this.slowSpeedWarning = false;
    this.publishSnapshot();
    this.schedule();
  }

  /** The board's reset button: the program starts over, the EEPROM is kept. */
  reset(): void {
    if (!this.core || !this.program) return;
    this.flushSerial();
    this.events.onAction({ t: Math.round(this.core.simTimeMs), c: this.core.cycles, act: 'sim:reset', p: {} });
    this.events.onReset?.();
    this.epoch++;
    this.boot();
  }

  /**
   * Scripted mode: the simulation runs up to this point (number of resets, then
   * cycle) as fast as the machine allows, and waits there. A program stopped at a
   * line stays at the same cycle whatever is done meanwhile: `gestures` then says
   * how many of the script have been made.
   */
  setTarget(epoch: number, cycles: number, gestures?: number): void {
    if (!this.program?.script) return;
    this.target = { epoch, cycles, gestures };
    if (this.core && this.timer === null) this.schedule();
  }

  /**
   * Scripted mode: leaves the script where the simulation is and goes on at the
   * pace of real time. The gestures not yet replayed are dropped: from here on
   * the simulation takes the visitor's. The processor, the memory and the
   * components stay exactly as the replay left them. `trace` says how a program
   * run line by line was shown: stopped at a line, it stays there; a slow
   * reading stops at the next one, for the visitor to go on at their own pace.
   */
  goLive(trace?: SimTrace): void {
    const program = this.program;
    const core = this.core;
    if (!core || !program?.script) return;
    this.program = { montage: program.montage, hex: program.hex, locale: program.locale, debug: program.debug };
    this.trace = trace && this.map ? { ...trace, mode: trace.mode === 'free' ? 'free' : 'step' } : null;
    if (this.trace?.held) {
      this.vars = this.map!.read(core.cpu);
      this.seen = new SeenVars();
      this.seen.keep(this.vars, this.map!.frameOf(core.cpu));
    }
    this.cancelTimer();
    const now = performance.now();
    this.paused = false;
    this.autoPauseReason = null;
    this.lastTickMs = now;
    this.owedMs = 0;
    this.lastInteractionMs = now;
    this.speedSampleMs = now;
    this.speedSampleCycles = core.cycles;
    this.speedPercent = 100;
    this.slowSinceMs = null;
    this.slowSpeedWarning = false;
    this.flushSerial();
    this.publishSnapshot();
    this.schedule();
  }

  /** Line by line: what to do next. */
  step(command: StepCommand): void {
    const { core, trace } = this;
    if (!core || !trace || this.program?.script || this.paused) return;
    this.markInteraction();
    if (command === 'hold') {
      if (trace.mode === 'step') return;
      this.trace = { ...trace, mode: 'step' };
    } else {
      this.trace = command === 'free'
        ? { mode: 'free', held: false, line: 0, fn: '' }
        : { ...trace, mode: command === 'slow' ? 'slow' : 'step', held: false };
    }
    if (trace.held && !this.trace.held) {
      // Time stood still at the line: it starts again from now.
      const now = performance.now();
      this.lastTickMs = now;
      this.owedMs = 1;
      this.speedSampleMs = now;
      this.speedSampleCycles = core.cycles;
      this.slowSinceMs = null;
    }
    this.publishSnapshot();
    if (!this.trace.held) this.schedule();
  }

  /** The program has just come to a line of the sketch. */
  private holdAtLine(): void {
    const { core, map, trace } = this;
    if (!core || !map || !trace) return;
    const vars = map.read(core.cpu);
    this.seen.mark(vars, map.frameOf(core.cpu));
    this.vars = vars;
    this.trace = { ...trace, held: true, line: map.lineAt(core.cpu.pc), fn: map.functionAt(core.cpu.pc) };
    this.nextLineMs = performance.now() + SLOW_LINE_MS;
    this.owedMs = 0;
  }

  stop(): void {
    this.flushSerial();
    this.halt();
    this.publishSnapshot();
  }

  pause(reason: 'hidden' | 'idle' | null = null): void {
    // A replayed run has no pace of its own to suspend: it waits at its target.
    if (!this.core || this.paused || this.program?.script) return;
    this.paused = true;
    this.autoPauseReason = reason;
    this.cancelTimer();
    this.flushSerial();
    this.publishSnapshot();
  }

  resume(): void {
    if (!this.core || !this.paused) return;
    const now = performance.now();
    this.paused = false;
    this.autoPauseReason = null;
    this.lastTickMs = now;
    this.owedMs = 0;
    this.lastInteractionMs = now;
    this.speedSampleMs = now;
    this.speedSampleCycles = this.core.cycles;
    this.publishSnapshot();
    this.schedule();
  }

  /** Forgets the EEPROM content: called when another montage is opened. */
  clearEeprom(): void {
    this.eeprom.fill(0xff);
  }

  markInteraction(): void {
    this.lastInteractionMs = performance.now();
  }

  // A replayed run takes its gestures from the recording only.

  setButtonPressed(partId: string, pressed: boolean): void {
    if (!this.core || this.paused || this.program?.script) return;
    this.markInteraction();
    this.core.setButtonPressed(partId, pressed);
    if (this.trace?.held) this.publishSnapshot();
  }

  updateSensor(partId: string, patch: Record<string, number>): void {
    if (!this.core || this.paused || this.program?.script) return;
    this.markInteraction();
    this.core.updateSensor(partId, patch);
    if (this.trace?.held) this.publishSnapshot();
  }

  serialWrite(bytes: Uint8Array): void {
    if (!this.core || this.program?.script) return;
    this.markInteraction();
    this.core.serialWrite(bytes);
  }

  private halt(): void {
    this.cancelTimer();
    this.core = null;
    this.trace = null;
    this.vars = {};
    this.seen = new SeenVars();
    this.lastVarsMs = 0;
    this.paused = false;
    this.autoPauseReason = null;
  }

  private cancelTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private schedule(): void {
    this.cancelTimer();
    this.timer = setTimeout(() => this.tick(), 0);
  }

  private tick(): void {
    this.timer = null;
    if (this.program?.script) {
      this.tickScripted(this.program.script);
      return;
    }
    const core = this.core;
    if (!core || this.paused) return;

    const now = performance.now();
    if (this.trace?.held) {
      // Stopped at a line, until a command or, in a slow reading, for a second.
      if (this.trace.mode !== 'slow') return;
      if (now < this.nextLineMs) {
        this.timer = setTimeout(() => this.tick(), Math.min(100, this.nextLineMs - now));
        return;
      }
      this.trace = { ...this.trace, held: false };
      this.lastTickMs = now;
      this.owedMs = 1;
      this.speedSampleMs = now;
      this.speedSampleCycles = core.cycles;
      this.publishSnapshot();
    }
    if (now - this.lastInteractionMs > IDLE_PAUSE_MS) {
      this.pause('idle');
      return;
    }

    // What real time asks for, never more than 50 ms at once: on a machine that
    // is too slow the simulation falls behind instead of freezing or skipping.
    this.owedMs = Math.min(MAX_CATCH_UP_MS, this.owedMs + (now - this.lastTickMs));
    this.lastTickMs = now;

    try {
      const deadline = now + this.tickBudgetMs;
      const stops = this.map && this.trace && this.trace.mode !== 'free' ? this.map.stops : undefined;
      while (this.owedMs >= 1) {
        if (core.runUntil(core.cycles + CYCLES_PER_MILLI, stops)) {
          this.holdAtLine();
          break;
        }
        this.owedMs -= 1;
        if (performance.now() >= deadline) break;
      }
    } catch (error) {
      this.events.onError(error instanceof Error ? error.message : String(error));
      this.stop();
      return;
    }

    const after = performance.now();
    if (after - this.speedSampleMs >= SPEED_SAMPLE_MS) {
      const simulatedMs = (core.cycles - this.speedSampleCycles) / CYCLES_PER_MILLI;
      this.speedPercent = Math.min(100, Math.round((simulatedMs / (after - this.speedSampleMs)) * 100));
      this.speedSampleMs = after;
      this.speedSampleCycles = core.cycles;
      if (this.speedPercent < SLOW_SPEED_PERCENT) {
        this.slowSinceMs ??= after;
        this.slowSpeedWarning = after - this.slowSinceMs >= SLOW_SPEED_AFTER_MS;
      } else {
        this.slowSinceMs = null;
        this.slowSpeedWarning = false;
      }
    }

    const held = this.trace?.held === true;
    if (held || after - this.lastSerialMs >= SERIAL_INTERVAL_MS) this.flushSerial();
    if (held || after - this.lastSnapshotMs >= SNAPSHOT_INTERVAL_MS) this.publishSnapshot();
    this.schedule();
  }

  /** One slice of a replayed run: towards the target, applying each gesture at its cycle. */
  private tickScripted(script: RunnerScript): void {
    if (!this.core) return;
    const deadline = performance.now() + this.tickBudgetMs;
    let reached = false;
    try {
      for (;;) {
        const core = this.core;
        if (!core || this.epoch > this.target.epoch) {
          reached = true;
          break;
        }
        const inEpoch = this.epoch === this.target.epoch;
        const item = script.items[this.scriptNext];
        const due = !item || !inEpoch || item.c < this.target.cycles
          || (item.c === this.target.cycles && (this.target.gestures === undefined || this.scriptNext < this.target.gestures));
        if (item && core.cycles >= item.c && due) {
          this.scriptNext++;
          this.applyScriptItem(item);
          continue;
        }
        // Next stop: the next gesture or the target, whichever comes first. A
        // target in a later epoch is reached through the reset that leads to it.
        let limit: number;
        if (inEpoch) limit = item ? Math.min(item.c, this.target.cycles) : this.target.cycles;
        else if (item) limit = item.c;
        else limit = core.cycles;
        if (core.cycles >= limit) {
          reached = true;
          break;
        }
        core.runUntil(Math.min(limit, core.cycles + CYCLES_PER_MILLI));
        if (performance.now() >= deadline) break;
      }
    } catch (error) {
      this.events.onError(error instanceof Error ? error.message : String(error));
      this.stop();
      return;
    }

    const after = performance.now();
    if (reached || after - this.lastSerialMs >= SERIAL_INTERVAL_MS) this.flushSerial();
    if (reached || after - this.lastSnapshotMs >= SNAPSHOT_INTERVAL_MS) this.publishSnapshot();
    if (!reached) this.schedule();
  }

  private applyScriptItem(item: ScriptItem): void {
    const core = this.core;
    if (!core) return;
    switch (item.kind) {
      case 'press':
      case 'release':
        if (item.id) core.setButtonPressed(item.id, item.kind === 'press');
        break;
      case 'sensor':
        if (item.id && item.patch) core.updateSensor(item.id, item.patch);
        break;
      case 'serial':
        if (item.bytes) core.serialWrite(item.bytes);
        break;
      case 'reset':
        this.reset();
        break;
    }
  }

  private flushSerial(): void {
    this.lastSerialMs = performance.now();
    const bytes = this.core?.takeSerialOutput();
    if (bytes && bytes.length > 0) this.events.onSerial(bytes);
  }

  private publishSnapshot(): void {
    this.lastSnapshotMs = performance.now();
    const core = this.core;
    if (!core) {
      this.events.onSnapshot({
        running: false,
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
        serialBaud: 0,
        pinVoltages: {},
        pinOverload: {},
        componentVisuals: {},
        problems: [],
      });
      return;
    }
    const { map, trace } = this;
    // Running freely, the global variables are read as they go; between two lines, they are shown as they were.
    if (map && trace?.mode === 'free' && this.lastSnapshotMs - this.lastVarsMs >= VARS_INTERVAL_MS) {
      this.lastVarsMs = this.lastSnapshotMs;
      this.vars = map.read(core.cpu, false);
    }
    const snap = core.snapshot(trace?.held);
    this.events.onSnapshot({
      running: true,
      paused: this.paused,
      autoPauseReason: this.autoPauseReason,
      simTimeMs: snap.simTimeMs,
      cycles: core.cycles,
      epoch: this.epoch,
      speedPercent: this.speedPercent,
      slowSpeedWarning: this.slowSpeedWarning,
      ledL: snap.ledL,
      ledTX: snap.ledTX,
      ledRX: snap.ledRX,
      serialBaud: snap.serialBaud,
      pinVoltages: snap.pinVoltages,
      pinOverload: snap.pinOverload,
      componentVisuals: snap.componentVisuals,
      problems: snap.problems,
      ...(this.program?.script ? { gestures: this.scriptNext } : {}),
      ...(trace ? { trace: { ...trace }, vars: this.vars } : {}),
    });
  }
}
