import type { ArduinoDebugInfo } from '~~/shared/utils/arduino';

export type ArduinoPartType =
  | 'arduino-uno'
  | 'breadboard-400'
  | 'led'
  | 'led-rgb'
  | 'resistor'
  | 'pushbutton'
  | 'potentiometer'
  | 'buzzer'
  | 'photoresistor'
  | 'tmp36'
  | 'servo'
  | 'hc-sr04'
  | 'lcd-1602-i2c'
  | 'seg7'
  | 'relay'
  | 'dc-motor'
  | 'battery'
  | 'multimeter'
  | 'switch'
  | 'diode'
  | 'zener'
  | 'capacitor'
  | 'npn'
  | 'mosfet'
  | 'regulator'
  | 'relay-coil';

export type RotationDeg = 0 | 90 | 180 | 270;

export type LedColor = 'red' | 'green' | 'yellow' | 'blue';

export interface ArduinoPartProps {
  color?: LedColor | 'white' | 'blue' | 'green' | 'red' | 'yellow';
  common?: 'cathode' | 'anode';
  ohms?: number;
  bounce?: boolean;
  value?: number; // potentiometer 0..1, or side of a switch (0 or 1)
  volts?: number; // battery 1.5..9, threshold of a Zener diode, output of a regulator
  uf?: number; // capacitor, in microfarads
  dial?: number; // multimeter: index in METER_MODES (lib/arduino/bench.ts)
  light?: number; // photoresistor 0..100 (%)
  tempC?: number; // TMP36 -40..125
  angle?: number; // Servo initial angle 0..180
  distanceCm?: number; // HC-SR04 2..400
  address?: string; // LCD I2C e.g. '0x27'
  locked?: boolean; // part is pinned in place (cannot be dragged/moved)
  digits?: number; // 7-segment: number of digits (visual)
}

export interface ArduinoPart {
  id: string;
  type: ArduinoPartType;
  /** Integer grid step (2.54mm pitch). Origin is first pin, or hole a1 for breadboard. */
  x: number;
  y: number;
  rot: RotationDeg;
  props?: ArduinoPartProps;
}

export interface ArduinoWire {
  id: string;
  /** Endpoint format: `<partId>:<pinName>`, e.g. `uno:13`, `bb1:a12`, `led1:A`. */
  from: string;
  to: string;
  color: string;
  bends: [number, number][];
  /** Optional net name shown on the wire, e.g. "SIG bouton". */
  label?: string;
}

export interface ArduinoMontage {
  format: 1;
  parts: ArduinoPart[];
  wires: ArduinoWire[];
  code: {
    /**
     * 'blocks': the program is edited as blocks (`blocks`, the Blockly JSON) and
     * `text` holds the C++ generated from them, which is what compiles, runs
     * and is recorded. The conversion goes one way only: blocks to text.
     */
    mode: 'text' | 'blocks';
    text: string;
    blocks?: unknown;
  };
}

export interface ActionLogEntry {
  /** Simulated time in ms (0 during edit mode). */
  t: number;
  /**
   * Processor cycle a simulation gesture was applied at (16 million per simulated
   * second). Replaying the gestures at these cycles gives the same run.
   */
  c?: number;
  act: string;
  p: Record<string, unknown>;
}

export interface PinDefinition {
  name: string;
  label: string;
  /** Offset in grid steps from part origin at rot=0. */
  dx: number;
  dy: number;
  kind?: 'digital' | 'analog' | 'power' | 'ground' | 'passive' | 'signal' | 'inert';
}

export interface ComponentCatalogItem {
  type: Exclude<ArduinoPartType, 'arduino-uno'>;
  nameFr: string;
  nameEn: string;
  category: 'board' | 'output' | 'input' | 'sensor' | 'passive' | 'power';
  defaultProps: ArduinoPartProps;
  pins: PinDefinition[];
}

export interface CompileErrorItem {
  line: number;
  column: number;
  code: string;
  raw: string;
  args?: Record<string, string>;
}

export interface CompileSuccessResponse {
  ok: true;
  /** The compiled program, Intel HEX. */
  hex: string;
  flash: { used: number; max: number };
  ram: { used: number; max: number };
  /** The program was compiled to be run line by line. */
  debug?: ArduinoDebugInfo;
  warnings: CompileErrorItem[];
  cached: boolean;
}

