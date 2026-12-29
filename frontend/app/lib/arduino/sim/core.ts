import {
  AVRADC,
  AVREEPROM,
  AVRIOPort,
  AVRTWI,
  AVRTimer,
  AVRUSART,
  CPU,
  PinState,
  adcConfig,
  avrInstruction,
  eepromConfig,
  portBConfig,
  portCConfig,
  portDConfig,
  timer0Config,
  timer1Config,
  timer2Config,
  twiConfig,
  usart0Config,
  type EEPROMBackend,
} from 'avr8js';
import type {
  ActionLogEntry,
  ArduinoMontage,
  ArduinoPart,
  ComponentRuntimeVisual,
  ProblemItem,
} from '~/types/arduino';
import {
  buildCircuitTopology,
  buildComponentVisuals,
  solveCircuitDC,
  type CircuitMemory,
  type CircuitTopology,
  type ElectricalSolveResult,
  type ExtraSource,
  type UnoPinDriveState,
} from '../circuit';
import { CAPACITOR_OHMS, capacitorUf, hasAnalog, RELAY } from '../analog';
import { meterDisplay, meterMode, type MeterReading } from '../bench';
import { loadIntelHex } from './hex';
import { Lcd1602 } from './lcd';

/**
 * Headless simulation of one montage: an emulated ATmega328P running the
 * compiled program, wired to the outside world rOOm models (wires, components,
 * time).
 *
 * The core has no timer, no DOM and no notion of real time. Its only clock is
 * the number of cycles the processor has executed (16 million per simulated
 * second): the same montage, program and gestures applied at the same cycles
 * give the same run, byte for byte. Callers decide how fast to advance it
 * (`runUntil`): the Web Worker follows real time, the tests run flat out.
 */

export const F_CPU = 16_000_000;
export const CYCLES_PER_MICRO = F_CPU / 1_000_000;
export const CYCLES_PER_MILLI = F_CPU / 1000;

const FLASH_BYTES = 0x8000;
const EEPROM_BYTES = 1024;
/** The SLEEP instruction, and the register whose bit SE allows it. */
const SLEEP_OPCODE = 0x9588;
const SMCR_ADDRESS = 0x53;
const SMCR_SE = 0x01;

/** What avr8js keeps private and the sleep needs: its next timed event. */
interface ClockedCpu {
  nextClockEvent: { cycles: number } | null;
}

/** Arduino pin names, in the order of the pin indexes used below. */
export const UNO_PIN_NAMES = [
  '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13',
  'A0', 'A1', 'A2', 'A3', 'A4', 'A5',
] as const;
const PIN_COUNT = UNO_PIN_NAMES.length;
const PIN_13 = 13;
const FIRST_ANALOG_PIN = 14;

/** What the processor does with a pin. */
export const enum PinDrive {
  Input = 0,
  InputPullUp = 1,
  OutputLow = 2,
  OutputHigh = 3,
}

const DRIVE_STATES: UnoPinDriveState[] = [
  { mode: 'INPUT', value: 0 },
  { mode: 'INPUT_PULLUP', value: 0 },
  { mode: 'OUTPUT', value: 0 },
  { mode: 'OUTPUT', value: 1 },
];

// Input thresholds of the ATmega328P under 5 V; between the two a pin keeps its value.
const INPUT_HIGH_VOLTS = 3.0;
const INPUT_LOW_VOLTS = 1.5;

const SERVO_MIN_PULSE_US = 544;
const SERVO_MAX_PULSE_US = 2400;
/** About 0.1 s for 60°. */
const SERVO_DEG_PER_SECOND = 600;

/** The HC-SR04 raises Echo this long after the end of the trigger pulse. */
const HCSR04_ECHO_DELAY_US = 460;
const HCSR04_MIN_TRIGGER_US = 10;
const HCSR04_US_PER_CM = 58;
/** Echo outputs take one bit each in the key of the electrical-state cache. */
const MAX_ECHO_SOURCES = 8;

/** A wired input that nothing drives reads noise, re-drawn at this period. */
const FLOATING_JITTER_CYCLES = CYCLES_PER_MILLI;
/** A pin left floating this long is reported in Problems. */
const FLOATING_WARNING_CYCLES = 100 * CYCLES_PER_MILLI;

/** The sound of a multimeter whose leads touch the same wire. */
const METER_BEEP_HZ = 2700;

/** The pins a timer can drive by itself: where its mode is set (2 bits), and for how long out of 255 it is high. */
const PWM_PINS = [
  { pin: 6, control: 0x44, shift: 6, level: 0x47 },
  { pin: 5, control: 0x44, shift: 4, level: 0x48 },
  { pin: 9, control: 0x80, shift: 6, level: 0x88 },
  { pin: 10, control: 0x80, shift: 4, level: 0x8a },
  { pin: 11, control: 0xb0, shift: 6, level: 0xb3 },
  { pin: 3, control: 0xb0, shift: 4, level: 0xb4 },
];

const UART_LED_CYCLES = 30 * CYCLES_PER_MILLI;
const MAX_CACHED_STATES = 4096;

/** Both legs of a component on the same point of the circuit. */
function isShorted(part: ArduinoPart, topo: CircuitTopology): boolean {
  const plus = topo.pinToNode.get(`${part.id}:+`);
  return plus !== undefined && plus === topo.pinToNode.get(`${part.id}:-`);
}

/** A capacitor is followed closely enough for its voltage to move by this much at a time. */
const CHARGE_STEP_VOLTS = 0.05;
const CHARGE_MIN_CYCLES = Math.round(0.1 * CYCLES_PER_MILLI);
const CHARGE_MAX_CYCLES = 2 * CYCLES_PER_MILLI;
/** Slower than this (volts per second), it no longer changes. */
const CHARGE_STILL = 1e-4;
/** While capacitors fill, a strong current is a passing thing: it is a problem after this long. */
const LASTING_CYCLES = 50 * CYCLES_PER_MILLI;
/** A coil that loses at least this current at once answers with a spike of voltage. */
const COIL_MA = 5;

export interface SimCoreOptions {
  montage: ArduinoMontage;
  /** Compiled program, Intel HEX. */
  hex: string;
  /** EEPROM content (1,024 bytes), kept by the caller between two launches. */
  eeprom?: Uint8Array;
  locale?: 'fr' | 'en';
  /** Seed of the generator behind button bounces and floating inputs. */
  seed?: number;
  /** Called for each gesture, with the cycle it was applied at. */
  onAction?: (entry: ActionLogEntry) => void;
  /** Called when the level driven on a pin of the board changes (tests, probes). */
  onPinDrive?: (pin: string, drive: PinDrive, cycles: number) => void;
}

export interface CoreSnapshot {
  cycles: number;
  simTimeMs: number;
  ledL: boolean;
  ledTX: boolean;
  ledRX: boolean;
  /** Speed of the serial link, as set by `Serial.begin`. 0 until then. */
  serialBaud: number;
  pinVoltages: Record<string, number>;
  pinOverload: Record<string, boolean>;
  componentVisuals: Record<string, ComponentRuntimeVisual>;
  problems: ProblemItem[];
}

