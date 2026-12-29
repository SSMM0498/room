import { expect } from 'vitest';
import type { ActionLogEntry, ArduinoMontage, SimulationSnapshot, TraceVar } from '~/types/arduino';
import type { ArduinoDebugInfo } from '~~/shared/utils/arduino';
import { ArduinoSimCore, CYCLES_PER_MILLI } from '~/lib/arduino/sim/core';
import { DebugMap } from '~/lib/arduino/sim/debug';
import { RealtimeRunner } from '~/lib/arduino/sim/runner';
import { compileSteps } from './helpers';

/** An Uno and what goes with it, without a wire unless they are given. */
export const bench = (parts: ArduinoMontage['parts'] = [], wires: [string, string][] = []): ArduinoMontage => ({
  format: 1,
  parts: [{ id: 'uno1', type: 'arduino-uno', x: 0, y: 0, rot: 0 }, ...parts],
  wires: wires.map(([from, to], index) => ({ id: `w${index}`, from, to, color: '#000', bends: [] })),
  code: { text: '' },
} as unknown as ArduinoMontage);

/** A program gone through line by line, as fast as the machine allows. */
export class Walk {
  line = 0;
  fn = '';
  vars: Record<string, TraceVar> = {};
  output = '';
  readonly map: DebugMap;

  constructor(readonly core: ArduinoSimCore, readonly debug: ArduinoDebugInfo) {
    this.map = new DebugMap(debug);
  }

  /** The next line; false when none came within `ms` of simulated time. */
  next(ms = 3000): boolean {
    const end = this.core.cycles + ms * CYCLES_PER_MILLI;
    const stopped = this.core.runUntil(end, this.map.stops);
    this.output += new TextDecoder('latin1').decode(this.core.takeSerialOutput());
    if (!stopped) return false;
    this.line = this.map.lineAt(this.core.cpu.pc);
    this.fn = this.map.functionAt(this.core.cpu.pc);
    this.vars = this.map.read(this.core.cpu);
    return true;
  }

  to(line: number, max = 400): this {
    do {
      if (max-- === 0 || !this.next()) throw new Error(`Line ${line} never came: at ${this.line}`);
    } while (this.line !== line);
    return this;
  }

  /** The lines of the next `count` stops. */
  lines(count: number): number[] {
    return Array.from({ length: count }, () => (this.next() ? this.line : 0));
  }

  /** The variable of this name: the one of the function in progress before the global one. */
  find(name: string): TraceVar | undefined {
    return Object.values(this.vars).sort((a, b) => a.o - b.o).find(one => one.n === name);
  }

  value(name: string) {
    return this.find(name)?.v;
  }

  get names(): string[] {
    return Object.values(this.vars).sort((a, b) => a.o - b.o).map(one => one.n);
  }
}

export async function walk(code: string, montage: ArduinoMontage = bench()): Promise<Walk> {
  const { hex, debug } = await compileSteps(code);
  return new Walk(new ArduinoSimCore({ montage, hex, locale: 'fr' }), debug);
}

/** The number of the line that holds this text. */
export const lineOf = (code: string, text: string) => {
  const index = code.split('\n').findIndex(line => line.includes(text));
  if (index < 0) throw new Error(`Not in the sketch: ${text}`);
  return index + 1;
};

/** The runner as the worker uses it, in real time. */
export class Session {
  shots: SimulationSnapshot[] = [];
  gestures: { act: string; c: number; p: Record<string, unknown> }[] = [];
  output = '';
  /** Called with everything the page would receive, in the same order. */
  hears: { shot?: (shot: SimulationSnapshot) => void; action?: (entry: ActionLogEntry) => void; text?: (text: string) => void } = {};
  readonly runner: RealtimeRunner;
  private readonly waiting = new Set<() => void>();

  constructor() {
    this.runner = new RealtimeRunner({
      onSnapshot: (shot) => {
        this.shots.push(shot);
        this.hears.shot?.(shot);
        for (const check of this.waiting) check();
      },
      onSerial: (bytes) => {
        const text = new TextDecoder('latin1').decode(bytes);
        this.output += text;
        this.hears.text?.(text);
      },
      onAction: (entry) => {
        this.gestures.push({ act: entry.act, c: entry.c!, p: entry.p });
        this.hears.action?.(entry);
      },
      onError: (message) => { throw new Error(message); },
    });
  }

  get last() {
    return this.shots.at(-1)!;
  }

  value(name: string) {
    return Object.values(this.last.vars ?? {}).find(one => one.n === name);
  }

  async until(ok: (shot: SimulationSnapshot) => boolean, ms = 3000): Promise<SimulationSnapshot> {
    if (this.shots.length > 0 && ok(this.last)) return this.last;
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiting.delete(check);
        reject(new Error(`Nothing came. Last: ${JSON.stringify(this.last.trace)}`));
      }, ms);
      const check = () => {
        if (!ok(this.last)) return;
        clearTimeout(timer);
        this.waiting.delete(check);
        resolve(this.last);
      };
      this.waiting.add(check);
    });
  }

  async to(line: number): Promise<void> {
    for (let i = 0; i < 30 && this.last.trace!.line !== line; i++) await this.next();
    expect(this.last.trace!.line).toBe(line);
  }

  /** One line further. */
  async next(): Promise<SimulationSnapshot> {
    this.runner.step('next');
    return await this.until(shot => shot.trace?.held === true);
  }
}
