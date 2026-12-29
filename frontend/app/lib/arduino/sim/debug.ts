/* eslint-disable @typescript-eslint/no-explicit-any -- untrusted JSON is validated field by field */
import type { CPU } from 'avr8js';
import type { ArduinoDebugInfo, ArduinoDebugType, ArduinoDebugVar } from '~~/shared/utils/arduino';
import type { TraceVar } from '~/types/arduino';

/**
 * Running a program line by line: where each line of the sketch starts, and
 * what its variables hold at this instant. The compilation service gives the
 * places (docker/arduino-compiler/debug.go); the values are read in the memory
 * of the emulated processor, which this never changes.
 */

const FLASH_WORDS = 0x4000;
const RAM_END = 0x900;
/** Y, the pair of registers the variables of a function are placed from. */
const FRAME_POINTER = 28;
const MAX_TEXT = 80;
/** Characters of one cell: a table inside a table is written in one. */
const MAX_CELL = 400;
/** Cells shown for all the variables together. */
const MAX_CELLS = 600;

export class DebugMap {
  /** 1 at the word address of the first instruction of a line. */
  readonly stops = new Uint8Array(FLASH_WORDS);
  private readonly lines = new Map<number, number>();

  constructor(private readonly info: ArduinoDebugInfo) {
    for (const [address, line] of info.lines) {
      this.stops[address >> 1] = 1;
      this.lines.set(address >> 1, line);
    }
  }

  /** The line that starts at this place of the program; 0 when none does. */
  lineAt(pc: number): number {
    return this.lines.get(pc) ?? 0;
  }

  functionAt(pc: number): string {
    return this.info.functions.find(one => pc * 2 >= one.lo && pc * 2 < one.hi)?.name ?? '';
  }

  /** Where the variables of the function in progress are placed from: lower for each function called. */
  frameOf(cpu: CPU): number {
    return cpu.data[FRAME_POINTER]! | cpu.data[FRAME_POINTER + 1]! << 8;
  }

  /** What the variables hold: those of the function in progress first, then the global ones. */
  read(cpu: CPU, withLocals = true): Record<string, TraceVar> {
    const vars: Record<string, TraceVar> = {};
    const memory = new Memory(cpu.data, this.info.globals);
    let order = 0;
    let cells = 0;
    const add = (variable: ArduinoDebugVar, at: number, id: string, local: boolean) => {
      const { v, f } = memory.value(variable.type, at);
      const more = Array.isArray(v) ? v.length : 1;
      // One that is too large leaves its place to the others.
      if (cells + more > MAX_CELLS) return;
      cells += more;
      vars[id] = { o: order++, n: variable.name, t: variable.type.n, v, ...(f ? { f } : {}), ...(local ? { s: 1 } : {}) };
    };

    const address = cpu.pc * 2;
    const running = withLocals ? this.info.functions.find(one => address >= one.lo && address < one.hi) : undefined;
    const frame = this.frameOf(cpu);
    for (const variable of running?.vars ?? []) {
      if (address < (variable.lo ?? 0) || address >= (variable.hi ?? Infinity)) continue;
      const at = variable.at ?? frame + (variable.off ?? 0);
      add(variable, at, `${running!.name}.${variable.name}.${variable.at ?? `y${variable.off}`}`, true);
    }
    for (const variable of this.info.globals) add(variable, variable.at ?? 0, variable.name, false);
    return vars;
  }
}

class Memory {
  constructor(private readonly data: Uint8Array, private readonly globals: ArduinoDebugVar[]) {}

  /** A value as it is shown: one text, or one per cell. */
  value(type: ArduinoDebugType, at: number): { v: string | string[]; f?: string[] } {
    if (type.k === 'ref' && type.of && type.of.k !== 'ref') return this.value(type.of, Number(this.int(at, 2, false)));
    if (type.k === 'array' && type.of) {
      const { of } = type;
      if (of.k === 'char') return { v: `"${this.text(at, type.c ?? 0)}"` };
      const size = of.s ?? 1;
      return { v: Array.from({ length: type.c ?? 0 }, (_, index) => this.plain(of, at + index * size)) };
    }
    if (type.k === 'struct') {
      const fields = type.f ?? [];
      return { v: fields.map(field => this.plain(field.t, at + field.o)), f: fields.map(field => field.n) };
    }
    return { v: this.plain(type, at) };
  }