/** Deterministic Mulberry32 generator. */
function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One solved electrical situation: a set of pin drives, button and sensor positions. */
interface ElectricalState {
  solve: ElectricalSolveResult;
  /** Voltage seen by each pin of the board. */
  pinVolts: Float64Array;
  /** 1 for a pin that is wired to something no source reaches. */
  pinFloating: Uint8Array;
  /** Voltage measured by each probe (see `Probe`). */
  probeVolts: Float64Array;
  /** What it was calculated from, to know how the capacitors moved meanwhile. */
  pinStates: Record<string, UnoPinDriveState>;
  extraSources: ExtraSource[];
  topo: CircuitTopology;
}

/** A component input: the voltage between two points, turned into edges. */
interface Probe {
  refA: string;
  /** Second point for a differential measure; ground when absent. */
  refB?: string;
  highAbove: number;
  lowBelow: number;
  level: boolean;
  onEdge: (level: boolean, cycles: number) => void;
}

interface ServoDevice {
  part: ArduinoPart;
  powered: boolean;
  riseCycle: number;
  targetAngle: number;
  angle: number;
  lastUpdateCycle: number;
  lastPulseUs: number;
}

interface UltrasonicDevice {
  part: ArduinoPart;
  powered: boolean;
  /** Bit of this sensor in the electrical-state key; -1 when it has none. */
  bit: number;
  trigRiseCycle: number;
  busy: boolean;
  echoHigh: boolean;
}

interface BuzzerDevice {
  part: ArduinoPart;
  lastRiseCycle: number;
  periodCycles: number;
}

interface LcdDevice {
  part: ArduinoPart;
  address: number;
  connected: boolean;
  model: Lcd1602;
}

class SharedEeprom implements EEPROMBackend {
  constructor(private readonly memory: Uint8Array) {}

  readMemory(addr: number): number {
    return this.memory[addr % this.memory.length]!;
  }

  // Programming an EEPROM cell can only clear bits; erasing sets them back.
  writeMemory(addr: number, value: number): void {
    this.memory[addr % this.memory.length]! &= value;
  }

  eraseMemory(addr: number): void {
    this.memory[addr % this.memory.length] = 0xff;
  }
}

export class ArduinoSimCore {
  readonly cpu: CPU;
  private readonly ports: AVRIOPort[];
  private readonly usart: AVRUSART;
  private readonly adc: AVRADC;
  private readonly twi: AVRTWI;

  private readonly montage: ArduinoMontage;
  private readonly locale: 'fr' | 'en';
  private readonly unoId: string;
  private readonly rng: () => number;
  private readonly onAction?: (entry: ActionLogEntry) => void;
  private readonly onPinDrive?: (pin: string, drive: PinDrive, cycles: number) => void;

  // --- Pins
  private readonly drive = new Uint8Array(PIN_COUNT);
  /** The drives packed in one number (2 bits per pin): half of the cache key. */
  private driveKey = 0;
  private readonly inputLevel = new Uint8Array(PIN_COUNT);
  private readonly floatingSince = new Float64Array(PIN_COUNT).fill(-1);

  // --- Electricity
  private topo!: CircuitTopology;
  private readonly pressedButtons = new Set<string>();
  private readonly stateCache = new Map<number, ElectricalState>();
  private current: ElectricalState | null = null;
  private echoBits = 0;
  private jitterScheduled = false;
  private pendingBounces: Array<() => void> = [];
  /** The capacitors with their charge, and the relays that are closed: what the circuit remembers. */
  private readonly capacitors: ArduinoPart[];
  private readonly charge = new Map<string, number>();
  private readonly relays: ArduinoPart[];
  private readonly relaysOn = new Set<string>();
  private readonly relaysMoving = new Set<string>();
  private chargedUntil = 0;
  private cancelCharge: (() => void) | null = null;
  /** With capacitors, since when a problem has been there. */
  private readonly lasting = new Map<string, number>();
  private readonly analog: boolean;

  // --- Averages over the window between two snapshots
  private windowStartCycle = 0;
  private stateSinceCycle = 0;
  private readonly stateTime = new Map<ElectricalState, number>();
  private pin13HighCycles = 0;
  private lastVisuals: Record<string, ComponentRuntimeVisual> = {};
  private lastLedL = false;

  // --- Components
  private probes: Probe[] = [];
  private readonly servos: ServoDevice[] = [];
  private readonly ultrasonics: UltrasonicDevice[] = [];
  private readonly buzzers: BuzzerDevice[] = [];
  private readonly lcds: LcdDevice[] = [];
  private activeLcd: LcdDevice | null = null;

  // --- Serial link
  private serialOut: number[] = [];
  private readonly serialIn: number[] = [];
  /** The processor executed SLEEP and waits for an interrupt. */
  private sleeping = false;
  private lastTxCycle = -1;
  private lastRxCycle = -1;

  // --- Problems found while running; they stay listed until the simulation stops
  private readonly problems = new Map<string, ProblemItem>();
  private readonly ledsThatConducted = new Set<string>();

  constructor(options: SimCoreOptions) {
    this.montage = JSON.parse(JSON.stringify(options.montage)) as ArduinoMontage;
    this.locale = options.locale ?? 'en';
    this.rng = createSeededRng(options.seed ?? 0x524f4f4d); // "ROOM"
    this.onAction = options.onAction;
    this.onPinDrive = options.onPinDrive;
    this.unoId = this.montage.parts.find(p => p.type === 'arduino-uno')?.id ?? 'uno';

    this.capacitors = this.montage.parts.filter(p => p.type === 'capacitor');
    for (const part of this.capacitors) this.charge.set(part.id, 0);
    this.relays = this.montage.parts.filter(p => p.type === 'relay-coil');
    this.analog = hasAnalog(this.montage.parts);

    const cpu = new CPU(new Uint16Array(FLASH_BYTES / 2));
    loadIntelHex(options.hex, cpu.progBytes);
    this.cpu = cpu;

    // Pins 0..7 are port D, 8..13 port B, A0..A5 port C.
    const portD = new AVRIOPort(cpu, portDConfig);
    const portB = new AVRIOPort(cpu, portBConfig);
    const portC = new AVRIOPort(cpu, portCConfig);
    this.ports = [portD, portB, portC];
    new AVRTimer(cpu, timer0Config);
    new AVRTimer(cpu, timer1Config);
    new AVRTimer(cpu, timer2Config);
    this.usart = new AVRUSART(cpu, usart0Config, F_CPU);
    this.adc = new AVRADC(cpu, adcConfig);
    this.twi = new AVRTWI(cpu, twiConfig, F_CPU);
    const eeprom = options.eeprom ?? new Uint8Array(EEPROM_BYTES).fill(0xff);
    new AVREEPROM(cpu, new SharedEeprom(eeprom), eepromConfig);

    this.usart.onByteTransmit = (value) => {
      this.serialOut.push(value);
      this.lastTxCycle = cpu.cycles;
    };
    this.usart.onRxComplete = () => {
      this.lastRxCycle = cpu.cycles;
      this.pumpSerialInput();
    };
    this.usart.onConfigurationChange = () => this.pumpSerialInput();

    this.createDevices();
    this.attachTwi();
    this.rebuildTopology();

    portD.addListener(() => this.onPortChange(portD, 0, 8));
    portB.addListener(() => this.onPortChange(portB, 8, 6));
    portC.addListener(() => this.onPortChange(portC, FIRST_ANALOG_PIN, 6));

    this.applyElectricalState();
  }

