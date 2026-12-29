import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { ArduinoMontage } from '~/types/arduino';
import type { ArduinoCompileResult, ArduinoDebugInfo } from '~~/shared/utils/arduino';
import { ARDUINO_EXAMPLES } from '~/lib/arduino/examples';
import { ArduinoSimCore, CYCLES_PER_MICRO, CYCLES_PER_MILLI, PinDrive, type CoreSnapshot } from '~/lib/arduino/sim/core';

export const COMPILER_URL = (process.env.ARDUINO_COMPILER_URL ?? 'http://127.0.0.1:8200').replace(/\/+$/, '');

/**
 * Compiled programs are kept per version of rOOm's patch of the Arduino core
 * (ROOM_CORE_PATCH in docker/arduino-compiler/Dockerfile): another patch gives
 * other binaries. Set ARDUINO_CORE_PATCH to read the programs of another one.
 */
export const CORE_PATCH = process.env.ARDUINO_CORE_PATCH ?? 'delay-sleep-1';
/** To raise when docker/arduino-compiler/debug.go gives something else for the same sketch. */
const DEBUG_FORMAT = 'debug-2';
const CACHE_DIR = fileURLToPath(new URL(`./.hex-cache/${CORE_PATCH}/`, import.meta.url));

/** Calls the compilation service directly (docker/arduino-compiler). */
export async function compileWithService(code: string, debug = false): Promise<ArduinoCompileResult> {
  let response: Response;
  try {
    response = await fetch(`${COMPILER_URL}/compile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ board: 'uno', code, ...(debug ? { debug } : {}) }),
    });
  } catch {
    throw new Error(`The compilation service does not answer on ${COMPILER_URL}. Start it with: make dev-compiler`);
  }
  return await response.json() as ArduinoCompileResult;
}

/**
 * Compiles a sketch to Intel HEX. Results are kept on disk, so that the
 * simulation tests need the compilation service only the first time they meet
 * a sketch.
 */
export async function compileHex(code: string): Promise<string> {
  const file = `${CACHE_DIR}${createHash('sha256').update(code).digest('hex')}.hex`;
  if (existsSync(file)) return readFileSync(file, 'utf8');
  const result = await compileWithService(code);
  if (!result.ok) {
    throw new Error(`The sketch does not compile: ${result.errors.map(e => `${e.line}: ${e.raw}`).join('; ')}`);
  }
  mkdirSync(CACHE_DIR, { recursive: true });
  writeFileSync(file, result.hex);
  return result.hex;
}

/** Compiles a sketch to be run line by line. Kept on disk too. */
export async function compileSteps(code: string): Promise<{ hex: string; debug: ArduinoDebugInfo }> {
  const file = `${CACHE_DIR}${createHash('sha256').update(code).digest('hex')}.${DEBUG_FORMAT}.json`;
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')) as { hex: string; debug: ArduinoDebugInfo };
  const result = await compileWithService(code, true);
  if (!result.ok) throw new Error(`The sketch does not compile: ${result.errors.map(e => `${e.line}: ${e.raw}`).join('; ')}`);
  if (!result.debug) throw new Error(`The compilation service on ${COMPILER_URL} is too old to run a program line by line. Rebuild it with: make build-compiler`);
  mkdirSync(CACHE_DIR, { recursive: true });
  writeFileSync(file, JSON.stringify({ hex: result.hex, debug: result.debug }));
  return { hex: result.hex, debug: result.debug };
}

export function exampleMontage(id: string): ArduinoMontage {
  const example = ARDUINO_EXAMPLES.find(e => e.id === id);
  if (!example) throw new Error(`Unknown example ${id}`);
  return JSON.parse(JSON.stringify(example.montage)) as ArduinoMontage;
}

export interface Edge {
  /** Processor cycle of the change. */
  cycles: number;
  /** True when the pin is driven high. */
  high: boolean;
}

/** A simulation under test, with what the tests measure: pin edges and serial output. */
export class Bench {
  readonly core: ArduinoSimCore;
  private readonly edges = new Map<string, Edge[]>();
  private readonly decoder = new TextDecoder();
  private text = '';
  readonly serialBytes: number[] = [];

  constructor(montage: ArduinoMontage, hex: string, eeprom?: Uint8Array) {
    this.core = new ArduinoSimCore({
      montage,
      hex,
      eeprom,
      locale: 'fr',
      onPinDrive: (pin, drive, cycles) => {
        const list = this.edges.get(pin) ?? [];
        const high = drive === PinDrive.OutputHigh;
        if (list.length === 0 || list[list.length - 1]!.high !== high) list.push({ cycles, high });
        this.edges.set(pin, list);
      },
    });
  }

  /** Runs until the given simulated time, in milliseconds since launch. */
  runTo(ms: number): void {
    this.core.runUntil(Math.round(ms * CYCLES_PER_MILLI));
    this.collectSerial();
  }

  run(ms: number): void {
    this.core.runForMillis(ms);
    this.collectSerial();
  }

  private collectSerial(): void {
    const bytes = this.core.takeSerialOutput();
    this.serialBytes.push(...bytes);
    this.text += this.decoder.decode(bytes, { stream: true });
  }

  get serial(): string {
    return this.text;
  }

  /** Complete lines received on the serial monitor. */
  get serialLines(): string[] {
    return this.text.split('\n').slice(0, -1).map(line => line.replace(/\r$/, ''));
  }

  get lastSerialLine(): string {
    return this.serialLines.at(-1) ?? '';
  }

  edgesOf(pin: string): Edge[] {
    return this.edges.get(pin) ?? [];
  }

  /** Cycles at which the pin went high. */
  risingEdges(pin: string): number[] {
    return this.edgesOf(pin).filter(e => e.high).map(e => e.cycles);
  }

  /** Widths, in microseconds, of the high pulses the pin produced. */
  pulseWidthsUs(pin: string): number[] {
    const widths: number[] = [];
    const edges = this.edgesOf(pin);
    for (let i = 0; i + 1 < edges.length; i++) {
      if (edges[i]!.high && !edges[i + 1]!.high) {
        widths.push((edges[i + 1]!.cycles - edges[i]!.cycles) / CYCLES_PER_MICRO);
      }
    }
    return widths;
  }

  /** What the workbench would show, averaged over the next `ms` of simulation. */
  observe(ms: number): CoreSnapshot {
    this.core.snapshot();
    this.run(ms);
    return this.core.snapshot();
  }
}

export async function benchFor(montage: ArduinoMontage): Promise<Bench> {
  return new Bench(montage, await compileHex(montage.code.text));
}

export async function benchForExample(id: string): Promise<Bench> {
  return benchFor(exampleMontage(id));
}
