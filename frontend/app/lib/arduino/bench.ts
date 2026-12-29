import type { ArduinoMontage, ArduinoPart, CompileSuccessResponse } from '~/types/arduino';

/** What makes a circuit without a board work: the batteries, the multimeter, and the program that does nothing. */

/** Whether the circuit has an Arduino board, and so a program to run. */
export const hasBoard = (montage: Pick<ArduinoMontage, 'parts'>) => montage.parts.some(part => part.type === 'arduino-uno');

/**
 * What runs when there is no board: a processor that goes to sleep at once and
 * is never woken (LDI R16,1 · OUT SMCR,R16 · SLEEP · RJMP to SLEEP). The time
 * of the simulation goes by, and nothing drives a pin.
 */
export const NO_BOARD_HEX = ':0800000001E003BF8895FECF6B\n:00000001FF\n';
export const NO_BOARD_PROGRAM: CompileSuccessResponse = {
  ok: true, hex: NO_BOARD_HEX, flash: { used: 0, max: 32256 }, ram: { used: 0, max: 2048 }, warnings: [], cached: true,
};

// ----------------------------------------------------------------- Batteries

export const BATTERY_VOLTS = [1.5, 3, 4.5, 6, 9, 12];
export const batteryVolts = (part: ArduinoPart) => Math.min(24, Math.max(0.1, Number(part.props?.volts ?? 9) || 9));
/** What it holds back by itself: a 9 V block much more than round cells. */
export const batteryOhms = (part: ArduinoPart) => (batteryVolts(part) >= 9 ? 1.5 : 0.2 * Math.max(1, Math.round(batteryVolts(part) / 1.5)));

// ---------------------------------------------------------------- Multimeter

/** What the multimeter measures, in the order of `props.dial`. */
export const METER_MODES = ['V', 'mA', 'ohm', 'beep'] as const;
export type MeterMode = typeof METER_MODES[number];
export const meterMode = (part: ArduinoPart): MeterMode => METER_MODES[Math.round(Number(part.props?.dial ?? 0))] ?? 'V';
/** Its fuse, when it measures a current. */
export const METER_FUSE_MA = 500;
/** Under this, the two points are joined: it beeps. */
export const BEEP_OHMS = 30;
/** Beyond, it says `OL`: nothing joins the two points. */
export const METER_MAX_OHMS = 5_000_000;

export interface MeterReading {
  mode: MeterMode;
  /** In volts, milliamperes or ohms. Null when there is nothing to read. */
  value: number | null;
  /** Too much for it (`OL`), or a resistance measured in a circuit that is powered (`Err`). */
  fault?: 'over' | 'live';
}

/** What its screen shows. */
export function meterDisplay({ mode, value, fault }: MeterReading): { text: string; unit: string } {
  if (fault === 'live') return { text: 'Err', unit: '' };
  const digits = (size: number) => (size < 10 ? 2 : size < 100 ? 1 : 0);
  const write = (amount: number, places: number) => (Math.abs(amount) < 0.5 / 10 ** places ? 0 : amount).toFixed(places);
  if (mode === 'V') return { text: value === null ? '0.00' : write(value, 2), unit: 'V' };
  if (mode === 'mA') return { text: fault || value === null ? 'OL' : write(value, digits(Math.abs(value))), unit: 'mA' };
  if (fault || value === null) return { text: 'OL', unit: 'Ω' };
  if (value >= 999_500) return { text: write(value / 1e6, 2), unit: 'MΩ' };
  if (value >= 999.5) return { text: write(value / 1000, digits(value / 1000)), unit: 'kΩ' };
  return { text: write(value, value < 100 ? 1 : 0), unit: 'Ω' };
}

/** A resistor of the kit takes a quarter of a watt. */
export const RESISTOR_WATTS = 0.25;