  // ------------------------------------------------------------------ Time

  get cycles(): number {
    return this.cpu.cycles;
  }

  get simTimeMs(): number {
    return this.cpu.cycles / CYCLES_PER_MILLI;
  }

  /**
   * Runs the processor until its cycle counter reaches `targetCycles`.
   *
   * A processor that executed SLEEP (with SE set) executes nothing until an
   * interrupt wakes it. Its timers, serial link and converters keep running,
   * and they only change at their own timed events: time jumps from one event to
   * the next instead of being spent instruction by instruction. avr8js treats
   * SLEEP as an instruction that does nothing; the sleep is handled here.
   *
   * With `stops` (1 at the address of an instruction), it also stops when it
   * comes to one of them, after at least one instruction. Returns whether it did.
   */
  runUntil(targetCycles: number, stops?: Uint8Array): boolean {
    const cpu = this.cpu;
    const program = cpu.progMem;
    while (cpu.cycles < targetCycles) {
      if (this.sleeping) {
        if (!this.sleepUntil(targetCycles)) return false;
        continue;
      }
      if (program[cpu.pc] === SLEEP_OPCODE && (cpu.data[SMCR_ADDRESS]! & SMCR_SE) !== 0) {
        avrInstruction(cpu);
        const resume = cpu.pc;
        cpu.tick();
        // An interrupt already pending is taken at once: the processor does not stay asleep.
        this.sleeping = cpu.pc === resume;
        continue;
      }
      avrInstruction(cpu);
      cpu.tick();
      if (stops !== undefined && stops[cpu.pc] === 1) return true;
    }
    return false;
  }

  /** Whether the processor is asleep, waiting for an interrupt. */
  get isSleeping(): boolean {
    return this.sleeping;
  }

  /**
   * One step of sleep: wakes on a pending interrupt, otherwise jumps to the
   * next timed event (or to the target). Returns false when the target is reached.
   */
  private sleepUntil(targetCycles: number): boolean {
    const cpu = this.cpu;
    if (cpu.interruptsEnabled && cpu.nextInterrupt >= 0) {
      // Woken: the interrupt routine runs now, then the instruction after SLEEP.
      this.sleeping = false;
      cpu.tick();
      return true;
    }
    const next = (cpu as unknown as ClockedCpu).nextClockEvent;
    if (!next || next.cycles >= targetCycles) {
      cpu.cycles = Math.max(cpu.cycles, targetCycles);
      return false;
    }
    if (next.cycles > cpu.cycles) cpu.cycles = next.cycles;
    const resume = cpu.pc;
    cpu.tick();
    // The event raised an interrupt and the same tick entered its routine: the processor is awake.
    if (cpu.pc !== resume) this.sleeping = false;
    return true;
  }

  runForMillis(millis: number): void {
    this.runUntil(this.cpu.cycles + Math.round(millis * CYCLES_PER_MILLI));
  }

  // -------------------------------------------------------------- Gestures

  /** Presses or releases a push button, at the current cycle. */
  setButtonPressed(partId: string, pressed: boolean): void {
    const part = this.montage.parts.find(p => p.id === partId && p.type === 'pushbutton');
    if (!part) return;
    this.logAction(pressed ? 'sim:press' : 'sim:release', { id: partId });

    for (const cancel of this.pendingBounces) cancel();
    this.pendingBounces = [];

    this.setButtonContact(partId, pressed);
    if (part.props?.bounce) {
      // The contact chatters a few times in the first milliseconds, then settles.
      const toggles = 2 * (1 + Math.floor(this.rng() * 3));
      let at = 0;
      for (let i = 0; i < toggles; i++) {
        at += Math.round((0.2 + this.rng() * 1.1) * CYCLES_PER_MILLI);
        const closed = i % 2 === 0 ? !pressed : pressed;
        const callback = this.cpu.addClockEvent(() => this.setButtonContact(partId, closed), at);
        this.pendingBounces.push(() => this.cpu.clearClockEvent(callback));
      }
    }
  }

  /** Moves a potentiometer or changes what a sensor measures, at the current cycle. */
  updateSensor(partId: string, patch: Record<string, number>): void {
    const part = this.montage.parts.find(p => p.id === partId);
    if (!part) return;
    part.props = { ...(part.props ?? {}), ...patch };
    this.logAction('sim:sensor', { id: partId, ...patch });
    if (part.type === 'switch') this.rebuildTopology();
    if (part.type === 'multimeter' || part.type === 'switch') {
      // What went before does not count in what the multimeter shows now, and these warnings come back if they still hold.
      this.closeWindow();
      for (const id of this.problems.keys()) {
        if (/^rt:(battery-|meter-|resistor-hot-|hot-|base-|dropout-)/.test(id)) this.problems.delete(id);
      }
    }
    this.stateCache.clear();
    this.applyElectricalState();
  }

  /** Queues bytes for the program's serial input; they arrive at the pace of the link. */
  serialWrite(bytes: Uint8Array | number[]): void {
    if (bytes.length === 0) return;
    this.logAction('sim:serial', { bytes: Array.from(bytes, byte => byte & 0xff) });
    for (const byte of bytes) this.serialIn.push(byte & 0xff);
    this.pumpSerialInput();
  }

  /** Returns and clears the bytes the program has sent since the last call. */
  takeSerialOutput(): Uint8Array {
    const out = Uint8Array.from(this.serialOut);
    this.serialOut = [];
    return out;
  }

  private logAction(act: string, p: Record<string, unknown>): void {
    this.onAction?.({ t: Math.round(this.simTimeMs), c: this.cpu.cycles, act, p });
  }

  private setButtonContact(partId: string, closed: boolean): void {
    if (closed) this.pressedButtons.add(partId);
    else this.pressedButtons.delete(partId);
    this.rebuildTopology();
    this.applyElectricalState();
  }

  private pumpSerialInput(): void {
    if (this.serialIn.length === 0) return;
    if (this.usart.writeByte(this.serialIn[0]!)) {
      this.serialIn.shift();
    }
  }

  // ------------------------------------------------------------------ Pins

