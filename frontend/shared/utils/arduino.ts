/** Limits and contract shared by the Arduino workshop page and its server routes. */

/** A sketch is one file of at most 100 KB. */
export const ARDUINO_MAX_CODE_BYTES = 100 * 1024;

/** Libraries the compilation service provides, besides the Arduino core itself. */
export const ARDUINO_LIBRARIES = ['Servo.h', 'LiquidCrystal_I2C.h', 'Wire.h', 'EEPROM.h'] as const;

/** Compilations allowed per minute: for a signed-in account, and for a visitor's IP address. */
export const ARDUINO_COMPILE_QUOTA = { account: 20, visitor: 10 } as const;

export interface ArduinoCompileIssue {
  line: number;
  column: number;
  /** Stable code the page turns into a plain-language message (see app/lib/arduino/errors.ts). */
  code: string;
  /** The message as the compiler wrote it. */
  raw: string;
  args?: Record<string, string>;
}

/** How a variable is laid out in memory. */
export interface ArduinoDebugType {
  /** `ref`: what is at the address kept there; `ptr`: that address. */
  k: 'int' | 'bool' | 'char' | 'float' | 'enum' | 'text' | 'string' | 'array' | 'struct' | 'ref' | 'ptr';
  /** As the learner writes it. */
  n: string;
  /** Size in bytes. */
  s?: number;
  /** Unsigned. */
  u?: boolean;
  /** The names of an enum's values. */
  names?: Record<string, string>;
  /** An array: how many cells, and of what. */
  c?: number;
  of?: ArduinoDebugType;
  /** The fields of a struct. */
  f?: { n: string; o: number; t: ArduinoDebugType }[];
}

export interface ArduinoDebugVar {
  name: string;
  type: ArduinoDebugType;
  /** Its address in memory… */
  at?: number;
  /** …or its distance from the frame of the function in progress. */
  off?: number;
  /** Where in the program it exists. */
  lo?: number;
  hi?: number;
}

/** What is needed to run a program line by line. Addresses are in bytes. */
export interface ArduinoDebugInfo {
  /** Where each line starts: address, line. */
  lines: [number, number][];
  functions: { name: string; lo: number; hi: number; vars: ArduinoDebugVar[] }[];
  globals: ArduinoDebugVar[];
}

export type ArduinoCompileResult =
  | {
    ok: true;
    /** The compiled program, Intel HEX. */
    hex: string;
    flash: { used: number; max: number };
    ram: { used: number; max: number };
    /** Given when it was asked for: the program can then be run line by line. */
    debug?: ArduinoDebugInfo;
    warnings: ArduinoCompileIssue[];
  }
  | {
    ok: false;
    errors: ArduinoCompileIssue[];
  };
