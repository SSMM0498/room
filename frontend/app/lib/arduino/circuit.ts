import type {
  ArduinoMontage,
  ArduinoPart,
  ArduinoWire,
  ComponentRuntimeVisual,
  LedColor,
  ProblemItem,
} from '~/types/arduino';
import { BEEP_OHMS, batteryOhms, batteryVolts, hasBoard, METER_FUSE_MA, METER_MAX_OHMS, meterMode, type MeterReading, RESISTOR_WATTS } from './bench';
import {
  CAPACITOR_OHMS, DIODE, hasAnalog, isPolarised, MOSFET, NPN, REGULATOR, regulatorVolts, RELAY, ZENER, zenerVolts,
} from './analog';
import { getPartPinWorldPositions, MAX_CODE_BYTES } from './parts';

class DisjointSet {
  private parent: Map<string, string> = new Map();

  find(x: string): string {
    let p = this.parent.get(x);
    if (p === undefined) {
      this.parent.set(x, x);
      return x;
    }
    if (p !== x) {
      p = this.find(p);
      this.parent.set(x, p);
    }
    return p;
  }

  union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) {
      this.parent.set(rb, ra);
    }
  }

  has(x: string): boolean {
    return this.parent.has(x);
  }

  groups(): Map<string, string[]> {
    const map = new Map<string, string[]>();
    for (const key of this.parent.keys()) {
      const root = this.find(key);
      const list = map.get(root);
      if (list) list.push(key);
      else map.set(root, [key]);
    }
    return map;
  }
}

export interface CircuitTopology {
  dsu: DisjointSet;
  /** Maps any pinRef (`uno:13`, `bb1:a12`, `led1:A`) to a numeric node ID. */
  pinToNode: Map<string, number>;
  /** Maps numeric node ID to all pinRefs in that node. */
  nodeToPins: Map<number, string[]>;
  /** Maps a breadboard hole ref (`bb1:b12`) to the component pin ref inserted in it (`led1:A`). */
  holeToPartPin: Map<string, string>;
  /** Maps a component pin ref (`led1:A`) to the breadboard hole ref (`bb1:b12`). */
  partPinToHole: Map<string, string>;
  /** All breadboard holes grouped by internal metal strip (for hover highlight). */
  breadboardStripMap: Map<string, string[]>;
}

/**
 * Returns the internal strip key for a breadboard hole so connected holes highlight together.
 */
function getBreadboardStripKey(bbId: string, holeName: string): string | null {
  if (holeName.startsWith('tp')) return `${bbId}:tp`;
  if (holeName.startsWith('tn')) return `${bbId}:tn`;
  if (holeName.startsWith('bp')) return `${bbId}:bp`;
  if (holeName.startsWith('bn')) return `${bbId}:bn`;
  const m = /^([a-j])(\d+)$/.exec(holeName);
  if (!m) return null;
  const letter = m[1]!;
  const col = m[2]!;
  const half = letter <= 'e' ? 'top' : 'bot';
  return `${bbId}:${half}:${col}`;
}

export function buildCircuitTopology(
  parts: ArduinoPart[],
  wires: ArduinoWire[],
  pressedButtons: Set<string> = new Set(),
): CircuitTopology {
  const dsu = new DisjointSet();
  const holeToPartPin = new Map<string, string>();
  const partPinToHole = new Map<string, string>();
  const breadboardStripMap = new Map<string, string[]>();

  // 1. Register all pins and breadboard strips
  const holeCoordToRef = new Map<string, string>();

  for (const part of parts) {
    const worldPins = getPartPinWorldPositions(part);
    for (const wp of worldPins) {
      dsu.find(wp.ref);
      if (part.type === 'breadboard-400') {
        holeCoordToRef.set(`${wp.wx},${wp.wy}`, wp.ref);
        const stripKey = getBreadboardStripKey(part.id, wp.name);
        if (stripKey) {
          const arr = breadboardStripMap.get(stripKey) ?? [];
          arr.push(wp.ref);
          breadboardStripMap.set(stripKey, arr);
        }
      }
    }
  }

  // Union breadboard internal strips
  for (const holes of breadboardStripMap.values()) {
    for (let i = 1; i < holes.length; i++) {
      dsu.union(holes[0]!, holes[i]!);
    }
  }

  // Union internal Arduino Uno nets (GND pins, A4/SDA, A5/SCL)
  const uno = parts.find(p => p.type === 'arduino-uno');
  if (uno) {
    dsu.union(`${uno.id}:GND.1`, `${uno.id}:GND.2`);
    dsu.union(`${uno.id}:GND.1`, `${uno.id}:GND.3`);
    dsu.union(`${uno.id}:A4`, `${uno.id}:SDA`);
    dsu.union(`${uno.id}:A5`, `${uno.id}:SCL`);
  }

  // 2. Deduce breadboard insertion: component pin on exact hole coordinates
  for (const part of parts) {
    if (part.type === 'arduino-uno' || part.type === 'breadboard-400') continue;
    const worldPins = getPartPinWorldPositions(part);
    for (const wp of worldPins) {
      const holeRef = holeCoordToRef.get(`${wp.wx},${wp.wy}`);
      if (holeRef && !holeToPartPin.has(holeRef)) {
        holeToPartPin.set(holeRef, wp.ref);
        partPinToHole.set(wp.ref, holeRef);
        dsu.union(holeRef, wp.ref);
      }
    }

    // Pushbutton internal connectivity: 1.l<->1.r and 2.l<->2.r; pressed bridges 1<->2
    if (part.type === 'pushbutton') {
      dsu.union(`${part.id}:1.l`, `${part.id}:1.r`);
      dsu.union(`${part.id}:2.l`, `${part.id}:2.r`);
      if (pressedButtons.has(part.id)) {
        dsu.union(`${part.id}:1.l`, `${part.id}:2.l`);
      }
    }
    // Its middle pin is joined to one side or to the other.
    if (part.type === 'switch') dsu.union(`${part.id}:C`, `${part.id}:${Number(part.props?.value ?? 0) >= 0.5 ? '2' : '1'}`);
  }

  // 3. Connect wires
  for (const w of wires) {
    if (dsu.has(w.from) && dsu.has(w.to)) {
      dsu.union(w.from, w.to);
    }
  }

  // 4. Assign numeric node IDs
  const pinToNode = new Map<string, number>();
  const nodeToPins = new Map<number, string[]>();
  let nextId = 1;
  for (const group of dsu.groups().values()) {
    const id = nextId++;
    nodeToPins.set(id, group);
    for (const ref of group) {
      pinToNode.set(ref, id);
    }
  }

  return {
    dsu,
    pinToNode,
    nodeToPins,
    holeToPartPin,
    partPinToHole,
    breadboardStripMap,
  };
}

/**
 * Checks whether a point is already occupied by a wire or inserted component pin
 * (enforcing the "one wire/pin per point" rule).
 */
export function isConnectionPointOccupied(
  pinRef: string,
  parts: ArduinoPart[],
  wires: ArduinoWire[],
  ignoreWireId?: string,
): boolean {
  for (const w of wires) {
    if (ignoreWireId && w.id === ignoreWireId) continue;
    if (w.from === pinRef || w.to === pinRef) return true;
  }
  const topo = buildCircuitTopology(parts, []);
  if (topo.holeToPartPin.has(pinRef)) return true;
  if (topo.partPinToHole.has(pinRef)) return true;
  return false;
}

/**
 * Returns per-pin placement validity for visual snap previews during drag/drop.
 */