  private onPortChange(port: AVRIOPort, firstPin: number, count: number): void {
    let changed = false;
    for (let bit = 0; bit < count; bit++) {
      const pin = firstPin + bit;
      let drive: PinDrive;
      switch (port.pinState(bit)) {
        case PinState.High: drive = PinDrive.OutputHigh; break;
        case PinState.Low: drive = PinDrive.OutputLow; break;
        case PinState.InputPullUp: drive = PinDrive.InputPullUp; break;
        default: drive = PinDrive.Input;
      }
      const previous = this.drive[pin]!;
      if (previous === drive) continue;
      if (!changed) {
        this.closeStateInterval();
        changed = true;
      }
      this.drive[pin] = drive;
      this.driveKey += (drive - previous) * 4 ** pin;
      this.onPinDrive?.(UNO_PIN_NAMES[pin]!, drive, this.cpu.cycles);
    }
    if (changed) this.applyElectricalState();
  }

  private portOf(pin: number): [AVRIOPort, number] {
    if (pin < 8) return [this.ports[0]!, pin];
    if (pin < FIRST_ANALOG_PIN) return [this.ports[1]!, pin - 8];
    return [this.ports[2]!, pin - FIRST_ANALOG_PIN];
  }

  // ----------------------------------------------------------- Electricity

  /** Groups connected points into nodes. Redone only when a button opens or closes. */
  private rebuildTopology(): void {
    this.topo = buildCircuitTopology(this.montage.parts, this.montage.wires, this.pressedButtons);
    this.stateCache.clear();

    const sameNode = (refA: string, refB: string): boolean => {
      const a = this.topo.pinToNode.get(refA);
      return a !== undefined && a === this.topo.pinToNode.get(refB);
    };
    const powered = (part: ArduinoPart, vccPin: string): boolean =>
      (sameNode(`${part.id}:${vccPin}`, `${this.unoId}:5V`) || sameNode(`${part.id}:${vccPin}`, `${this.unoId}:3.3V`))
      && sameNode(`${part.id}:GND`, `${this.unoId}:GND.1`);

    for (const servo of this.servos) servo.powered = powered(servo.part, 'V+');
    for (const sensor of this.ultrasonics) sensor.powered = powered(sensor.part, 'VCC');
    for (const lcd of this.lcds) {
      lcd.connected = powered(lcd.part, 'VCC')
        && sameNode(`${lcd.part.id}:SDA`, `${this.unoId}:A4`)
        && sameNode(`${lcd.part.id}:SCL`, `${this.unoId}:A5`);
    }
  }

  /** Called whenever something electrical changed: a pin, a button, a sensor, an Echo output. */
  private applyElectricalState(): void {
    this.moveCharges();
    const state = this.presentState();
    if (state !== this.current) {
      this.closeStateInterval();
      if (this.analog && this.current) this.checkCoils(this.current.solve, state.solve);
      this.current = state;
    }
    if (this.relays.length > 0) this.moveRelays(state.solve);
    if (this.capacitors.length > 0) this.scheduleCharge(state.solve);
    this.applyInputs(state);

    const cycles = this.cpu.cycles;
    for (let i = 0; i < this.probes.length; i++) {
      const probe = this.probes[i]!;
      const volts = state.probeVolts[i]!;
      const level = volts >= probe.highAbove ? true : volts <= probe.lowBelow ? false : probe.level;
      if (level !== probe.level) {
        probe.level = level;
        probe.onEdge(level, cycles);
      }
    }
  }

  /** The electrical situation of the pins as they are driven. */
  private presentState(): ElectricalState {
    const key = this.driveKey * 2 ** MAX_ECHO_SOURCES + this.echoBits;
    // The charge of a capacitor makes each instant a new situation.
    let state = this.capacitors.length > 0 ? undefined : this.stateCache.get(key);
    if (!state) {
      state = this.computeState();
      if (this.stateCache.size >= MAX_CACHED_STATES) this.stateCache.clear();
      this.stateCache.set(key, state);
    }
    return state;
  }

  private memory(step: CircuitMemory['step']): CircuitMemory {
    return { capacitors: this.charge, step, relaysOn: this.relaysOn };
  }

  /**
   * Brings the capacitors to the present, from the situation that has held
   * since the last time. The implicit Euler method stays right even when one of
   * them fills much faster than the step.
   */
  private moveCharges(): void {
    const cycles = this.cpu.cycles;
    const seconds = (cycles - this.chargedUntil) / F_CPU;
    this.chargedUntil = cycles;
    if (this.capacitors.length === 0 || seconds <= 0 || !this.current) return;
    const { pinStates, extraSources, topo } = this.current;
    const { capacitorResults } = solveCircuitDC(
      this.montage.parts, topo, pinStates, this.locale, extraSources, null,
      this.memory(part => seconds / (capacitorUf(part) * 1e-6)),
    );
    for (const part of this.capacitors) {
      const moved = capacitorResults[part.id];
      if (moved) this.charge.set(part.id, moved.volts);
      else if (isShorted(part, topo)) {
        // Its two legs joined, by a button for instance: it empties at once, with only its own resistance to slow it.
        this.charge.set(part.id, this.charge.get(part.id)! * Math.exp(-seconds / (CAPACITOR_OHMS * capacitorUf(part) * 1e-6)));
      }
    }
  }

  /** Comes back when a capacitor will have moved enough; never, once they are all still. */
  private scheduleCharge(solve: ElectricalSolveResult): void {
    this.cancelCharge?.();
    this.cancelCharge = null;
    let fastest = 0;
    for (const part of this.capacitors) {
      const amps = solve.capacitorResults[part.id]?.amps
        ?? (isShorted(part, this.topo) ? this.charge.get(part.id)! / CAPACITOR_OHMS : 0);
      fastest = Math.max(fastest, Math.abs(amps) / (capacitorUf(part) * 1e-6));
    }
    if (fastest < CHARGE_STILL && this.lasting.size === 0) return;
    const wait = Math.min(CHARGE_MAX_CYCLES, Math.max(CHARGE_MIN_CYCLES, Math.round(CHARGE_STEP_VOLTS / Math.max(fastest, 1e-9) * F_CPU)));
    const callback = this.cpu.addClockEvent(() => {
      this.cancelCharge = null;
      this.applyElectricalState();
    }, wait);
    this.cancelCharge = () => this.cpu.clearClockEvent(callback);
  }

  /** The coil of a relay pulls its contact, or lets it go, a few milliseconds later. */
  private moveRelays(solve: ElectricalSolveResult): void {
    for (const { id } of this.relays) {
      if (this.relaysMoving.has(id)) continue;
      const on = this.relaysOn.has(id);
      if (this.relayWants(solve, id) === on) continue;
      this.relaysMoving.add(id);
      this.cpu.addClockEvent(() => {
        this.relaysMoving.delete(id);
        const now = this.current && this.relayWants(this.current.solve, id);
        if (now === null || now === this.relaysOn.has(id)) return;
        this.moveCharges();
        if (now) this.relaysOn.add(id);
        else this.relaysOn.delete(id);
        this.stateCache.clear();
        this.applyElectricalState();
      }, (on ? RELAY.openMs : RELAY.closeMs) * CYCLES_PER_MILLI);
    }
  }

