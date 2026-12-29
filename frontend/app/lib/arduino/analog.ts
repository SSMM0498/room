import type { ArduinoPart, ArduinoPartType } from '~/types/arduino';

/**
 * The components of the first electronics: diodes, capacitor, transistors,
 * regulator and bare relay. Their values are those of the parts of a starter
 * kit; `circuit.ts` puts them in the system it solves, and `sim/core.ts` moves
 * what changes with time (the charge of a capacitor, the contact of a relay).
 */

/** Their presence asks for the exact calculation, with or without a battery. */
export const ANALOG_PARTS: ArduinoPartType[] = ['diode', 'zener', 'capacitor', 'npn', 'mosfet', 'regulator', 'relay-coil'];
export const hasAnalog = (parts: ArduinoPart[]) => parts.some(part => ANALOG_PARTS.includes(part.type));

const within = (value: unknown, fallback: number, min: number, max: number) => Math.min(max, Math.max(min, Number(value ?? fallback) || fallback));

/** 1N4007: 0.7 V when it conducts, 1 A at most. */
export const DIODE = { vf: 0.7, ohms: 0.3, maxMa: 1000 };

export const ZENER_VOLTS = [3.3, 5.1, 9.1, 12];
export const zenerVolts = (part: ArduinoPart) => within(part.props?.volts, 5.1, 1.8, 30);
/** Half a watt. */
export const ZENER = { ohms: 5, watts: 0.5 };

export const CAPACITOR_UF = [0.1, 1, 10, 47, 100, 220, 470, 1000, 2200];
export const capacitorUf = (part: ArduinoPart) => within(part.props?.uf, 100, 0.001, 10_000);
/** Small ones are ceramic discs, with no + side. */
export const isPolarised = (part: ArduinoPart) => capacitorUf(part) > 1;
export const CAPACITOR_OHMS = 0.2;
export const formatFarads = (uf: number) => (uf < 1 ? `${Math.round(uf * 1000)} nF` : `${uf} µF`);

/** 2N2222: the base opens at 0.7 V, the collector lets through up to 150 times its current. */
export const NPN = { vbe: 0.7, baseOhms: 10, gain: 150, vceSat: 0.05, satOhms: 1, maxMa: 600, maxBaseMa: 50, watts: 0.5 };
/** IRLZ44N: opened by the voltage of its gate, which takes no current. */
export const MOSFET = { vth: 1.8, siemens: 8, onOhms: 0.03, watts: 1 };

export const REGULATOR_VOLTS = [3.3, 5];
export const regulatorVolts = (part: ArduinoPart) => within(part.props?.volts, 5, 1.2, 15);
/** 7805: it needs 1.5 V more than it gives, and turns the difference into heat. */
export const REGULATOR = { dropout: 1.5, dropOhms: 0.5, outOhms: 0.05, idleOhms: 1800, maxMa: 1000, watts: 1.5 };

/** A 5 V relay: a coil of 70 Ω, that closes the contact above 3.5 V and lets go under 1 V. */
export const RELAY = { coilOhms: 70, on: 3.5, off: 1, contactOhms: 0.05, closeMs: 5, openMs: 3 };