export interface CompileErrorResponse {
  ok: false;
  errors: CompileErrorItem[];
}

export type CompileResponse = CompileSuccessResponse | CompileErrorResponse;

export interface ProblemItem {
  id: string;
  severity: 'error' | 'warning';
  source: 'prelaunch' | 'compiler' | 'runtime';
  message: string;
  rawMessage?: string;
  line?: number;
  column?: number;
  partId?: string;
  pinRef?: string;
}

export interface PinElectricalState {
  voltage: number;
  currentMa: number;
  nodeId: number;
}

export interface ComponentRuntimeVisual {
  /** LED brightness 0..1 */
  brightness?: number;
  /** RGB LED channels 0..1 */
  rgb?: [number, number, number];
  /** Current in mA */
  currentMa?: number;
  overCurrent?: boolean;
  reversed?: boolean;
  /** Buzzer frequency in Hz (0 if silent) */
  frequency?: number;
  /** Servo current arm angle 0..180 */
  servoAngle?: number;
  /** Width of the last pulse the servo received, in microseconds */
  servoPulseUs?: number;
  /** HC-SR04: level of its Echo output */
  echo?: boolean;
  /** DC motor spin intensity 0..1 (0 = stopped) */
  motorSpin?: number;
  /** What the screen of a multimeter shows */
  meter?: { text: string; unit: string; value: number | null };
  /** In a circuit with a battery: the current each of its pins gives to the wires, in mA */
  flow?: Record<string, number>;
  /** A component that takes more power than it can */
  hot?: boolean;
  /** Voltage across a capacitor */
  volts?: number;
  /** Relay energized (coil active) */
  relayOn?: boolean;
  /** 7-segment lit segments [a,b,c,d,e,f,g,dp] */
  segments?: boolean[];
  /** LCD 16x2 lines + cursor + backlight */
  lcd?: {
    lines: [string, string];
    backlight: boolean;
    cursorCol: number;
    cursorRow: number;
    cursorVisible: boolean;
    blink: boolean;
    displayOn?: boolean;
    /** The 8 custom characters: 8 rows of 5 pixels each (bit 4 is the left pixel). */
    customChars?: number[][];
    /** For each line, the custom-character slot shown in each column, or -1. */
    customCells?: [number[], number[]];
  };
}

/** What a variable holds, as it is shown. */
export interface TraceVar {
  /** Its place in the list. */
  o: number;
  n: string;
  /** Its type, as written in the program. */
  t: string;
  /** Its value; one per cell for an array, one per field for a struct. */
  v: string | string[];
  /** The names of the fields. */
  f?: string[];
  /** It belongs to the function in progress. */
  s?: 1;
  /** The cells that have just changed. */
  c?: number[];
}

/** Where a program run line by line is. */
export interface SimTrace {
  /** Stopping at each line until told to go on, one line a second, or without stopping. */
  mode: 'step' | 'slow' | 'free';
  /** Stopped before a line; otherwise the line is being executed. */
  held: boolean;
  /** 0 before the first line, and while the program runs freely. */
  line: number;
  /** The function in progress. */
  fn: string;
}

export interface SimulationSnapshot {
  running: boolean;
  paused: boolean;
  autoPauseReason: 'hidden' | 'idle' | null;
  simTimeMs: number;
  /** Processor cycles since the board last (re)started, and the number of resets since the launch. */
  cycles: number;
  epoch: number;
  speedPercent: number;
  slowSpeedWarning: boolean;
  ledL: boolean;
  ledTX: boolean;
  ledRX: boolean;
  /** Speed of the serial link as set by `Serial.begin`; 0 until then. */
  serialBaud: number;
  pinVoltages: Record<string, number>;
  pinOverload: Record<string, boolean>;
  componentVisuals: Record<string, ComponentRuntimeVisual>;
  problems: ProblemItem[];
  /** The program is run line by line. */
  trace?: SimTrace;
  /** Replay of a course: how many of its gestures have been applied. */
  gestures?: number;
  vars?: Record<string, TraceVar>;
}