  private relayWants(solve: ElectricalSolveResult, id: string): boolean {
    const volts = Math.abs(solve.coilResults[id]?.volts ?? 0);
    return volts >= RELAY.on || (volts > RELAY.off && this.relaysOn.has(id));
  }

  /** A coil whose current is cut at once, with no diode to let it go on turning, sends a spike to what cut it. */
  private checkCoils(before: ElectricalSolveResult, after: ElectricalSolveResult): void {
    const { parts } = this.montage;
    const transistor = parts.some(part => part.type === 'npn' || part.type === 'mosfet');
    for (const part of parts) {
      const coil = part.type === 'relay-coil' ? ['A1', 'A2'] : part.type === 'dc-motor' && transistor ? ['+', '-'] : null;
      if (!coil || this.problems.has(`rt:kickback-${part.id}`)) continue;
      const [a, b] = coil.map(pin => this.topo.pinToNode.get(`${part.id}:${pin}`));
      if (a === undefined || b === undefined) continue;
      const across = (solve: ElectricalSolveResult) => (solve.nodeVoltages.get(a) ?? 0) - (solve.nodeVoltages.get(b) ?? 0);
      const ohms = part.type === 'relay-coil' ? RELAY.coilOhms : 40;
      const was = across(before);
      if (Math.abs(was) / ohms * 1000 < COIL_MA || Math.abs(across(after)) / ohms * 1000 > COIL_MA / 10) continue;
      const [plus, minus] = was > 0 ? [a, b] : [b, a];
      const safe = parts.some(one => (one.type === 'diode' || one.type === 'zener')
        && this.topo.pinToNode.get(`${one.id}:K`) === plus && this.topo.pinToNode.get(`${one.id}:A`) === minus);
      if (safe) continue;
      this.problems.set(`rt:kickback-${part.id}`, {
        id: `rt:kickback-${part.id}`,
        severity: 'warning',
        source: 'runtime',
        partId: part.id,
        message: this.locale === 'fr'
          ? `Quand on coupe ${part.id}, sa bobine renvoie un pic de plusieurs dizaines de volts, qui abîme ce qui la commande. Ajoutez une diode à ses bornes, l’anneau du côté du plus.`
          : `When ${part.id} is switched off, its coil sends back a spike of tens of volts, which damages what drives it. Put a diode across it, its band on the plus side.`,
      });
    }
  }

  private computeState(): ElectricalState {
    const pinStates: Record<string, UnoPinDriveState> = {};
    for (let pin = 0; pin < PIN_COUNT; pin++) {
      pinStates[UNO_PIN_NAMES[pin]!] = DRIVE_STATES[this.drive[pin]!]!;
    }

    const extraSources: ExtraSource[] = [];
    for (const sensor of this.ultrasonics) {
      if (sensor.powered) {
        extraSources.push({ ref: `${sensor.part.id}:Echo`, voltage: sensor.echoHigh ? 5 : 0, ohms: 100 });
      }
    }

    const solve = solveCircuitDC(this.montage.parts, this.topo, pinStates, this.locale, extraSources, null, this.memory(() => 0));
    const voltsAt = (ref: string): number => {
      const node = this.topo.pinToNode.get(ref);
      return node === undefined ? 0 : solve.nodeVoltages.get(node) ?? 0;
    };

    const pinVolts = new Float64Array(PIN_COUNT);
    const pinFloating = new Uint8Array(PIN_COUNT);
    for (let pin = 0; pin < PIN_COUNT; pin++) {
      const ref = `${this.unoId}:${UNO_PIN_NAMES[pin]!}`;
      const node = this.topo.pinToNode.get(ref);
      if (node === undefined) continue;
      pinVolts[pin] = solve.nodeVoltages.get(node) ?? 0;
      // "Wired" means the pin shares its node with a point outside the board.
      const wired = (this.topo.nodeToPins.get(node) ?? []).some(member => !member.startsWith(`${this.unoId}:`));
      pinFloating[pin] = wired && solve.floatingInputNodes.has(node) ? 1 : 0;
    }

    const probeVolts = new Float64Array(this.probes.length);
    this.probes.forEach((probe, i) => {
      probeVolts[i] = voltsAt(probe.refA) - (probe.refB ? voltsAt(probe.refB) : 0);
    });

    this.recordProblems(solve);
    return { solve, pinVolts, pinFloating, probeVolts, pinStates, extraSources, topo: this.topo };
  }

  /** Gives the processor what its input pins and its analog converter see. */
  private applyInputs(state: ElectricalState): void {
    let anyFloating = false;
    const cycles = this.cpu.cycles;

    for (let pin = 0; pin < PIN_COUNT; pin++) {
      const drive = this.drive[pin]!;
      const floating = state.pinFloating[pin] === 1 && drive === PinDrive.Input;
      if (floating) {
        anyFloating = true;
        if (this.floatingSince[pin]! < 0) this.floatingSince[pin] = cycles;
      } else {
        this.floatingSince[pin] = -1;
      }
      if (drive >= PinDrive.OutputLow) continue;

      const volts = state.pinVolts[pin]!;
      let level = this.inputLevel[pin]!;
      if (floating) level = this.rng() > 0.5 ? 1 : 0;
      else if (volts >= INPUT_HIGH_VOLTS) level = 1;
      else if (volts <= INPUT_LOW_VOLTS) level = 0;

      if (level !== this.inputLevel[pin]) {
        this.inputLevel[pin] = level;
        const [port, bit] = this.portOf(pin);
        port.setPin(bit, level === 1);
      }
    }

    for (let channel = 0; channel < 6; channel++) {
      const pin = FIRST_ANALOG_PIN + channel;
      const floating = state.pinFloating[pin] === 1 && this.drive[pin] === PinDrive.Input;
      this.adc.channelValues[channel] = floating ? this.rng() * 5 : state.pinVolts[pin]!;
    }

    if (anyFloating && !this.jitterScheduled) {
      this.jitterScheduled = true;
      this.cpu.addClockEvent(() => {
        this.jitterScheduled = false;
        if (this.current) this.applyInputs(this.current);
      }, FLOATING_JITTER_CYCLES);
    }
  }