export function getPartPinPlacementPreview(
  candidate: ArduinoPart,
  allParts: ArduinoPart[],
  wires: ArduinoWire[],
): Array<{ ref: string; wx: number; wy: number; status: 'free-hole' | 'occupied' | 'off-board' }> {
  const candidatePins = getPartPinWorldPositions(candidate);
  if (candidate.type === 'arduino-uno' || candidate.type === 'breadboard-400') {
    return candidatePins.map(p => ({ ref: p.ref, wx: p.wx, wy: p.wy, status: 'off-board' }));
  }

  const breadboards = allParts.filter(p => p.type === 'breadboard-400');
  const holeSet = new Map<string, string>();
  for (const bb of breadboards) {
    for (const wp of getPartPinWorldPositions(bb)) {
      holeSet.set(`${wp.wx},${wp.wy}`, wp.ref);
    }
  }

  const occupiedHoles = new Set<string>();
  for (const w of wires) {
    occupiedHoles.add(w.from);
    occupiedHoles.add(w.to);
  }
  for (const other of allParts) {
    if (other.id === candidate.id || other.type === 'arduino-uno' || other.type === 'breadboard-400') continue;
    for (const wp of getPartPinWorldPositions(other)) {
      const holeRef = holeSet.get(`${wp.wx},${wp.wy}`);
      if (holeRef) occupiedHoles.add(holeRef);
    }
  }

  const onHoles = candidatePins.map(cp => holeSet.get(`${cp.wx},${cp.wy}`));
  const anyOnBoard = onHoles.some(Boolean);
  const allOnBoard = onHoles.every(Boolean);

  return candidatePins.map((cp, idx) => {
    const holeRef = onHoles[idx];
    if (!holeRef) {
      return { ref: cp.ref, wx: cp.wx, wy: cp.wy, status: anyOnBoard && !allOnBoard ? 'occupied' : 'off-board' };
    }
    const isOccupied = occupiedHoles.has(holeRef) || (anyOnBoard && !allOnBoard);
    return { ref: cp.ref, wx: cp.wx, wy: cp.wy, status: isOccupied ? 'occupied' : 'free-hole' };
  });
}

/**
 * Validates whether a part's pins all land on free breadboard holes if any of them touch the breadboard.
 * Returns true if either ALL pins land on free holes OR NO pins touch a breadboard hole (off-board placement).
 */
export function canPlacePartAt(
  candidate: ArduinoPart,
  allParts: ArduinoPart[],
  wires: ArduinoWire[],
): { valid: boolean; snappedToBreadboard: boolean } {
  if (candidate.type === 'arduino-uno' || candidate.type === 'breadboard-400') {
    return { valid: true, snappedToBreadboard: false };
  }

  const breadboards = allParts.filter(p => p.type === 'breadboard-400');
  const holeSet = new Map<string, string>();
  for (const bb of breadboards) {
    for (const wp of getPartPinWorldPositions(bb)) {
      holeSet.set(`${wp.wx},${wp.wy}`, wp.ref);
    }
  }

  const occupiedHoles = new Set<string>();
  for (const w of wires) {
    occupiedHoles.add(w.from);
    occupiedHoles.add(w.to);
  }
  for (const other of allParts) {
    if (other.id === candidate.id || other.type === 'arduino-uno' || other.type === 'breadboard-400') continue;
    for (const wp of getPartPinWorldPositions(other)) {
      const holeRef = holeSet.get(`${wp.wx},${wp.wy}`);
      if (holeRef) occupiedHoles.add(holeRef);
    }
  }

  const candidatePins = getPartPinWorldPositions(candidate);
  let onHoleCount = 0;
  let freeHoleCount = 0;
  for (const cp of candidatePins) {
    const holeRef = holeSet.get(`${cp.wx},${cp.wy}`);
    if (holeRef) {
      onHoleCount++;
      if (!occupiedHoles.has(holeRef)) freeHoleCount++;
    }
  }

  if (onHoleCount === 0) {
    return { valid: true, snappedToBreadboard: false };
  }
  if (onHoleCount === candidatePins.length && freeHoleCount === candidatePins.length) {
    return { valid: true, snappedToBreadboard: true };
  }
  return { valid: false, snappedToBreadboard: false };
}

/**
 * Pre-launch checks matching the Phase 1 specification table.
 */