  private plain(type: ArduinoDebugType, at: number): string {
    switch (type.k) {
      case 'bool': return this.byte(at) ? 'true' : 'false';
      case 'char': return this.char(this.byte(at));
      case 'float': return String(Number(this.float(at).toPrecision(7)));
      case 'enum': {
        const value = String(this.int(at, type.s ?? 2, type.u !== true));
        return type.names?.[value] ?? value;
      }
      case 'text': return this.pointed(this.int(at, 2, false), Infinity);
      case 'string': return this.pointed(this.int(at, 2, false), Number(this.int(at + 4, 2, false)));
      case 'array':
      case 'struct': {
        const { v } = this.value(type, at);
        if (!Array.isArray(v)) return v;
        const text = v.join(', ');
        return `{${text.length > MAX_CELL ? `${text.slice(0, MAX_CELL)}…` : text}}`;
      }
      case 'ptr': return `→ ${this.target(Number(this.int(at, 2, false)))}`;
      case 'ref': return '';
      default: return String(this.int(at, type.s ?? 2, type.u !== true));
    }
  }

  /** What is at this address: a global variable, or a cell of one; otherwise the address itself. */
  private target(at: number): string {
    if (at === 0) return '0';
    for (const { name, type, at: start = 0 } of this.globals) {
      if (at === start) return name;
      const cell = type.k === 'array' && type.of?.s ? (at - start) / type.of.s : 0;
      if (cell > 0 && Number.isInteger(cell) && at < start + (type.s ?? 0)) return `${name}[${cell}]`;
    }
    return `0x${at.toString(16).toUpperCase().padStart(4, '0')}`;
  }

  private byte(at: number): number {
    return this.data[at] ?? 0;
  }

  private int(at: number, size: number, signed: boolean): number | bigint {
    let value = 0n;
    for (let index = size - 1; index >= 0; index--) value = value << 8n | BigInt(this.byte(at + index));
    if (signed) value = BigInt.asIntN(size * 8, value);
    return size > 4 ? value : Number(value);
  }

  private float(at: number): number {
    const view = new DataView(new ArrayBuffer(4));
    for (let index = 0; index < 4; index++) view.setUint8(index, this.byte(at + index));
    return view.getFloat32(0, true);
  }

  private pointed(at: number | bigint, max: number): string {
    // Nothing is pointed to yet.
    return at === 0 ? '""' : `"${this.text(Number(at), max)}"`;
  }

  private text(at: number, max: number): string {
    const bytes: number[] = [];
    let index = 0;
    for (; index < Math.min(max, MAX_TEXT) && this.byte(at + index) !== 0; index++) bytes.push(this.byte(at + index));
    const cut = index === MAX_TEXT && index < max && this.byte(at + index) !== 0;
    // Cut in the middle of a letter, `stream` leaves out what was begun.
    const text = new TextDecoder().decode(Uint8Array.from(bytes), { stream: cut });
    return `${text.replaceAll('\n', '\\n').replaceAll('\r', '\\r')}${cut ? '…' : ''}`;
  }

  private char(code: number): string {
    if (code === 0) return '\'\\0\'';
    if (code === 10) return '\'\\n\'';
    if (code === 13) return '\'\\r\'';
    if (code === 39) return '\'\\\'\'';
    return code >= 32 && code < 127 ? `'${String.fromCharCode(code)}'` : String(code > 127 ? code - 256 : code);
  }
}

type Vars = Record<string, TraceVar>;

/**
 * What the variables held when they were last seen, to tell what has just
 * changed. Those of a function are out of sight while it calls another, or
 * itself: each call in progress is remembered apart, by the place of its
 * variables, and forgotten once it is over.
 */
export class SeenVars {
  private fixed: Vars | null = null;
  private readonly calls = new Map<number, Vars>();

  /** Marks what is not as it was; a variable that has just been created counts too. At the very first look nothing has changed. */
  mark(now: Vars, frame: number): void {
    for (const call of this.calls.keys()) if (call < frame) this.calls.delete(call);
    if (this.fixed) markChanges({ ...this.fixed, ...this.calls.get(frame) }, now);
    this.keep(now, frame);
  }

  keep(now: Vars, frame: number): void {
    const own = Object.entries(now).filter(([id]) => isOfCall(id));
    this.calls.set(frame, { ...this.calls.get(frame), ...Object.fromEntries(own) });
    this.fixed = { ...this.fixed, ...Object.fromEntries(Object.entries(now).filter(([id]) => !isOfCall(id))) };
  }
}