  private recordProblems(solve: ElectricalSolveResult): void {
    if (this.capacitors.length > 0) {
      const now = new Set(solve.warnings.map(warning => warning.id));
      for (const id of this.lasting.keys()) if (!now.has(id)) this.lasting.delete(id);
    }
    for (const warning of solve.warnings) {
      if (this.problems.has(warning.id)) continue;
      if (this.capacitors.length > 0) {
        const since = this.lasting.get(warning.id);
        if (since === undefined) this.lasting.set(warning.id, this.cpu.cycles);
        if (since === undefined || this.cpu.cycles - since < LASTING_CYCLES) continue;
        this.lasting.delete(warning.id);
      }
      this.problems.set(warning.id, warning);
    }
    // An LED the wrong way round: reverse-biased without ever having conducted.
    for (const [id, led] of Object.entries(solve.ledResults)) {
      const problemId = `rt:led-reversed-${id}`;
      if (led.currentMa > 0) {
        this.ledsThatConducted.add(id);
        this.problems.delete(problemId);
      } else if (led.reversed && !this.ledsThatConducted.has(id)) {
        this.problems.set(problemId, {
          id: problemId,
          severity: 'warning',
          source: 'runtime',
          partId: id,
          message: this.locale === 'fr'
            ? `La LED ${id} semble montée à l’envers : inversez l’anode et la cathode.`
            : `LED ${id} looks reversed: swap its anode and cathode.`,
        });
      }
    }
  }

  // --------------------------------------------------------------- Devices

  private createDevices(): void {
    for (const part of this.montage.parts) {
      if (part.type === 'servo') {
        const angle = Math.min(180, Math.max(0, part.props?.angle ?? 0));
        this.servos.push({ part, powered: false, riseCycle: -1, targetAngle: angle, angle, lastUpdateCycle: 0, lastPulseUs: 0 });
      } else if (part.type === 'hc-sr04') {
        const bit = this.ultrasonics.length < MAX_ECHO_SOURCES ? this.ultrasonics.length : -1;
        this.ultrasonics.push({ part, powered: false, bit, trigRiseCycle: -1, busy: false, echoHigh: false });
      } else if (part.type === 'buzzer') {
        this.buzzers.push({ part, lastRiseCycle: -1, periodCycles: 0 });
      } else if (part.type === 'lcd-1602-i2c') {
        const address = Number.parseInt(part.props?.address || '0x27', 16);
        this.lcds.push({ part, address: Number.isNaN(address) ? 0x27 : address, connected: false, model: new Lcd1602() });
      }
    }

    // Purely digital links do not need more than their edges, dated to the cycle.
    this.probes = [];
    for (const servo of this.servos) {
      this.probes.push({
        refA: `${servo.part.id}:SIG`,
        highAbove: INPUT_HIGH_VOLTS,
        lowBelow: INPUT_LOW_VOLTS,
        level: false,
        onEdge: (level, cycles) => this.onServoEdge(servo, level, cycles),
      });
    }
    for (const sensor of this.ultrasonics) {
      this.probes.push({
        refA: `${sensor.part.id}:Trig`,
        highAbove: INPUT_HIGH_VOLTS,
        lowBelow: INPUT_LOW_VOLTS,
        level: false,
        onEdge: (level, cycles) => this.onTrigEdge(sensor, level, cycles),
      });
    }
    for (const buzzer of this.buzzers) {
      this.probes.push({
        refA: `${buzzer.part.id}:+`,
        refB: `${buzzer.part.id}:-`,
        highAbove: 1.5,
        lowBelow: 0.5,
        level: false,
        onEdge: (level, cycles) => {
          if (!level) return;
          buzzer.periodCycles = buzzer.lastRiseCycle >= 0 ? cycles - buzzer.lastRiseCycle : 0;
          buzzer.lastRiseCycle = cycles;
        },
      });
    }
  }

  /** The arm follows the width of the pulses it receives: 544 µs for 0°, 2,400 µs for 180°. */
  private onServoEdge(servo: ServoDevice, level: boolean, cycles: number): void {
    if (level) {
      servo.riseCycle = cycles;
      return;
    }
    if (servo.riseCycle < 0 || !servo.powered) return;
    const pulseUs = (cycles - servo.riseCycle) / CYCLES_PER_MICRO;
    servo.riseCycle = -1;
    // Anything far from a servo pulse (PWM from analogWrite, a held level) is ignored.
    if (pulseUs < 400 || pulseUs > 2600) return;
    this.advanceServo(servo, cycles);
    servo.lastPulseUs = pulseUs;
    const ratio = (pulseUs - SERVO_MIN_PULSE_US) / (SERVO_MAX_PULSE_US - SERVO_MIN_PULSE_US);
    servo.targetAngle = Math.min(180, Math.max(0, ratio * 180));
  }

  private advanceServo(servo: ServoDevice, cycles: number): void {
    const maxMove = SERVO_DEG_PER_SECOND * (cycles - servo.lastUpdateCycle) / F_CPU;
    servo.lastUpdateCycle = cycles;
    const delta = servo.targetAngle - servo.angle;
    servo.angle = Math.abs(delta) <= maxMove ? servo.targetAngle : servo.angle + Math.sign(delta) * maxMove;
  }

  /** A pulse of at least 10 µs on Trig starts a measure: Echo then stays high 58 µs per centimetre. */
  private onTrigEdge(sensor: UltrasonicDevice, level: boolean, cycles: number): void {
    if (level) {
      sensor.trigRiseCycle = cycles;
      return;
    }
    const rise = sensor.trigRiseCycle;
    sensor.trigRiseCycle = -1;
    if (rise < 0 || sensor.busy || !sensor.powered || sensor.bit < 0) return;
    if (cycles - rise < HCSR04_MIN_TRIGGER_US * CYCLES_PER_MICRO) return;

    const distanceCm = Math.min(400, Math.max(2, sensor.part.props?.distanceCm ?? 100));
    const echoCycles = Math.round(distanceCm * HCSR04_US_PER_CM * CYCLES_PER_MICRO);
    sensor.busy = true;
    this.cpu.addClockEvent(() => {
      this.setEcho(sensor, true);
      this.cpu.addClockEvent(() => {
        sensor.busy = false;
        this.setEcho(sensor, false);
      }, echoCycles);
    }, HCSR04_ECHO_DELAY_US * CYCLES_PER_MICRO);
  }

  private setEcho(sensor: UltrasonicDevice, high: boolean): void {
    sensor.echoHigh = high;
    const mask = 1 << sensor.bit;
    this.echoBits = high ? this.echoBits | mask : this.echoBits & ~mask;
    this.applyElectricalState();
  }

  private buzzerFrequency(buzzer: BuzzerDevice, cycles: number): number {
    if (buzzer.periodCycles <= 0 || buzzer.lastRiseCycle < 0) return 0;
    // Silent once the signal has stopped for more than a period and a half.
    if (cycles - buzzer.lastRiseCycle > buzzer.periodCycles * 1.5) return 0;
    const frequency = F_CPU / buzzer.periodCycles;
    return frequency >= 20 && frequency <= 20_000 ? frequency : 0;
  }