export function runPreLaunchChecks(
  montage: ArduinoMontage,
  locale: 'fr' | 'en',
): ProblemItem[] {
  const problems: ProblemItem[] = [];
  const topo = buildCircuitTopology(montage.parts, montage.wires);
  const uno = montage.parts.find(p => p.type === 'arduino-uno');

  // 1. Code empty or > 100 KB (blocking)
  const codeText = montage.code.text ?? '';
  const codeBytes = new TextEncoder().encode(codeText).length;
  if (!hasBoard(montage)) {
    // Nothing to program: only the circuit counts.
    if (!montage.parts.some(part => part.type === 'battery' || part.type === 'multimeter')) {
      problems.push({
        id: 'pre:no-source',
        severity: 'error',
        source: 'prelaunch',
        message: locale === 'fr'
          ? 'Rien n’alimente ce circuit : ajoutez une pile ou une carte Arduino.'
          : 'Nothing powers this circuit: add a battery or an Arduino board.',
      });
    }
  } else if (!codeText.trim()) {
    problems.push({
      id: 'pre:empty-code',
      severity: 'error',
      source: 'prelaunch',
      message: locale === 'fr'
        ? 'Le programme est vide. Écrivez setup() et loop() avant de lancer.'
        : 'The program is empty. Write setup() and loop() before launching.',
    });
  } else if (codeBytes > MAX_CODE_BYTES) {
    problems.push({
      id: 'pre:code-too-big',
      severity: 'error',
      source: 'prelaunch',
      message: locale === 'fr'
        ? `Le programme dépasse la limite de 100 Ko (${(codeBytes / 1024).toFixed(1)} Ko).`
        : `Program exceeds the 100 KB limit (${(codeBytes / 1024).toFixed(1)} KB).`,
    });
  }

  // 2. 5V / 3.3V and GND shorted directly (blocking)
  if (uno) {
    const node5V = topo.pinToNode.get(`${uno.id}:5V`);
    const node33V = topo.pinToNode.get(`${uno.id}:3.3V`);
    const nodeGND = topo.pinToNode.get(`${uno.id}:GND.1`);
    if (node5V !== undefined && nodeGND !== undefined && node5V === nodeGND) {
      problems.push({
        id: 'pre:short-5v-gnd',
        severity: 'error',
        source: 'prelaunch',
        partId: uno.id,
        pinRef: `${uno.id}:5V`,
        message: locale === 'fr'
          ? 'Court-circuit détecté : le 5 V et GND sont reliés directement.'
          : 'Short circuit detected: 5V and GND are connected directly.',
      });
    }
    if (node33V !== undefined && nodeGND !== undefined && node33V === nodeGND) {
      problems.push({
        id: 'pre:short-33v-gnd',
        severity: 'error',
        source: 'prelaunch',
        partId: uno.id,
        pinRef: `${uno.id}:3.3V`,
        message: locale === 'fr'
          ? 'Court-circuit détecté : le 3,3 V et GND sont reliés directement.'
          : 'Short circuit detected: 3.3V and GND are connected directly.',
      });
    }
  }

  for (const part of montage.parts) {
    if (part.type !== 'battery') continue;
    const plus = topo.pinToNode.get(`${part.id}:+`);
    if (plus === undefined || plus !== topo.pinToNode.get(`${part.id}:-`)) continue;
    problems.push({
      id: `pre:short-${part.id}`,
      severity: 'error',
      source: 'prelaunch',
      partId: part.id,
      pinRef: `${part.id}:+`,
      message: locale === 'fr'
        ? `Court-circuit détecté : le + et le − de ${part.id} sont reliés directement.`
        : `Short circuit detected: + and − of ${part.id} are connected directly.`,
    });
  }

  // Helper: check if a pin is connected to anything other than itself (and its breadboard strip)
  const isPinConnected = (part: ArduinoPart, pinName: string): boolean => {
    const ref = `${part.id}:${pinName}`;
    const node = topo.pinToNode.get(ref);
    if (node === undefined) return false;
    const members = topo.nodeToPins.get(node) ?? [];
    // Connected if any member belongs to another part (excluding breadboard holes alone) or a wire touches it
    for (const m of members) {
      const mPartId = m.split(':')[0];
      if (mPartId !== part.id && !mPartId?.startsWith('bb')) return true;
      if (montage.wires.some(w => w.from === m || w.to === m)) return true;
    }
    // Also check if another non-breadboard component shares the same breadboard strip
    return members.some((m) => {
      const mPartId = m.split(':')[0] ?? '';
      const other = montage.parts.find(p => p.id === mPartId);
      return other && other.id !== part.id && other.type !== 'breadboard-400';
    });
  };

  // 3. Unconnected component pins & unpowered active components (warnings)
  const lcdAddresses = new Map<string, string[]>();

  for (const part of montage.parts) {
    if (part.type === 'arduino-uno' || part.type === 'breadboard-400') continue;
    const pins = getPartPinWorldPositions(part);
    let disconnectedPins = pins.filter(p => !isPinConnected(part, p.name));
    // One side of a switch is often left alone.
    // A multimeter waits on the table until it is used.
    if (part.type === 'multimeter' && disconnectedPins.length === pins.length) disconnectedPins = [];
    // A relay is often used by one side of its contact, or tried with nothing on it.
    if (part.type === 'relay-coil') disconnectedPins = disconnectedPins.filter(p => p.name.startsWith('A'));
    if (part.type === 'switch' && disconnectedPins.length === 1 && disconnectedPins[0]!.name !== 'C') disconnectedPins = [];

    if (disconnectedPins.length > 0) {
      problems.push({
        id: `pre:floating-${part.id}`,
        severity: 'warning',
        source: 'prelaunch',
        partId: part.id,
        message: locale === 'fr'
          ? `Patte(s) non reliée(s) sur ${part.id} (${disconnectedPins.map(p => p.name).join(', ')}).`
          : `Unconnected pin(s) on ${part.id} (${disconnectedPins.map(p => p.name).join(', ')}).`,
      });
    }

    if (part.type === 'servo' || part.type === 'tmp36' || part.type === 'hc-sr04' || part.type === 'lcd-1602-i2c') {
      const vccPin = part.type === 'servo' ? 'V+' : part.type === 'tmp36' ? '+Vs' : 'VCC';
      const hasVcc = isPinConnected(part, vccPin);
      const hasGnd = isPinConnected(part, 'GND');
      if (!hasVcc || !hasGnd) {
        problems.push({
          id: `pre:unpowered-${part.id}`,
          severity: 'warning',
          source: 'prelaunch',
          partId: part.id,
          message: locale === 'fr'
            ? `${part.id} (${part.type}) n’est pas alimenté (${vccPin} ou GND manquant).`
            : `${part.id} (${part.type}) is missing power (${vccPin} or GND).`,
        });
      }
    }

    if (part.type === 'lcd-1602-i2c') {
      const addr = (part.props?.address || '0x27').toLowerCase();
      const list = lcdAddresses.get(addr) ?? [];
      list.push(part.id);
      lcdAddresses.set(addr, list);
    }
  }

  // 4. Two LCDs at same I2C address (warning)
  for (const [addr, ids] of lcdAddresses.entries()) {
    if (ids.length > 1) {
      problems.push({
        id: `pre:dup-i2c-${addr}`,
        severity: 'warning',
        source: 'prelaunch',
        partId: ids[1],
        message: locale === 'fr'
          ? `Conflit I2C : plusieurs écrans LCD partagent l’adresse ${addr} (${ids.join(', ')}).`
          : `I2C conflict: multiple LCD displays share address ${addr} (${ids.join(', ')}).`,
      });
    }
  }

  // 5. Components on pins 0 or 1 when Serial is used (warning)
  const usesSerial = hasBoard(montage) && /\bSerial\s*\./.test(codeText);
  if (usesSerial && uno) {
    const rxUsed = montage.wires.some(w => w.from === `${uno.id}:0` || w.to === `${uno.id}:0`);
    const txUsed = montage.wires.some(w => w.from === `${uno.id}:1` || w.to === `${uno.id}:1`);
    if (rxUsed || txUsed) {
      problems.push({
        id: 'pre:serial-pins',
        severity: 'warning',
        source: 'prelaunch',
        partId: uno.id,
        message: locale === 'fr'
          ? 'Broches 0 ou 1 câblées alors que le programme utilise Serial (liaison série).'
          : 'Pins 0 or 1 are wired while the program uses Serial.',
      });
    }
  }

  return problems;
}

export interface UnoPinDriveState {
  mode: 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP';
  /** 0 or 1 for digital, or 0..1 PWM duty cycle */
  value: number;
}

export interface ElectricalSolveResult {
  nodeVoltages: Map<number, number>;
  pinVoltages: Record<string, number>;
  pinOverload: Record<string, boolean>;
  ledResults: Record<string, { brightness: number; currentMa: number; overCurrent: boolean; reversed: boolean }>;
  rgbResults: Record<string, { rgb: [number, number, number]; overCurrent: boolean; reversed: boolean }>;
  /** What each multimeter reads. */
  meterResults: Record<string, MeterReading>;
  /** Current out of each battery. */
  batteryResults: Record<string, { currentMa: number }>;
  resistorResults: Record<string, { currentMa: number; watts: number }>;
  /** Current through each diode, transistor and regulator (its main path), and what it heats. */
  analogResults: Record<string, { currentMa: number; watts: number }>;
  /** Current into the + pin of each capacitor, and the voltage across it. */
  capacitorResults: Record<string, { amps: number; volts: number }>;
  /** Voltage across the coil of each relay. */
  coilResults: Record<string, { volts: number }>;
  /** With a battery, the current each pin gives to the wires it touches, in mA. Empty otherwise. */
  flow: Record<string, number>;
  warnings: ProblemItem[];
  floatingInputNodes: Set<number>;
}

/** A multimeter: what it takes to measure a voltage, what it adds to measure a current, and how it looks for a resistance. */
const METER_VOLT_OHMS = 10_000_000;
const METER_AMP_OHMS = 1;
/** Too low to light an LED. */
const METER_TEST_VOLTS = 0.9;
const METER_TEST_OHMS = 10_000;
/** A small motor that turns, in a circuit with a battery. */
const MOTOR_OHMS = 40;

const LED_VF: Record<LedColor, number> = {
  red: 2.0,
  yellow: 2.0,
  green: 2.1,
  blue: 3.0,
};

function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  if (n === 0) return [];
  const M = A.map((row, i) => [...row, b[i]!]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col]![col]!);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(M[r]![col]!);
      if (val > maxVal) {
        maxVal = val;
        pivotRow = r;
      }
    }
    if (pivotRow !== col) {
      const tmp = M[col]!;
      M[col] = M[pivotRow]!;
      M[pivotRow] = tmp;
    }
    const diag = M[col]![col]!;
    if (Math.abs(diag) < 1e-12) continue;

    for (let r = col + 1; r < n; r++) {
      const factor = M[r]![col]! / diag;
      if (factor === 0) continue;
      for (let c = col; c <= n; c++) {
        M[r]![c] = M[r]![c]! - factor * M[col]![c]!;
      }
    }
  }

  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i]![n]!;
    for (let c = i + 1; c < n; c++) {
      sum -= M[i]![c]! * x[c]!;
    }
    const diag = M[i]![i]!;
    x[i] = Math.abs(diag) < 1e-12 ? 0 : sum / diag;
  }
  return x;
}

