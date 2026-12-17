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

export type ArduinoCompileResult =
  | {
    ok: true;
    /** The compiled program, Intel HEX. */
    hex: string;
    flash: { used: number; max: number };
    ram: { used: number; max: number };
    warnings: ArduinoCompileIssue[];
  }
  | {
    ok: false;
    errors: ArduinoCompileIssue[];
  };