  /** The I2C bus: the program is the master, the displays answer at their address. */
  private attachTwi(): void {
    const { twi, cpu } = this;
    // A byte and its acknowledge bit take 9 clock periods on the bus.
    const byteCycles = () => Math.max(1, Math.round((9 * F_CPU) / twi.sclFrequency));
    twi.eventHandler = {
      start: () => {
        cpu.addClockEvent(() => twi.completeStart(), Math.round(byteCycles() / 9));
      },
      stop: () => {
        this.activeLcd = null;
        cpu.addClockEvent(() => twi.completeStop(), Math.round(byteCycles() / 9));
      },
      connectToSlave: (address) => {
        this.activeLcd = this.lcds.find(lcd => lcd.connected && lcd.address === address) ?? null;
        const ack = this.activeLcd !== null;
        cpu.addClockEvent(() => twi.completeConnect(ack), byteCycles());
      },
      writeByte: (value) => {
        const lcd = this.activeLcd;
        lcd?.model.writeExpander(value);
        cpu.addClockEvent(() => twi.completeWrite(lcd !== null), byteCycles());
      },
      readByte: () => {
        const value = this.activeLcd ? this.activeLcd.model.readExpander() : 0xff;
        cpu.addClockEvent(() => twi.completeRead(value), byteCycles());
      },
    };
  }

  // -------------------------------------------------------------- Snapshot

  /** Adds the time spent in the current electrical state to the running averages. */
  private closeStateInterval(): void {
    const cycles = this.cpu.cycles;
    const elapsed = cycles - this.stateSinceCycle;
    this.stateSinceCycle = cycles;
    if (elapsed <= 0 || !this.current) return;
    this.stateTime.set(this.current, (this.stateTime.get(this.current) ?? 0) + elapsed);
    if (this.drive[PIN_13] === PinDrive.OutputHigh) this.pin13HighCycles += elapsed;
  }

  /**
   * What the workbench shows. Brightness and voltages are averaged over the
   * time elapsed since the previous snapshot: this is how a PWM signal, which
   * only ever alternates between two solved states, dims an LED.
   *
   * `held`: the program is stopped at a line. The few microseconds since the
   * line before say nothing: the workbench shows the present instant.
   */
  snapshot(held = false): CoreSnapshot {
    const cycles = this.cpu.cycles;
    this.closeStateInterval();
    const windowCycles = cycles - this.windowStartCycle;
    const state = this.current;

    if (held && state) {
      this.lastVisuals = this.averageVisuals(this.spreadPresent(), cycles);
      this.lastLedL = this.pin13HighCycles >= 0.1;
    } else if (windowCycles > 0 && state) {
      this.lastVisuals = this.averageVisuals(windowCycles, cycles);
      this.lastLedL = this.pin13HighCycles / windowCycles >= 0.1;
    } else if (state && Object.keys(this.lastVisuals).length === 0) {
      this.stateTime.set(state, 1);
      this.lastVisuals = this.averageVisuals(1, cycles);
    }
    this.windowStartCycle = cycles;
    this.stateTime.clear();
    this.pin13HighCycles = 0;

    for (let pin = 0; pin < PIN_COUNT; pin++) {
      const since = this.floatingSince[pin]!;
      const name = UNO_PIN_NAMES[pin]!;
      const id = `rt:floating-${name}`;
      if (since >= 0 && cycles - since >= FLOATING_WARNING_CYCLES && !this.problems.has(id)) {
        this.problems.set(id, {
          id,
          severity: 'warning',
          source: 'runtime',
          partId: this.unoId,
          pinRef: `${this.unoId}:${name}`,
          message: this.locale === 'fr'
            ? `Entrée en l’air : la broche ${name} est câblée mais aucune source ne fixe son niveau. Elle lit une valeur instable ; ajoutez une résistance de rappel ou utilisez INPUT_PULLUP.`
            : `Floating input: pin ${name} is wired but nothing sets its level. It reads an unstable value; add a pull resistor or use INPUT_PULLUP.`,
        });
      }
    }

    const pinOverload: Record<string, boolean> = {};
    for (const problem of this.problems.values()) {
      if (problem.id.startsWith('rt:pin-overload-')) pinOverload[problem.id.slice('rt:pin-overload-'.length)] = true;
    }

    const recently = (cycle: number) => cycle >= 0 && cycles - cycle < UART_LED_CYCLES;
    return {
      cycles,
      simTimeMs: Math.floor(cycles / CYCLES_PER_MILLI),
      ledL: this.lastLedL,
      ledTX: recently(this.lastTxCycle),
      ledRX: recently(this.lastRxCycle),
      serialBaud: this.usart.txEnable || this.usart.rxEnable ? nominalBaud(this.usart.baudRate) : 0,
      pinVoltages: state?.solve.pinVoltages ?? {},
      pinOverload,
      componentVisuals: this.lastVisuals,
      problems: Array.from(this.problems.values()),
    };
  }

  /**
   * Fills the averages with the present instant alone. A pin whose timer makes a
   * PWM signal counts as high for the part of the time it is. Returns the length
   * of this imaginary window.
   */
  private spreadPresent(): number {
    this.stateTime.clear();
    this.pin13HighCycles = this.drive[PIN_13] === PinDrive.OutputHigh ? 1 : 0;
    // With capacitors each solve is a step in time: the present state is enough.
    const pwm = this.capacitors.length > 0 ? [] : PWM_PINS
      .filter(one => this.drive[one.pin]! >= PinDrive.OutputLow && (this.cpu.data[one.control]! >> one.shift & 3) === 2)
      .map(one => ({ pin: one.pin, duty: Math.min(1, this.cpu.data[one.level]! / 255) }))
      .sort((a, b) => a.duty - b.duty);
    if (pwm.length === 0) {
      this.stateTime.set(this.current!, 1);
      return 1;
    }
    const drives = pwm.map(({ pin }) => this.drive[pin]!);
    const put = (pin: number, drive: number) => {
      this.driveKey += (drive - this.drive[pin]!) * 4 ** pin;
      this.drive[pin] = drive;
    };
    // They all rise together and fall one after the other, the shortest first.
    for (const { pin } of pwm) put(pin, PinDrive.OutputHigh);
    let from = 0;
    for (const { pin, duty } of [...pwm, { pin: -1, duty: 1 }]) {
      if (duty > from) {
        const state = this.presentState();
        this.stateTime.set(state, (this.stateTime.get(state) ?? 0) + duty - from);
        from = duty;
      }
      if (pin >= 0) put(pin, PinDrive.OutputLow);
    }
    pwm.forEach(({ pin }, index) => put(pin, drives[index]!));
    return 1;
  }

  private closeWindow(): void {
    this.closeStateInterval();
    this.stateTime.clear();
    this.windowStartCycle = this.cpu.cycles;
    this.pin13HighCycles = 0;
  }