/** What the time has made of the circuit, kept by the simulation between two calculations. */
export interface CircuitMemory {
  /** Voltage held by each capacitor. One that is not there is left out of the circuit. */
  capacitors: Map<string, number>;
  /** How far the capacitors are moved, in seconds over farads, by part: 0 for the instant itself. */
  step: (part: ArduinoPart) => number;
  /** The relays whose coil holds the contact. */
  relaysOn: Set<string>;
}

/** A voltage source a simulated component adds to the circuit (e.g. the Echo output of an HC-SR04). */
export interface ExtraSource {
  /** Pin the source drives, e.g. `us1:Echo`. */
  ref: string;
  voltage: number;
  /** Output resistance in ohms. */
  ohms: number;
}

/**
 * Computes DC steady-state voltages across all electrical nodes using nodal analysis
 * with piecewise-linear diode iteration for LEDs and RGB LEDs.
 *
 * Only the nodes an element is attached to enter the linear system: the unused
 * rows of a breadboard would otherwise make it several times larger.
 */
export function solveCircuitDC(
  parts: ArduinoPart[],
  topo: CircuitTopology,
  unoPinStates: Record<string, UnoPinDriveState>,
  locale: 'fr' | 'en',
  extraSources: ExtraSource[] = [],
  /** A multimeter measuring a resistance that puts nothing in the circuit: what is there without it. */
  passiveMeter: string | null = null,
  memory: CircuitMemory | null = null,
): ElectricalSolveResult {
  const nodeIndex = new Map<number, number>();
  const nodeIds: number[] = [];
  /** Index of a node in the linear system, added on first use. */
  const indexOf = (node: number): number => {
    let idx = nodeIndex.get(node);
    if (idx === undefined) {
      idx = nodeIds.length;
      nodeIds.push(node);
      nodeIndex.set(node, idx);
    }
    return idx;
  };

  const uno = parts.find(p => p.type === 'arduino-uno');
  const batteries = parts.filter(p => p.type === 'battery');
  const meters = parts.filter(p => p.type === 'multimeter');
  /** What leaks everywhere must be nothing beside a multimeter, or a point left in the air would read wrong. */
  const analog = hasAnalog(parts);
  const measured = batteries.length > 0 || meters.length > 0 || analog;

  // Identify nodes reachable from at least one voltage source (to detect floating nodes)
  const poweredSeeds = new Set<number>();

  interface SourceSpec { nodeIdx: number; voltage: number; conductance: number; label?: string }
  const sources: SourceSpec[] = [];

  const addSourceAt = (ref: string, voltage: number, rInternal: number, label?: string) => {
    const n = topo.pinToNode.get(ref);
    if (n === undefined) return;
    poweredSeeds.add(n);
    sources.push({ nodeIdx: indexOf(n), voltage, conductance: 1 / rInternal, label });
  };

  if (uno) {
    addSourceAt(`${uno.id}:5V`, 5.0, 0.05);
    addSourceAt(`${uno.id}:3.3V`, 3.3, 0.05);
    addSourceAt(`${uno.id}:GND.1`, 0.0, 0.01);

    for (const [pinName, st] of Object.entries(unoPinStates)) {
      if (st.mode === 'OUTPUT') {
        addSourceAt(`${uno.id}:${pinName}`, st.value >= 0.5 ? 5.0 : 0.0, 25, pinName);
      } else if (st.mode === 'INPUT_PULLUP') {
        addSourceAt(`${uno.id}:${pinName}`, 5.0, 35_000, pinName);
      }
    }
  }

  // Linear resistors
  interface ResistorSpec { i: number; j: number; g: number; a: string; b: string; partId?: string }
  const resistors: ResistorSpec[] = [];
  const addResistor = (refA: string, refB: string, ohms: number, partId?: string) => {
    const nA = topo.pinToNode.get(refA);
    const nB = topo.pinToNode.get(refB);
    if (nA === undefined || nB === undefined || nA === nB) return;
    const r = Math.max(0.5, ohms);
    resistors.push({ i: indexOf(nA), j: indexOf(nB), g: 1 / r, a: refA, b: refB, partId });
  };

  // Voltages held between two points, wherever they are: batteries, and a multimeter that looks for a resistance
  interface LinkSpec { id: string; i: number; j: number; voltage: number; g: number; a: string; b: string }
  const links: LinkSpec[] = [];
  const nodeOf = (part: ArduinoPart, pin: string) => topo.pinToNode.get(`${part.id}:${pin}`);
  const addLink = (part: ArduinoPart, plus: string, minus: string, voltage: number, ohms: number) => {
    const a = nodeOf(part, plus);
    const b = nodeOf(part, minus);
    if (a === undefined || b === undefined || a === b) return;
    links.push({ id: part.id, i: indexOf(a), j: indexOf(b), voltage, g: 1 / ohms, a: `${part.id}:${plus}`, b: `${part.id}:${minus}` });
  };
  for (const battery of batteries) {
    addLink(battery, '+', '-', batteryVolts(battery), batteryOhms(battery));
    for (const pin of ['+', '-']) poweredSeeds.add(nodeOf(battery, pin)!);
  }
  for (const meter of meters) {
    const mode = meterMode(meter);
    if (mode === 'V') addLink(meter, 'V', 'COM', 0, METER_VOLT_OHMS);
    else if (mode === 'mA') addLink(meter, 'V', 'COM', 0, METER_AMP_OHMS);
    else addLink(meter, 'V', 'COM', passiveMeter === meter.id ? 0 : METER_TEST_VOLTS, METER_TEST_OHMS);
  }

  for (const part of parts) {
    if (part.type === 'capacitor') {
      const held = memory?.capacitors.get(part.id);
      if (held !== undefined) addLink(part, '+', '-', held, CAPACITOR_OHMS + memory!.step(part));
    } else if (part.type === 'relay-coil') {
      addResistor(`${part.id}:A1`, `${part.id}:A2`, RELAY.coilOhms);
      addLink(part, 'COM', memory?.relaysOn.has(part.id) ? 'NO' : 'NC', 0, RELAY.contactOhms);
    } else if (part.type === 'regulator') {
      addResistor(`${part.id}:IN`, `${part.id}:GND`, REGULATOR.idleOhms);
    }
  }

  for (const part of parts) {
    if (part.type === 'resistor') {
      addResistor(`${part.id}:1`, `${part.id}:2`, part.props?.ohms ?? 220, part.id);
    } else if (part.type === 'potentiometer') {
      // Two resistors in series whose sum is constant; the wiper is their common point.
      const total = Math.max(10, part.props?.ohms ?? 10_000);
      const val = Math.min(1, Math.max(0, part.props?.value ?? 0.5));
      addResistor(`${part.id}:GND`, `${part.id}:SIG`, total * val);
      addResistor(`${part.id}:SIG`, `${part.id}:VCC`, total * (1 - val));
    } else if (part.type === 'photoresistor') {
      const light = Math.min(100, Math.max(0, part.props?.light ?? 50));
      // 1 MOhm in dark -> 1 kOhm in full light
      const rLdr = 1000 * Math.pow(1000, 1 - light / 100);
      addResistor(`${part.id}:1`, `${part.id}:2`, rLdr);
    } else if (part.type === 'buzzer') {
      addResistor(`${part.id}:+`, `${part.id}:-`, 10_000);
    } else if (part.type === 'dc-motor' && measured) {
      addResistor(`${part.id}:+`, `${part.id}:-`, MOTOR_OHMS);
    } else if (part.type === 'lcd-1602-i2c') {
      // The I2C backpack carries the bus pull-ups.
      addResistor(`${part.id}:SDA`, `${part.id}:VCC`, 4700);
      addResistor(`${part.id}:SCL`, `${part.id}:VCC`, 4700);
    }
  }

  // TMP36 voltage sources (check power first in first pass or topology)
  const isComponentPowered = (part: ArduinoPart, vccPin: string, gndPin: string): { powered: boolean; reversed: boolean } => {
    const nVcc = topo.pinToNode.get(`${part.id}:${vccPin}`);
    const nGnd = topo.pinToNode.get(`${part.id}:${gndPin}`);
    if (nVcc === undefined || nGnd === undefined || !uno) return { powered: false, reversed: false };
    const n5v = topo.pinToNode.get(`${uno.id}:5V`);
    const n33 = topo.pinToNode.get(`${uno.id}:3.3V`);
    const nG = topo.pinToNode.get(`${uno.id}:GND.1`);
    if ((nVcc === nG && (nGnd === n5v || nGnd === n33))) {
      return { powered: false, reversed: true };
    }
    return {
      powered: (nVcc === n5v || nVcc === n33) && nGnd === nG,
      reversed: false,
    };
  };

  for (const part of parts) {
    if (part.type === 'tmp36') {
      const { powered } = isComponentPowered(part, '+Vs', 'GND');
      if (powered) {
        const tempC = Math.min(125, Math.max(-40, part.props?.tempC ?? 25));
        const vOut = Math.max(0.1, 0.5 + 0.01 * tempC);
        addSourceAt(`${part.id}:Vout`, vOut, 50);
      }
    }
  }

  for (const src of extraSources) {
    addSourceAt(src.ref, src.voltage, Math.max(0.5, src.ohms));
  }

  // Collect diodes (LEDs & RGB LEDs)
  interface DiodeSpec {
    id: string;
    channel?: 'r' | 'g' | 'b';
    anodeIdx: number;
    cathodeIdx: number;
    vf: number;
    conducting: boolean;
    /** Not an LED: a diode, a Zener diode one way or the other, the diode inside a MOSFET. */
    kind?: 'diode' | 'zener' | 'body';
    ohms?: number;
    a?: string;
    b?: string;
  }
  const diodes: DiodeSpec[] = [];
  const addDiode = (part: ArduinoPart, from: string, to: string, vf: number, ohms: number, kind: DiodeSpec['kind']) => {
    const a = nodeOf(part, from);
    const b = nodeOf(part, to);
    if (a === undefined || b === undefined || a === b) return;
    diodes.push({ id: part.id, anodeIdx: indexOf(a), cathodeIdx: indexOf(b), vf, ohms, kind, conducting: false, a: `${part.id}:${from}`, b: `${part.id}:${to}` });
  };

  /**
   * Transistors and regulators. Each works in one of a few ways, linear in
   * itself; the right one is looked for like the state of a diode.
   *   - transistor: `off`; `partly`, its current set by its base or its gate;
   *     `on`, closed like a switch; `base`, an NPN whose collector gives nothing;
   *   - regulator: `off`; `on`, its output held; `partly`, not enough at its input.
   */
  interface ActiveSpec { part: ArduinoPart; mode: 'off' | 'partly' | 'on' | 'base'; ctl: number; ref: number; out: number }
  const actives: ActiveSpec[] = [];
  const addActive = (part: ArduinoPart, ctl: string, ref: string, out: string) => {
    const nodes = [ctl, ref, out].map(pin => nodeOf(part, pin));
    if (nodes.some(node => node === undefined)) return;
    actives.push({ part, mode: 'off', ctl: indexOf(nodes[0]!), ref: indexOf(nodes[1]!), out: indexOf(nodes[2]!) });
  };

  for (const part of parts) {
    if (part.type === 'diode') addDiode(part, 'A', 'K', DIODE.vf, DIODE.ohms, 'diode');
    else if (part.type === 'zener') {
      addDiode(part, 'A', 'K', DIODE.vf, DIODE.ohms, 'diode');
      addDiode(part, 'K', 'A', zenerVolts(part), ZENER.ohms, 'zener');
    } else if (part.type === 'npn') addActive(part, 'B', 'E', 'C');
    else if (part.type === 'mosfet') {
      addActive(part, 'G', 'S', 'D');
      addDiode(part, 'S', 'D', DIODE.vf, 0.05, 'body');
    } else if (part.type === 'regulator') addActive(part, 'IN', 'GND', 'OUT');
    else if (part.type === 'led') {
      const nA = topo.pinToNode.get(`${part.id}:A`);
      const nC = topo.pinToNode.get(`${part.id}:C`);
      if (nA !== undefined && nC !== undefined && nA !== nC) {
        const color = (part.props?.color as LedColor) || 'red';
        diodes.push({
          id: part.id,
          anodeIdx: indexOf(nA),
          cathodeIdx: indexOf(nC),
          vf: LED_VF[color] ?? 2.0,
          conducting: true,
        });
      }
    } else if (part.type === 'led-rgb') {
      const isAnode = part.props?.common === 'anode';
      const nCom = topo.pinToNode.get(`${part.id}:COM`);
      if (nCom !== undefined) {
        const comIdx = indexOf(nCom);
        const channels: Array<{ pin: string; ch: 'r' | 'g' | 'b'; vf: number }> = [
          { pin: 'R', ch: 'r', vf: LED_VF.red },
          { pin: 'G', ch: 'g', vf: LED_VF.green },
          { pin: 'B', ch: 'b', vf: LED_VF.blue },
        ];
        for (const c of channels) {
          const nPin = topo.pinToNode.get(`${part.id}:${c.pin}`);
          if (nPin !== undefined && nPin !== nCom) {
            const pinIdx = indexOf(nPin);
            diodes.push({
              id: part.id,
              channel: c.ch,
              anodeIdx: isAnode ? comIdx : pinIdx,
              cathodeIdx: isAnode ? pinIdx : comIdx,
              vf: c.vf,
              conducting: true,
            });
          }
        }
      }
    }
  }

  // Iterative piecewise diode solver
  const N = nodeIds.length;
  let V = new Array<number>(N).fill(0);
  const RD = 20; // LED dynamic on-resistance in Ohms
  const G_LEAK = measured ? 1e-10 : 1e-7; // weak path to 0V prevents singular matrix on floating nodes

  const tries = analog ? 200 : measured ? 24 : 6;
  for (let iter = 0; iter < tries; iter++) {
    const G: number[][] = Array.from({ length: N }, () => new Array<number>(N).fill(0));
    const I = new Array<number>(N).fill(0);

    for (let k = 0; k < N; k++) {
      G[k]![k] = G_LEAK;
    }

    for (const s of sources) {
      G[s.nodeIdx]![s.nodeIdx]! += s.conductance;
      I[s.nodeIdx]! += s.voltage * s.conductance;
    }

    for (const r of resistors) {
      G[r.i]![r.i]! += r.g;
      G[r.j]![r.j]! += r.g;
      G[r.i]![r.j]! -= r.g;
      G[r.j]![r.i]! -= r.g;
    }

    for (const l of links) {
      G[l.i]![l.i]! += l.g;
      G[l.j]![l.j]! += l.g;
      G[l.i]![l.j]! -= l.g;
      G[l.j]![l.i]! -= l.g;
      I[l.i]! += l.voltage * l.g;
      I[l.j]! -= l.voltage * l.g;
    }

    for (const d of diodes) {
      if (d.conducting) {
        const g = 1 / (d.ohms ?? RD);
        G[d.anodeIdx]![d.anodeIdx]! += g;
        G[d.cathodeIdx]![d.cathodeIdx]! += g;
        G[d.anodeIdx]![d.cathodeIdx]! -= g;
        G[d.cathodeIdx]![d.anodeIdx]! -= g;
        // A conducting LED is its threshold voltage in series with RD: the
        // current from anode to cathode is g * (Va - Vc - vf).
        I[d.anodeIdx]! += d.vf * g;
        I[d.cathodeIdx]! -= d.vf * g;
      } else {
        const g = d.kind ? 1e-9 : 1e-7;
        G[d.anodeIdx]![d.anodeIdx]! += g;
        G[d.cathodeIdx]![d.cathodeIdx]! += g;
        G[d.anodeIdx]![d.cathodeIdx]! -= g;
        G[d.cathodeIdx]![d.anodeIdx]! -= g;
      }
    }

    // A current `g × (V[p] − V[m] − at)` from one point to another
    const current = (from: number, to: number, g: number, p: number, m: number, at: number) => {
      G[from]![p]! += g;
      G[from]![m]! -= g;
      G[to]![p]! -= g;
      G[to]![m]! += g;
      I[from]! += g * at;
      I[to]! -= g * at;
    };
    for (const { part, mode, ctl, ref, out } of actives) {
      if (mode === 'off') continue;
      if (part.type === 'npn') {
        current(ctl, ref, 1 / NPN.baseOhms, ctl, ref, NPN.vbe);
        if (mode === 'partly') current(out, ref, NPN.gain / NPN.baseOhms, ctl, ref, NPN.vbe);
        else if (mode === 'on') current(out, ref, 1 / NPN.satOhms, out, ref, NPN.vceSat);
      } else if (part.type === 'mosfet') {
        if (mode === 'partly') current(out, ref, MOSFET.siemens, ctl, ref, MOSFET.vth);
        else current(out, ref, 1 / MOSFET.onOhms, out, ref, 0);
      } else if (mode === 'on') current(ctl, out, 1 / REGULATOR.outOhms, ref, out, -regulatorVolts(part));
      else current(ctl, out, 1 / REGULATOR.dropOhms, ctl, out, REGULATOR.dropout);
    }

    V = solveLinearSystem(G, I);

    // Once in a while the changes chase one another: they are then made one at a time.
    const single = iter >= 12;
    let changed = false;
    for (const active of actives) {
      if (single && changed) break;
      const next = nextMode(active, V);
      if (next !== active.mode) {
        active.mode = next;
        changed = true;
      }
    }
    for (const d of diodes) {
      const vd = V[d.anodeIdx]! - V[d.cathodeIdx]!;
      const shouldConduct = vd > d.vf;
      if (shouldConduct !== d.conducting && !(single && changed)) {
        d.conducting = shouldConduct;
        changed = true;
      }
    }
    if (!changed) break;
  }

  // BFS from the sources across resistors and LEDs to find the floating nodes. An
  // LED counts even when it does not conduct: a pin that only sees an LED towards
  // GND is idle, not left in the air.
  const reachable = new Set<number>(poweredSeeds);
  const adj = new Map<number, number[]>();
  const linkNodes = (a: number, b: number) => {
    const la = adj.get(a) ?? [];
    la.push(b);
    adj.set(a, la);
    const lb = adj.get(b) ?? [];
    lb.push(a);
    adj.set(b, lb);
  };
  for (const r of resistors) {
    linkNodes(nodeIds[r.i]!, nodeIds[r.j]!);
  }
  for (const l of links) linkNodes(nodeIds[l.i]!, nodeIds[l.j]!);
  for (const d of diodes) {
    linkNodes(nodeIds[d.anodeIdx]!, nodeIds[d.cathodeIdx]!);
  }
  for (const active of actives) {
    linkNodes(nodeIds[active.out]!, nodeIds[active.ref]!);
    // Nothing goes from the gate of a MOSFET to the rest.
    if (active.part.type !== 'mosfet') linkNodes(nodeIds[active.ctl]!, nodeIds[active.ref]!);
  }
  const queue = Array.from(poweredSeeds);
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const nxt of adj.get(cur) ?? []) {
      if (!reachable.has(nxt)) {
        reachable.add(nxt);
        queue.push(nxt);
      }
    }
  }

  const floatingInputNodes = new Set<number>();
  for (const id of topo.nodeToPins.keys()) {
    if (!reachable.has(id)) floatingInputNodes.add(id);
  }

  const nodeVoltages = new Map<number, number>();
  nodeIds.forEach((id, i) => nodeVoltages.set(id, V[i]!));

  const pinVoltages: Record<string, number> = {};
  const pinOverload: Record<string, boolean> = {};
  const warnings: ProblemItem[] = [];

  if (uno) {
    for (const [pinName, st] of Object.entries(unoPinStates)) {
      const n = topo.pinToNode.get(`${uno.id}:${pinName}`);
      if (n !== undefined) {
        const v = nodeVoltages.get(n) ?? 0;
        pinVoltages[pinName] = v;
        if (st.mode === 'OUTPUT') {
          const target = st.value >= 0.5 ? 5.0 : 0.0;
          const currentMa = Math.abs(target - v) / 25 * 1000;
          if (currentMa > 40) {
            pinOverload[pinName] = true;
            warnings.push({
              id: `rt:pin-overload-${pinName}`,
              severity: 'warning',
              source: 'runtime',
              partId: uno.id,
              pinRef: `${uno.id}:${pinName}`,
              message: locale === 'fr'
                ? `Broche ${pinName} en surcharge (${currentMa.toFixed(0)} mA > 40 mA max).`
                : `Pin ${pinName} overloaded (${currentMa.toFixed(0)} mA > 40 mA max).`,
            });
          }
        }
      }
    }
  }

  // Compute LED results
  const ledResults: ElectricalSolveResult['ledResults'] = {};
  const rgbResults: ElectricalSolveResult['rgbResults'] = {};

  for (const d of diodes) {
    if (d.kind) continue;
    const vd = V[d.anodeIdx]! - V[d.cathodeIdx]!;
    const currentMa = d.conducting ? Math.max(0, ((vd - d.vf) / RD) * 1000) : 0;
    const brightness = Math.min(1, currentMa / 15);
    const overCurrent = currentMa > 20;
    const reversed = vd < -1.5;

    if (!d.channel) {
      ledResults[d.id] = { brightness, currentMa, overCurrent, reversed };
      if (overCurrent) {
        warnings.push({
          id: `rt:led-overcurrent-${d.id}`,
          severity: 'warning',
          source: 'runtime',
          partId: d.id,
          message: locale === 'fr'
            ? `LED sans résistance (${d.id}) : ${currentMa.toFixed(0)} mA (> 20 mA recommandés).`
            : `LED without resistor (${d.id}): ${currentMa.toFixed(0)} mA (> 20 mA recommended).`,
        });
      }
    } else {
      const existing = rgbResults[d.id] ?? { rgb: [0, 0, 0], overCurrent: false, reversed: false };
      const idx = d.channel === 'r' ? 0 : d.channel === 'g' ? 1 : 2;
      existing.rgb[idx] = brightness;
      if (overCurrent) existing.overCurrent = true;
      if (reversed) existing.reversed = true;
      rgbResults[d.id] = existing;
    }
  }

  // What goes through the batteries, the multimeters and the resistors
  const warn = (id: string, partId: string, fr: string, en: string) => warnings.push({
    id, severity: 'warning', source: 'runtime', partId, message: locale === 'fr' ? fr : en,
  });
  const meterResults: ElectricalSolveResult['meterResults'] = {};
  const batteryResults: ElectricalSolveResult['batteryResults'] = {};
  const resistorResults: ElectricalSolveResult['resistorResults'] = {};
  const across = (l: { i: number; j: number }) => V[l.i]! - V[l.j]!;
  for (const battery of batteries) {
    const link = links.find(l => l.id === battery.id);
    const currentMa = link ? (link.voltage - across(link)) * link.g * 1000 : 0;
    batteryResults[battery.id] = { currentMa };
    if (link && across(link) < link.voltage / 2) {
      warn(`rt:battery-short-${battery.id}`, battery.id,
        `Court-circuit : ${battery.id} débite ${(currentMa / 1000).toFixed(1)} A. Elle chauffe et se vide en quelques minutes : débranchez-la.`,
        `Short circuit: ${battery.id} delivers ${(currentMa / 1000).toFixed(1)} A. It heats up and runs flat in minutes: disconnect it.`);
    }
  }
  for (const meter of meters) {
    const mode = meterMode(meter);
    const link = links.find(l => l.id === meter.id);
    if (mode === 'V') meterResults[meter.id] = { mode, value: link ? across(link) : 0 };
    else if (mode === 'mA') {
      // Positive when it comes in by the red lead.
      const value = link ? across(link) * link.g * 1000 : 0;
      const over = Math.abs(value) > METER_FUSE_MA;
      meterResults[meter.id] = { mode, value, ...(over ? { fault: 'over' as const } : {}) };
      if (over) {
        warn(`rt:meter-fuse-${meter.id}`, meter.id,
          `Trop de courant dans ${meter.id} : son fusible grille. Pour mesurer un courant, le multimètre se place dans la boucle, jamais aux bornes de la pile.`,
          `Too much current through ${meter.id}: its fuse blows. To measure a current the multimeter goes inside the loop, never across the battery.`);
      }
    } else {
      let ohms = 0;
      if (link) {
        const seen = across(link);
        ohms = seen >= METER_TEST_VOLTS * 0.99999 ? Infinity : Math.max(0, seen / ((METER_TEST_VOLTS - seen) / METER_TEST_OHMS));
        const live = (uno || batteries.length > 0) && passiveMeter === null
          && Math.abs(solveCircuitDC(parts, topo, unoPinStates, locale, extraSources, meter.id, memory).meterResults[meter.id]!.value ?? 0) > 0.01;
        if (passiveMeter === meter.id) {
          meterResults[meter.id] = { mode, value: seen };
          continue;
        }
        if (live) {
          meterResults[meter.id] = { mode, value: null, fault: 'live' };
          warn(`rt:meter-live-${meter.id}`, meter.id,
            `${meter.id} mesure une résistance dans un circuit alimenté : la mesure est fausse. Débranchez la pile d’abord.`,
            `${meter.id} measures a resistance in a powered circuit: the reading is wrong. Disconnect the battery first.`);
          continue;
        }
      }
      meterResults[meter.id] = ohms > METER_MAX_OHMS || (mode === 'beep' && ohms > BEEP_OHMS) ? { mode, value: null, fault: 'over' } : { mode, value: ohms };
    }
  }
  for (const r of resistors) {
    if (!r.partId) continue;
    const volts = Math.abs(across(r));
    const watts = volts * volts * r.g;
    resistorResults[r.partId] = { currentMa: volts * r.g * 1000, watts };
    if (watts > RESISTOR_WATTS) {
      warn(`rt:resistor-hot-${r.partId}`, r.partId,
        `${r.partId} chauffe trop : ${watts.toFixed(2).replace('.', ',')} W pour une résistance de 0,25 W.`,
        `${r.partId} gets too hot: ${watts.toFixed(2)} W for a 0.25 W resistor.`);
    }
  }

  // Diodes, transistors, regulators, capacitors and coils
  const analogResults: ElectricalSolveResult['analogResults'] = {};
  const capacitorResults: ElectricalSolveResult['capacitorResults'] = {};
  const coilResults: ElectricalSolveResult['coilResults'] = {};
  /** The current from a pin to another, for the workbench. */
  const passing: Array<[string, string, number]> = [];
  const hot = (part: ArduinoPart, watts: number) => {
    warn(`rt:hot-${part.id}`, part.id,
      `${part.id} chauffe trop : ${watts.toFixed(1).replace('.', ',')} W à évacuer.`,
      `${part.id} gets too hot: ${watts.toFixed(1)} W to get rid of.`);
  };
  for (const d of diodes) {
    if (!d.kind) continue;
    const part = parts.find(one => one.id === d.id)!;
    const amps = d.conducting ? Math.max(0, (V[d.anodeIdx]! - V[d.cathodeIdx]! - d.vf) / d.ohms!) : 0;
    passing.push([d.a!, d.b!, amps * 1000]);
    if (d.kind === 'body') continue;
    const before = analogResults[d.id] ?? { currentMa: 0, watts: 0 };
    const watts = amps * (V[d.anodeIdx]! - V[d.cathodeIdx]!);
    analogResults[d.id] = { currentMa: before.currentMa + amps * 1000, watts: before.watts + watts };
    if (d.kind === 'zener' ? watts > ZENER.watts : amps * 1000 > DIODE.maxMa) hot(part, watts);
  }
  for (const { part, mode, ctl, ref, out } of actives) {
    const vCtl = V[ctl]! - V[ref]!;
    const vOut = V[out]! - V[ref]!;
    const pin = (name: string) => `${part.id}:${name}`;
    let amps = 0;
    let watts = 0;
    if (part.type === 'npn') {
      const base = mode === 'off' ? 0 : Math.max(0, (vCtl - NPN.vbe) / NPN.baseOhms);
      amps = mode === 'partly' ? base * NPN.gain : mode === 'on' ? (vOut - NPN.vceSat) / NPN.satOhms : 0;
      watts = amps * vOut;
      passing.push([pin('B'), pin('E'), base * 1000], [pin('C'), pin('E'), amps * 1000]);
      if (base * 1000 > NPN.maxBaseMa) {
        warn(`rt:base-${part.id}`, part.id,
          `Trop de courant dans la base de ${part.id} (${(base * 1000).toFixed(0)} mA) : ajoutez une résistance devant elle, 1 kΩ par exemple.`,
          `Too much current into the base of ${part.id} (${(base * 1000).toFixed(0)} mA): put a resistor before it, 1 kΩ for instance.`);
      }
      if (watts > NPN.watts || amps * 1000 > NPN.maxMa) hot(part, watts);
    } else if (part.type === 'mosfet') {
      amps = mode === 'partly' ? MOSFET.siemens * (vCtl - MOSFET.vth) : mode === 'on' ? vOut / MOSFET.onOhms : 0;
      watts = amps * vOut;
      passing.push([pin('D'), pin('S'), amps * 1000]);
      if (watts > MOSFET.watts) hot(part, watts);
      if (!reachable.has(nodeIds[ctl]!)) {
        warn(`rt:gate-${part.id}`, part.id,
          `La grille de ${part.id} est en l’air : reliez-la aussi à la masse par une résistance de 10 kΩ, sinon le transistor conduit au hasard.`,
          `The gate of ${part.id} is left in the air: also connect it to ground through 10 kΩ, or the transistor conducts at random.`);
      }
    } else {
      const drop = V[ctl]! - V[out]!;
      amps = mode === 'on' ? (regulatorVolts(part) - vOut) / REGULATOR.outOhms : mode === 'partly' ? (drop - REGULATOR.dropout) / REGULATOR.dropOhms : 0;
      watts = amps * drop;
      passing.push([pin('IN'), pin('OUT'), amps * 1000]);
      if (watts > REGULATOR.watts || amps * 1000 > REGULATOR.maxMa) hot(part, watts);
      if (mode === 'partly' && vCtl > REGULATOR.dropout) {
        warn(`rt:dropout-${part.id}`, part.id,
          `${part.id} n’a pas assez de tension à son entrée : il lui en faut environ 2 V de plus qu’à sa sortie.`,
          `${part.id} does not get enough voltage at its input: it needs about 2 V more than its output.`);
      }
    }
    analogResults[part.id] = { currentMa: amps * 1000, watts };
  }
  for (const part of parts) {
    if (part.type === 'capacitor') {
      const link = links.find(l => l.id === part.id);
      if (!link) continue;
      const amps = (across(link) - link.voltage) * link.g;
      capacitorResults[part.id] = { amps, volts: link.voltage + amps * (memory?.step(part) ?? 0) };
      if (isPolarised(part) && link.voltage < -1) {
        warn(`rt:capacitor-reversed-${part.id}`, part.id,
          `${part.id} est monté à l’envers : un condensateur polarisé gonfle et peut éclater. Son + va du côté du plus.`,
          `${part.id} is the wrong way round: a polarised capacitor swells and may burst. Its + goes on the plus side.`);
      }
    } else if (part.type === 'relay-coil') {
      const volts = (V[nodeIndex.get(nodeOf(part, 'A1') ?? -1) ?? -1] ?? 0) - (V[nodeIndex.get(nodeOf(part, 'A2') ?? -1) ?? -1] ?? 0);
      coilResults[part.id] = { volts };
      analogResults[part.id] = { currentMa: Math.abs(volts) / RELAY.coilOhms * 1000, watts: volts * volts / RELAY.coilOhms };
      if (Math.abs(volts) > 2 * RELAY.on) hot(part, volts * volts / RELAY.coilOhms);
    }
  }

  // With a battery, what each pin gives to the wires it touches (mA): the workbench shows it going round
  const flow: ElectricalSolveResult['flow'] = {};
  if (batteries.length > 0) {
    const through = (from: string, to: string, currentMa: number) => {
      flow[from] = (flow[from] ?? 0) - currentMa;
      flow[to] = (flow[to] ?? 0) + currentMa;
    };
    for (const battery of batteries) through(`${battery.id}:-`, `${battery.id}:+`, batteryResults[battery.id]!.currentMa);
    for (const r of resistors) through(r.a, r.b, across(r) * r.g * 1000);
    for (const meter of meters) {
      const link = links.find(l => l.id === meter.id);
      if (link) through(`${meter.id}:V`, `${meter.id}:COM`, (across(link) - link.voltage) * link.g * 1000);
    }
    for (const [from, to, currentMa] of passing) if (Math.abs(currentMa) > 1e-3) through(from, to, currentMa);
    for (const l of links) {
      const type = parts.find(part => part.id === l.id)?.type;
      if (type === 'capacitor' || type === 'relay-coil') through(l.a, l.b, (across(l) - l.voltage) * l.g * 1000);
    }
    for (const part of parts) {
      if (part.type === 'led') through(`${part.id}:A`, `${part.id}:C`, ledResults[part.id]?.currentMa ?? 0);
    }
  }

  // Check reversed power on active sensors/actuators
  for (const part of parts) {
    if (part.type === 'tmp36' || part.type === 'servo' || part.type === 'hc-sr04' || part.type === 'lcd-1602-i2c') {
      const vccPin = part.type === 'servo' ? 'V+' : part.type === 'tmp36' ? '+Vs' : 'VCC';
      const { reversed } = isComponentPowered(part, vccPin, 'GND');
      if (reversed) {
        warnings.push({
          id: `rt:reversed-${part.id}`,
          severity: 'warning',
          source: 'runtime',
          partId: part.id,
          message: locale === 'fr'
            ? `${part.id} est alimenté à l’envers (${vccPin} et GND inversés) et reste inactif.`
            : `${part.id} has reversed power (${vccPin}/GND swapped) and remains inactive.`,
        });
      }
    }
  }

  return {
    nodeVoltages,
    pinVoltages,
    pinOverload,
    ledResults,
    rgbResults,
    meterResults,
    batteryResults,
    resistorResults,
    analogResults,
    capacitorResults,
    coilResults,
    flow,
    warnings,
    floatingInputNodes,
  };
}