/** A variable of a call, and not a global nor a static one: it is named after its place in the frame. */
const isOfCall = (id: string) => /\.y-?\d+$/.test(id);

function markChanges(before: Vars, now: Vars): void {
  for (const [id, variable] of Object.entries(now)) {
    const was = before[id]?.v;
    const cells = Array.isArray(variable.v) ? variable.v : [variable.v];
    const old = Array.isArray(was) ? was : [was];
    const changed = cells.flatMap((cell, index) => (cell === old[index] ? [] : [index]));
    if (changed.length > 0) variable.c = changed;
  }
}

// ------------------------------------------------------------- Verification

const isObject = (value: unknown): value is Record<string, any> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isInt = (value: unknown, max: number): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max;
const isName = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 200;
const KINDS = new Set(['int', 'bool', 'char', 'float', 'enum', 'text', 'string', 'array', 'struct', 'ref', 'ptr']);

function typeOk(type: unknown, depth = 0): boolean {
  if (!isObject(type) || depth > 5 || !KINDS.has(type.k) || !isName(type.n) || !(type.s === undefined || isInt(type.s, RAM_END))) return false;
  if ((type.k === 'int' || type.k === 'enum') && !(type.s >= 1 && type.s <= 8)) return false;
  if (type.names !== undefined && !(isObject(type.names) && Object.keys(type.names).length <= 64 && Object.values(type.names).every(isName))) return false;
  if (type.k === 'array') return isInt(type.c, 256) && typeOk(type.of, depth + 1);
  if (type.k === 'ref') return isObject(type.of) && type.of.k !== 'ref' && typeOk(type.of, depth + 1);
  if (type.k === 'struct') return Array.isArray(type.f) && type.f.length <= 24 && type.f.every((field: any) => isObject(field) && isName(field.n) && isInt(field.o, RAM_END) && typeOk(field.t, depth + 1));
  return true;
}

function varOk(one: unknown): boolean {
  return isObject(one) && isName(one.name) && typeOk(one.type)
    && (one.at === undefined || isInt(one.at, RAM_END)) && (one.off === undefined || (Number.isInteger(one.off) && Math.abs(one.off) <= RAM_END))
    && (one.lo === undefined || isInt(one.lo, FLASH_WORDS * 2)) && (one.hi === undefined || isInt(one.hi, FLASH_WORDS * 2));
}

/** Whether what a recording says of a program can be used as it is. */
export function debugOk(info: unknown): info is ArduinoDebugInfo {
  return isObject(info)
    && Array.isArray(info.lines) && info.lines.length <= 6000
    && info.lines.every((pair: any) => Array.isArray(pair) && pair.length === 2 && isInt(pair[0], FLASH_WORDS * 2 - 1) && isInt(pair[1], 1e6))
    && Array.isArray(info.functions) && info.functions.length <= 1000
    && info.functions.every((one: any) => isObject(one) && isName(one.name) && isInt(one.lo, FLASH_WORDS * 2) && isInt(one.hi, FLASH_WORDS * 2) && Array.isArray(one.vars) && one.vars.length <= 400 && one.vars.every(varOk))
    && Array.isArray(info.globals) && info.globals.length <= 400 && info.globals.every(varOk);
}

const isCell = (value: unknown) => typeof value === 'string' && value.length <= 2000;

/** Whether the line and the variables a recording shows are well formed (`null`: none any more). */
export function traceOk(view: Record<string, any>, patch: boolean): boolean {
  const { trace, vars } = view;
  if (trace !== undefined && !(patch && trace === null)) {
    if (!isObject(trace) || !['step', 'slow', 'free'].includes(trace.mode) || typeof trace.held !== 'boolean' || !isInt(trace.line, 1e6) || typeof trace.fn !== 'string' || trace.fn.length > 200) return false;
  }
  if (vars === undefined) return true;
  return isObject(vars) && Object.keys(vars).length <= MAX_CELLS && Object.values(vars).every(one => (patch && one === null) || (
    isObject(one) && isInt(one.o, 1e4) && isName(one.n) && isName(one.t)
    && (isCell(one.v) || (Array.isArray(one.v) && one.v.length <= 256 && one.v.every(isCell)))
    && (one.f === undefined || (Array.isArray(one.f) && one.f.length <= 24 && one.f.every(isName)))
    && (one.c === undefined || (Array.isArray(one.c) && one.c.length <= 256 && one.c.every((cell: unknown) => isInt(cell, 256))))));
}