  /** What the batteries, the multimeters and the resistors show; nothing in a circuit that has only a board. */
  private benchVisuals(windowCycles: number): Record<string, Partial<ComponentRuntimeVisual>> {
    const out: Record<string, Partial<ComponentRuntimeVisual>> = {};
    for (const id of this.problems.keys()) {
      const heated = /^rt:(?:resistor-)?hot-(.+)$/.exec(id)?.[1];
      if (heated) out[heated] = { hot: true };
    }
    if (!this.analog && !this.montage.parts.some(part => part.type === 'battery' || part.type === 'multimeter')) return out;
    const states = [...this.stateTime].map(([{ solve }, time]) => ({ solve, weight: time / windowCycles }));
    const mean = (read: (solve: ElectricalSolveResult) => number) => states.reduce((sum, { solve, weight }) => sum + read(solve) * weight, 0);
    for (const part of this.montage.parts) {
      if (part.type === 'battery') out[part.id] = { currentMa: mean(solve => solve.batteryResults[part.id]?.currentMa ?? 0) };
      else if (part.type === 'resistor') out[part.id] = { ...out[part.id], currentMa: mean(solve => solve.resistorResults[part.id]?.currentMa ?? 0) };
      else if (part.type === 'multimeter') {
        const readings = states.map(({ solve }) => solve.meterResults[part.id]).filter((one): one is MeterReading => !!one);
        const mode = meterMode(part);
        const fault = readings.find(one => one.fault)?.fault;
        const value = fault || readings.length === 0 ? null : mean(solve => solve.meterResults[part.id]?.value ?? 0);
        out[part.id] = {
          meter: { ...meterDisplay({ mode, value, fault }), value },
          ...(mode === 'mA' && value !== null ? { currentMa: Math.abs(value) } : {}),
          ...(mode === 'beep' && value !== null ? { frequency: METER_BEEP_HZ } : {}),
        };
      }
    }
    for (const part of this.analog ? this.montage.parts : []) {
      if (part.type === 'capacitor') out[part.id] = { volts: mean(solve => solve.capacitorResults[part.id]?.volts ?? 0) || 0 };
      else if (states[0]?.solve.analogResults[part.id]) {
        out[part.id] = {
          ...out[part.id],
          currentMa: mean(solve => solve.analogResults[part.id]?.currentMa ?? 0),
          ...(part.type === 'relay-coil' ? { relayOn: this.relaysOn.has(part.id) } : {}),
        };
      }
    }
    const pins = new Set(states.flatMap(({ solve }) => Object.keys(solve.flow)));
    for (const ref of pins) {
      const [id, pin] = ref.split(':') as [string, string];
      const visual = out[id] ??= {};
      (visual.flow ??= {})[pin] = mean(solve => solve.flow[ref] ?? 0);
    }
    return out;
  }

  private averageVisuals(windowCycles: number, cycles: number): Record<string, ComponentRuntimeVisual> {
    const leds: ElectricalSolveResult['ledResults'] = {};
    const rgbs: ElectricalSolveResult['rgbResults'] = {};
    const voltSums = new Map<string, number>();
    const averagedRefs: string[] = [];
    for (const part of this.montage.parts) {
      if (part.type === 'dc-motor') averagedRefs.push(`${part.id}:+`, `${part.id}:-`);
      else if (part.type === 'relay') averagedRefs.push(`${part.id}:IN`);
      else if (part.type === 'seg7') averagedRefs.push(...['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp'].map(s => `${part.id}:${s}`));
    }

    for (const [state, time] of this.stateTime) {
      const weight = time / windowCycles;
      for (const [id, led] of Object.entries(state.solve.ledResults)) {
        const sum = leds[id] ?? (leds[id] = { brightness: 0, currentMa: 0, overCurrent: false, reversed: false });
        sum.brightness += led.brightness * weight;
        sum.currentMa += led.currentMa * weight;
      }
      for (const [id, rgb] of Object.entries(state.solve.rgbResults)) {
        const sum = rgbs[id] ?? (rgbs[id] = { rgb: [0, 0, 0], overCurrent: false, reversed: false });
        for (let channel = 0; channel < 3; channel++) sum.rgb[channel]! += rgb.rgb[channel]! * weight;
        sum.overCurrent ||= rgb.overCurrent;
        sum.reversed ||= rgb.reversed;
      }
      for (const ref of averagedRefs) {
        const node = this.topo.pinToNode.get(ref);
        const volts = node === undefined ? 0 : state.solve.nodeVoltages.get(node) ?? 0;
        voltSums.set(ref, (voltSums.get(ref) ?? 0) + volts * weight);
      }
    }
    for (const [id, led] of Object.entries(leds)) {
      led.overCurrent = this.problems.has(`rt:led-overcurrent-${id}`);
      led.reversed = this.problems.has(`rt:led-reversed-${id}`);
    }
    const averageVolts = (ref: string) => voltSums.get(ref) ?? 0;

    const extras: Record<string, Partial<ComponentRuntimeVisual>> = this.benchVisuals(windowCycles);
    for (const buzzer of this.buzzers) {
      extras[buzzer.part.id] = { frequency: Math.round(this.buzzerFrequency(buzzer, cycles) * 10) / 10 };
    }
    for (const servo of this.servos) {
      this.advanceServo(servo, cycles);
      extras[servo.part.id] = { servoAngle: Math.round(servo.angle * 10) / 10, servoPulseUs: servo.lastPulseUs };
    }
    for (const lcd of this.lcds) {
      if (lcd.connected) extras[lcd.part.id] = { lcd: lcd.model.view() };
    }
    for (const sensor of this.ultrasonics) {
      extras[sensor.part.id] = { echo: sensor.echoHigh };
    }
    for (const part of this.montage.parts) {
      if (part.type === 'dc-motor') {
        const volts = Math.abs(averageVolts(`${part.id}:+`) - averageVolts(`${part.id}:-`));
        extras[part.id] = { ...extras[part.id], motorSpin: volts > 0.5 ? Math.min(1, volts / 5) : 0 };
      } else if (part.type === 'relay') {
        extras[part.id] = { relayOn: averageVolts(`${part.id}:IN`) >= 2.5 };
      } else if (part.type === 'seg7') {
        const commonToGround = this.topo.pinToNode.get(`${part.id}:COM`) === this.topo.pinToNode.get(`${this.unoId}:GND.1`);
        extras[part.id] = {
          segments: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp'].map(s => commonToGround && averageVolts(`${part.id}:${s}`) >= 1.0),
        };
      }
    }

    return buildComponentVisuals(
      { ledResults: leds, rgbResults: rgbs } as ElectricalSolveResult,
      extras,
    );
  }
}

const STANDARD_BAUDS = [300, 1200, 2400, 4800, 9600, 14400, 19200, 28800, 38400, 57600, 74880, 115200, 230400, 250000, 500000, 1000000, 2000000];

/**
 * The chip's divider only approximates the speed the sketch asked for (9600
 * gives 9615): report the standard speed it stands for, as a real monitor shows.
 */
export function nominalBaud(actual: number): number {
  for (const standard of STANDARD_BAUDS) {
    if (Math.abs(actual - standard) <= standard * 0.04) return standard;
  }
  return Math.round(actual);
}