/** How a transistor or a regulator should be working, at these voltages. */
function nextMode(
  { part, mode, ctl, ref, out }: { part: ArduinoPart; mode: 'off' | 'partly' | 'on' | 'base'; ctl: number; ref: number; out: number },
  V: number[],
): 'off' | 'partly' | 'on' | 'base' {
  const vCtl = V[ctl]! - V[ref]!;
  const vOut = V[out]! - V[ref]!;
  if (part.type === 'npn') {
    if (vCtl <= NPN.vbe) return 'off';
    const most = NPN.gain * (vCtl - NPN.vbe) / NPN.baseOhms;
    if (mode === 'off') return 'partly';
    if (mode === 'base') return vOut > NPN.vceSat ? 'on' : 'base';
    if (mode === 'on') {
      const amps = (vOut - NPN.vceSat) / NPN.satOhms;
      return amps < 0 ? 'base' : amps > most ? 'partly' : 'on';
    }
    return vOut < NPN.vceSat + most * NPN.satOhms ? 'on' : 'partly';
  }
  if (part.type === 'mosfet') {
    if (vCtl <= MOSFET.vth) return 'off';
    const most = MOSFET.siemens * (vCtl - MOSFET.vth);
    if (mode === 'on') return vOut / MOSFET.onOhms > most ? 'partly' : 'on';
    return mode === 'off' || vOut >= most * MOSFET.onOhms ? 'partly' : 'on';
  }
  const drop = V[ctl]! - V[out]!;
  const held = regulatorVolts(part);
  if (mode === 'off') return drop > REGULATOR.dropout && vOut < held ? 'partly' : 'off';
  if (mode === 'partly') return drop <= REGULATOR.dropout ? 'off' : vOut > held ? 'on' : 'partly';
  return vOut > held ? 'off' : drop < REGULATOR.dropout + REGULATOR.dropOhms * (held - vOut) / REGULATOR.outOhms ? 'partly' : 'on';
}

export function buildComponentVisuals(
  solve: ElectricalSolveResult,
  extras: Record<string, Partial<ComponentRuntimeVisual>> = {},
): Record<string, ComponentRuntimeVisual> {
  const out: Record<string, ComponentRuntimeVisual> = {};

  for (const [id, r] of Object.entries(solve.ledResults)) {
    out[id] = {
      brightness: r.brightness,
      currentMa: r.currentMa,
      overCurrent: r.overCurrent,
      reversed: r.reversed,
    };
  }
  for (const [id, r] of Object.entries(solve.rgbResults)) {
    out[id] = {
      rgb: r.rgb,
      overCurrent: r.overCurrent,
      reversed: r.reversed,
    };
  }
  for (const [id, ex] of Object.entries(extras)) {
    out[id] = { ...(out[id] ?? {}), ...ex };
  }
  return out;
}
