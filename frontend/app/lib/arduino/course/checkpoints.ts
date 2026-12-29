/**
 * Checkpoints of a replayable course.
 *
 * The author pins an instruction on the timeline; playback stops there and the
 * learner has to act: take control, change the montage or the program, then
 * ask for a check. A checkpoint holds checks of three kinds (spec, "Points de
 * contrôle"):
 *   - the montage: a component is there, two points are connected, a resistor
 *     value is in a range;
 *   - the program: it compiles, it contains an expected call or structure;
 *   - the behaviour, over a few seconds of simulation: state or frequency of a
 *     pin, text sent on the serial link, angle of a servo, what follows when
 *     a button is pressed;
 * and optionally a multiple-choice question. The result is "passed", or the
 * list, in plain words, of what is still missing.
 *
 * Everything here is pure or headless (the simulation core needs no display),
 * so the same code runs in the page and in the tests.
 */
import type { ArduinoMontage, ArduinoPartType } from '~/types/arduino';
import { buildCircuitTopology } from '~/lib/arduino/circuit';
import { capacitorUf, formatFarads } from '~/lib/arduino/analog';
import { hasBoard, METER_MODES, type MeterMode, NO_BOARD_HEX } from '~/lib/arduino/bench';
import { getCatalogItem } from '~/lib/arduino/parts';
import { ArduinoSimCore, PinDrive } from '~/lib/arduino/sim/core';

/** One pin of a kind of component: "the anode of an LED", "pin 13 of the Uno". */
export interface PinPoint {
  partType: ArduinoPartType;
  pin: string;
}

export type CheckpointCheck =
  | { kind: 'part'; partType: ArduinoPartType; min: number }
  | { kind: 'link'; a: PinPoint; b: PinPoint }
  | { kind: 'resistor'; minOhms: number; maxOhms: number }
  | { kind: 'compiles' }
  /** `pattern` is looked for in the program without its comments; a regular expression when `regex`. */
  | { kind: 'code'; pattern: string; regex?: boolean; label: string }
  /** A pin of the Uno: steady high or low, or blinking within a frequency range. */
  | { kind: 'pin'; pin: string; expect: 'high' | 'low' | 'blinking'; minHz?: number; maxHz?: number }
  | { kind: 'serial'; contains: string }
  | { kind: 'servo'; angle: number; tolerance: number }
  /** A multimeter set to `mode` that reads between two values: volts, milliamperes or ohms. */
  | { kind: 'meter'; mode: Exclude<MeterMode, 'beep'>; min: number; max: number }
  /** At least so many LEDs that light, none with too much current. */
  | { kind: 'lit'; min: number }
  /** A capacitor whose value is in a range, in microfarads. */
  | { kind: 'capacitor'; minUf: number; maxUf: number }
  /** An LED that lights in the dark and goes out in daylight, by the photoresistor of the circuit. */
  | { kind: 'nightlight' }
  /**
   * What pressing a button does, after a second without touching it: a pin of the Uno goes
   * to a level it did not have, or the program sends a text. `color` says which button (the
   * first one with 'any'). The presses are quick: a program that sleeps in delay() misses some.
   */
  | { kind: 'press'; color: string; times: number; then: 'high' | 'low' | 'serial'; pin: string; contains: string };

export type CheckKind = CheckpointCheck['kind'];

export interface CheckpointQuiz {
  question: string;
  choices: Array<{ text: string; correct: boolean }>;
  explanation: string;
}

export interface CourseCheckpoint {
  id: string;
  /** Millisecond of the recording where playback stops. */
  t: number;
  title: string;
  instruction: string;
  checks: CheckpointCheck[];
  quiz?: CheckpointQuiz;
  /** Up to three hints, from the vaguest to the most precise. */
  hints: string[];
  /** Simulated seconds the behaviour checks observe. 3 by default. */
  seconds?: number;
}

export const BEHAVIOUR_KINDS: CheckKind[] = ['pin', 'serial', 'servo', 'meter', 'lit', 'nightlight', 'press'];
export const PROGRAM_KINDS: CheckKind[] = ['compiles', 'code'];
export const MONTAGE_KINDS: CheckKind[] = ['part', 'link', 'resistor', 'capacitor'];
export const DEFAULT_BEHAVIOUR_SECONDS = 3;
const CYCLES_PER_MILLI = 16_000;
/** Under this, an LED is too dim to say it lights. */
const LIT_MA = 1;

export interface CheckOutcome {
  check: CheckpointCheck;
  ok: boolean;
  /** What is checked, or what is missing when it fails, in plain words. */
  message: string;
}

export interface CheckpointResult {
  ok: boolean;
  outcomes: CheckOutcome[];
  /** Set when the checkpoint has a question. */
  quiz?: { ok: boolean; explanation: string };
}

type Locale = 'fr' | 'en';

const partName = (type: ArduinoPartType, locale: Locale): string => {
  if (type === 'arduino-uno') return 'Arduino Uno';
  const item = getCatalogItem(type);
  return (locale === 'fr' ? item?.nameFr : item?.nameEn) ?? type;
};

const pinName = (point: PinPoint, locale: Locale): string => {
  const pins = point.partType === 'arduino-uno' ? null : getCatalogItem(point.partType)?.pins;
  const label = pins?.find(pin => pin.name === point.pin)?.label ?? point.pin;
  return locale === 'fr'
    ? `${label} (${partName(point.partType, locale)})`
    : `${label} (${partName(point.partType, locale)})`;
};

/** Removes the comments, so that a commented-out call does not count. */
export function stripComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
}

// --- The montage -------------------------------------------------------------

export function checkMontage(montage: ArduinoMontage, check: CheckpointCheck, locale: Locale): CheckOutcome | null {
  const fr = locale === 'fr';
  if (check.kind === 'part') {
    const count = montage.parts.filter(part => part.type === check.partType).length;
    const name = partName(check.partType, locale);
    const min = Math.max(1, check.min || 1);
    const ok = count >= min;
    return {
      check,
      ok,
      message: ok
        ? (fr ? `${name} présent` : `${name} present`)
        : min > 1
          ? (fr ? `Il faut ${min} × ${name} (vous en avez ${count})` : `${min} × ${name} needed (you have ${count})`)
          : (fr ? `Ajoutez : ${name}` : `Add: ${name}`),
    };
  }
  if (check.kind === 'link') {
    const topo = buildCircuitTopology(montage.parts, montage.wires);
    const nodesOf = (point: PinPoint) => new Set(
      montage.parts
        .filter(part => part.type === point.partType)
        .map(part => topo.pinToNode.get(`${part.id}:${point.pin}`))
        .filter((node): node is number => node !== undefined),
    );
    const a = nodesOf(check.a);
    const ok = [...nodesOf(check.b)].some(node => a.has(node));
    const label = `${pinName(check.a, locale)} ↔ ${pinName(check.b, locale)}`;
    return {
      check,
      ok,
      message: ok
        ? (fr ? `Liaison ${label}` : `Connection ${label}`)
        : (fr ? `Reliez ${label}` : `Connect ${label}`),
    };
  }
  if (check.kind === 'resistor') {
    const values = montage.parts
      .filter(part => part.type === 'resistor')
      .map(part => Number(part.props?.ohms ?? 220));
    const ok = values.some(ohms => ohms >= check.minOhms && ohms <= check.maxOhms);
    const range = `${formatOhmsShort(check.minOhms)} – ${formatOhmsShort(check.maxOhms)}`;
    return {
      check,
      ok,
      message: ok
        ? (fr ? `Résistance entre ${range}` : `Resistor between ${range}`)
        : values.length === 0
          ? (fr ? `Ajoutez une résistance entre ${range}` : `Add a resistor between ${range}`)
          : (fr ? `Aucune résistance n'a une valeur entre ${range}` : `No resistor has a value between ${range}`),
    };
  }
  if (check.kind === 'capacitor') {
    const values = montage.parts.filter(part => part.type === 'capacitor').map(capacitorUf);
    const ok = values.some(uf => uf >= check.minUf && uf <= check.maxUf);
    const range = check.minUf === check.maxUf ? formatFarads(check.minUf) : `${formatFarads(check.minUf)} – ${formatFarads(check.maxUf)}`;
    return {
      check,
      ok,
      message: ok
        ? (fr ? `Condensateur de ${range}` : `Capacitor of ${range}`)
        : (fr ? `Il faut un condensateur de ${range}` : `A capacitor of ${range} is needed`),
    };
  }
  return null;
}

function formatOhmsShort(ohms: number): string {
  if (ohms >= 1_000_000) return `${+(ohms / 1_000_000).toFixed(2)} MΩ`;
  if (ohms >= 1000) return `${+(ohms / 1000).toFixed(2)} kΩ`;
  return `${ohms} Ω`;
}

// --- The program --------------------------------------------------------------

type CodeCheck = Extract<CheckpointCheck, { kind: 'code' }>;

/** Looks for a regular expression in a text; null when it takes too long to tell. */
export type MatchFn = (pattern: string, text: string) => Promise<boolean | null>;

/** A regular expression can run for ever: it is looked for by `match`, which can stop it. */
async function checkPattern(code: string, check: CodeCheck, locale: Locale, match: MatchFn): Promise<CheckOutcome> {
  const found = await match(check.pattern, stripComments(code));
  if (found !== null) return codeOutcome(check, found, locale);
  return {
    check,
    ok: false,
    message: locale === 'fr'
      ? `« ${check.label || check.pattern} » est trop long à vérifier : passez cet exercice et signalez-le à son auteur`
      : `“${check.label || check.pattern}” takes too long to check: skip this exercise and tell its author`,
  };
}

export function checkCode(code: string, check: CodeCheck, locale: Locale): CheckOutcome {
  const text = stripComments(code);
  let ok = false;
  if (check.regex) {
    try {
      ok = new RegExp(check.pattern, 'm').test(text);
    } catch {
      ok = false;
    }
  } else {
    // Spaces do not matter: "digitalWrite(13,HIGH)" matches "digitalWrite(13, HIGH)".
    const squash = (value: string) => value.replace(/\s+/g, '');
    ok = squash(text).includes(squash(check.pattern));
  }
  return codeOutcome(check, ok, locale);
}

function codeOutcome(check: CodeCheck, ok: boolean, locale: Locale): CheckOutcome {
  const label = check.label || check.pattern;
  return {
    check,
    ok,
    message: ok
      ? (locale === 'fr' ? `Le programme contient ${label}` : `The program contains ${label}`)
      : (locale === 'fr' ? `Le programme doit contenir ${label}` : `The program must contain ${label}`),
  };
}

// --- The behaviour --------------------------------------------------------------

/** What a few seconds of simulation showed. */
export interface BehaviourObservation {
  seconds: number;
  /** Per pin of the Uno: number of level changes, share of time high, level at the end. */
  pins: Record<string, { changes: number; highShare: number; endHigh: boolean }>;
  serial: string;
  /** Final arm angle of each servo, by part id. */
  servoAngles: number[];
  /** What each multimeter reads at the end; null when it reads nothing. */
  meters?: Array<{ mode: MeterMode; value: number | null }>;
  leds?: { lit: number; tooMuch: number };
  /** Lit LEDs in the dark and in daylight; null without a photoresistor. */
  nightlight?: { dark: number; day: number } | null;
}

type PressCheck = Extract<CheckpointCheck, { kind: 'press' }>;

/** What followed the presses on a button; null when the circuit has no such button. */
export interface PressObservation {
  /** Levels each pin had once the button was pressed, and the one it had just before. */
  pins: Record<string, { before: boolean; high: boolean; low: boolean }>;
  /** What the program sent from the first press on. */
  serial: string;
}

const BEFORE_PRESS_MS = 1000;
const PRESSED_MS = 80;
const RELEASED_MS = 120;
export const MAX_PRESSES = 20;

/** Runs the program, presses the button and looks at what follows for `seconds`. */
export async function observePress(
  montage: ArduinoMontage,
  hex: string,
  check: PressCheck,
  seconds = DEFAULT_BEHAVIOUR_SECONDS,
  yieldToPage: () => Promise<void> = () => new Promise(resolve => setTimeout(resolve, 0)),
): Promise<PressObservation | null> {
  const button = montage.parts.find(part => part.type === 'pushbutton' && (check.color === 'any' || (part.props?.color ?? 'blue') === check.color));
  if (!button) return null;
  const level = new Map<string, boolean>();
  const seen: PressObservation['pins'] = {};
  let pressed = false;
  const core = new ArduinoSimCore({
    montage,
    hex,
    locale: 'fr',
    seed: 1,
    onPinDrive: (pin, drive) => {
      const high = drive === PinDrive.OutputHigh;
      if (pressed) (seen[pin] ??= { before: level.get(pin) ?? false, high: false, low: false })[high ? 'high' : 'low'] = true;
      level.set(pin, high);
    },
  });
  const decoder = new TextDecoder();
  let serial = '';
  const run = async (ms: number) => {
    const end = core.cycles + ms * CYCLES_PER_MILLI;
    while (core.cycles < end) {
      core.runUntil(Math.min(end, core.cycles + 100 * CYCLES_PER_MILLI));
      serial += decoder.decode(core.takeSerialOutput(), { stream: true });
      await yieldToPage();
    }
  };
  await run(BEFORE_PRESS_MS);
  pressed = true;
  serial = '';
  const times = Math.min(MAX_PRESSES, Math.max(1, Math.round(Number(check.times) || 1)));
  for (let i = 0; i < times; i++) {
    core.setButtonPressed(button.id, true);
    await run(PRESSED_MS);
    core.setButtonPressed(button.id, false);
    await run(RELEASED_MS);
  }
  await run(Math.round(seconds * 1000));
  return { pins: seen, serial };
}

export function checkPress(seen: PressObservation | null, check: PressCheck, locale: Locale): CheckOutcome {
  const fr = locale === 'fr';
  if (!seen) return { check, ok: false, message: fr ? 'Ajoutez et branchez le bouton' : 'Add and connect the button' };
  const presses = check.times > 1 ? (fr ? `${check.times} appuis rapides` : `${check.times} quick presses`) : (fr ? 'un appui' : 'one press');
  if (check.then === 'serial') {
    const ok = seen.serial.includes(check.contains);
    return {
      check,
      ok,
      message: ok
        ? (fr ? `Après ${presses}, le moniteur série affiche « ${check.contains} »` : `After ${presses}, the serial monitor shows "${check.contains}"`)
        : (fr ? `Après ${presses}, le moniteur série doit afficher « ${check.contains} »` : `After ${presses}, the serial monitor must show "${check.contains}"`),
    };
  }
  const pin = seen.pins[check.pin];
  const wantHigh = check.then === 'high';
  const ok = !!pin && pin.before !== wantHigh && (wantHigh ? pin.high : pin.low);
  const label = /^\d+$/.test(check.pin) ? `D${check.pin}` : check.pin;
  const level = wantHigh ? (fr ? 'haut' : 'HIGH') : (fr ? 'bas' : 'LOW');
  return {
    check,
    ok,
    message: ok
      ? (fr ? `Après ${presses}, ${label} passe à l'état ${level}` : `After ${presses}, ${label} goes ${level}`)
      : (fr ? `Après ${presses}, ${label} doit passer à l'état ${level}` : `After ${presses}, ${label} must go ${level}`),
  };
}

/**
 * Runs the program on the montage for a few simulated seconds, out of sight,
 * and records what the checks look at. It yields to the page between slices
 * so that the interface stays responsive.
 */
export async function observeBehaviour(
  montage: ArduinoMontage,
  hex: string,
  seconds = DEFAULT_BEHAVIOUR_SECONDS,
  yieldToPage: () => Promise<void> = () => new Promise(resolve => setTimeout(resolve, 0)),
  /** Also look at the circuit in the dark and in daylight. */
  watchLight = false,
): Promise<BehaviourObservation> {
  const levels = new Map<string, { high: boolean; since: number; highCycles: number; changes: number }>();
  const core = new ArduinoSimCore({
    montage,
    hex,
    locale: 'fr',
    seed: 1,
    onPinDrive: (pin, drive, cycles) => {
      const high = drive === PinDrive.OutputHigh;
      const state = levels.get(pin);
      if (!state) {
        levels.set(pin, { high, since: cycles, highCycles: 0, changes: 0 });
        return;
      }
      if (state.high === high) return;
      if (state.high) state.highCycles += cycles - state.since;
      state.high = high;
      state.since = cycles;
      state.changes++;
    },
  });
  const decoder = new TextDecoder();
  let serial = '';
  const end = Math.round(seconds * 1000 * CYCLES_PER_MILLI);
  const slice = 100 * CYCLES_PER_MILLI;
  for (let target = slice; ; target += slice) {
    core.runUntil(Math.min(target, end));
    serial += decoder.decode(core.takeSerialOutput(), { stream: true });
    if (target >= end) break;
    await yieldToPage();
  }
  const total = core.cycles;
  const pins: BehaviourObservation['pins'] = {};
  for (const [pin, state] of levels) {
    const highCycles = state.highCycles + (state.high ? total - state.since : 0);
    pins[pin] = { changes: state.changes, highShare: total > 0 ? highCycles / total : 0, endHigh: state.high };
  }
  const visuals = core.snapshot().componentVisuals;
  const servoAngles = montage.parts
    .filter(part => part.type === 'servo')
    .map(part => visuals[part.id]?.servoAngle)
    .filter((angle): angle is number => typeof angle === 'number');
  const meters = montage.parts.filter(part => part.type === 'multimeter')
    .map(part => ({ mode: METER_MODES[Math.round(Number(part.props?.dial ?? 0))] ?? 'V', value: visuals[part.id]?.meter?.value ?? null }));
  const ledsShown = montage.parts.filter(part => part.type === 'led').map(part => visuals[part.id]);
  const leds = {
    lit: ledsShown.filter(led => (led?.currentMa ?? 0) >= LIT_MA && !led?.overCurrent).length,
    tooMuch: ledsShown.filter(led => led?.overCurrent).length,
  };
  return { seconds, pins, serial, servoAngles, meters, leds, nightlight: watchLight ? await observeLight(montage, hex) : null };
}

/** Long enough for a lamp made patient by a capacitor. */
const LIGHT_SECONDS = 5;

/** The LEDs that light when the photoresistor is in the dark, then in daylight. */
async function observeLight(montage: ArduinoMontage, hex: string): Promise<BehaviourObservation['nightlight']> {
  if (!montage.parts.some(part => part.type === 'photoresistor')) return null;
  const litAt = async (light: number) => {
    const parts = montage.parts.map(part => (part.type === 'photoresistor' ? { ...part, props: { ...part.props, light } } : part));
    const { leds } = await observeBehaviour({ ...montage, parts }, hex, LIGHT_SECONDS);
    return leds!.lit;
  };
  return { dark: await litAt(5), day: await litAt(90) };
}

export function checkBehaviour(observation: BehaviourObservation, check: CheckpointCheck, locale: Locale): CheckOutcome | null {
  const fr = locale === 'fr';
  if (check.kind === 'pin') {
    const pin = observation.pins[check.pin];
    const label = /^\d+$/.test(check.pin) ? `D${check.pin}` : check.pin;
    if (check.expect === 'blinking') {
      // Two changes make one period.
      const hz = pin ? pin.changes / 2 / observation.seconds : 0;
      const min = check.minHz ?? 0.2;
      const max = check.maxHz ?? 1000;
      const ok = hz >= min && hz <= max;
      const range = `${min}–${max} Hz`;
      return {
        check,
        ok,
        message: ok
          ? (fr ? `${label} clignote (${hz.toFixed(1)} Hz)` : `${label} blinks (${hz.toFixed(1)} Hz)`)
          : hz === 0
            ? (fr ? `${label} doit clignoter (${range}) : elle ne change pas` : `${label} must blink (${range}): it does not change`)
            : (fr ? `${label} doit clignoter entre ${range} (mesuré : ${hz.toFixed(1)} Hz)` : `${label} must blink at ${range} (measured: ${hz.toFixed(1)} Hz)`),
      };
    }
    const wantHigh = check.expect === 'high';
    // "Steady": at the level for at least 90 % of the time, and there at the end.
    const share = pin ? (wantHigh ? pin.highShare : 1 - pin.highShare) : (wantHigh ? 0 : 1);
    const endOk = pin ? pin.endHigh === wantHigh : !wantHigh;
    const ok = share >= 0.9 && endOk;
    const level = wantHigh ? (fr ? 'haute' : 'HIGH') : (fr ? 'basse' : 'LOW');
    return {
      check,
      ok,
      message: ok
        ? (fr ? `${label} reste à l'état ${level}` : `${label} stays ${level}`)
        : (fr ? `${label} doit rester à l'état ${level}` : `${label} must stay ${level}`),
    };
  }
  if (check.kind === 'serial') {
    const ok = observation.serial.includes(check.contains);
    return {
      check,
      ok,
      message: ok
        ? (fr ? `Le moniteur série affiche « ${check.contains} »` : `The serial monitor shows "${check.contains}"`)
        : (fr ? `Le moniteur série doit afficher « ${check.contains} »` : `The serial monitor must show "${check.contains}"`),
    };
  }
  if (check.kind === 'servo') {
    const ok = observation.servoAngles.some(angle => Math.abs(angle - check.angle) <= check.tolerance);
    const measured = observation.servoAngles.length ? ` (${observation.servoAngles.map(a => `${Math.round(a)}°`).join(', ')})` : '';
    return {
      check,
      ok,
      message: ok
        ? (fr ? `Le servo est à ${check.angle}°` : `The servo is at ${check.angle}°`)
        : observation.servoAngles.length === 0
          ? (fr ? 'Ajoutez et branchez un servomoteur' : 'Add and connect a servo')
          : (fr ? `Le servo doit finir à ${check.angle}° ± ${check.tolerance}${measured}` : `The servo must end at ${check.angle}° ± ${check.tolerance}${measured}`),
    };
  }
  if (check.kind === 'meter') {
    const unit = { V: 'V', mA: 'mA', ohm: 'Ω' }[check.mode];
    const n = (value: number) => `${+value.toFixed(2)}`.replace('.', fr ? ',' : '.');
    const range = fr ? `entre ${n(check.min)} et ${n(check.max)} ${unit}` : `between ${n(check.min)} and ${n(check.max)} ${unit}`;
    const same = (observation.meters ?? []).filter(meter => meter.mode === check.mode);
    // The leads the other way round give the same value with a minus sign: it is right.
    const ok = same.some(({ value }) => value !== null && Math.abs(value) >= check.min && Math.abs(value) <= check.max);
    const read = same.map(({ value }) => (value === null ? 'OL' : `${n(value)} ${unit}`)).join(', ');
    const what = { V: fr ? 'une tension' : 'a voltage', mA: fr ? 'un courant' : 'a current', ohm: fr ? 'une résistance' : 'a resistance' }[check.mode];
    return {
      check,
      ok,
      message: ok
        ? (fr ? `Le multimètre lit ${what} ${range}` : `The multimeter reads ${what} ${range}`)
        : same.length === 0
          ? (fr ? `Ajoutez un multimètre réglé sur ${unit}` : `Add a multimeter set to ${unit}`)
          : (fr ? `Le multimètre doit lire ${what} ${range} (il lit ${read})` : `The multimeter must read ${what} ${range} (it reads ${read})`),
    };
  }
  if (check.kind === 'lit') {
    const { lit, tooMuch } = observation.leds ?? { lit: 0, tooMuch: 0 };
    const ok = lit >= check.min && tooMuch === 0;
    const count = fr ? `${check.min} LED allumée${check.min > 1 ? 's' : ''}` : `${check.min} LED${check.min > 1 ? 's' : ''} on`;
    return {
      check,
      ok,
      message: ok
        ? count
        : tooMuch > 0
          ? (fr ? 'Une LED reçoit trop de courant (plus de 20 mA)' : 'An LED gets too much current (more than 20 mA)')
          : (fr ? `Il faut ${count} (vous en avez ${lit})` : `${count} needed (you have ${lit})`),
    };
  }
  if (check.kind === 'nightlight') {
    const seen = observation.nightlight;
    const ok = !!seen && seen.dark > 0 && seen.day === 0;
    return {
      check,
      ok,
      message: ok
        ? (fr ? 'La LED s’allume dans le noir et s’éteint au jour' : 'The LED lights in the dark and goes out in daylight')
        : !seen
          ? (fr ? 'Ajoutez une photorésistance' : 'Add a photoresistor')
          : seen.dark === 0
            ? (fr ? 'La LED doit s’allumer dans le noir' : 'The LED must light in the dark')
            : (fr ? 'La LED doit s’éteindre en plein jour' : 'The LED must go out in daylight'),
    };
  }
  return null;
}

// --- The whole checkpoint ---------------------------------------------------------

export type CompileFn = (code: string) => Promise<{ ok: true; hex: string } | { ok: false; firstError: string }>;

export interface VerifyOptions {
  locale: Locale;
  compile: CompileFn;
  /** Indexes of the choices the learner ticked, when the checkpoint has a question. */
  answers?: number[];
  observe?: typeof observeBehaviour;
  /** How to look for a regular expression. The page does it apart, with a time limit. */
  match?: MatchFn;
}

/**
 * Runs every check of a checkpoint on the learner's montage. The program is
 * compiled only when a check needs it, and simulated only for behaviour checks.
 */
export async function verifyCheckpoint(
  checkpoint: CourseCheckpoint,
  montage: ArduinoMontage,
  options: VerifyOptions,
): Promise<CheckpointResult> {
  const { locale } = options;
  const fr = locale === 'fr';
  const outcomes: CheckOutcome[] = [];

  for (const check of checkpoint.checks) {
    if (MONTAGE_KINDS.includes(check.kind)) outcomes.push(checkMontage(montage, check, locale)!);
    else if (check.kind === 'code') {
      outcomes.push(check.regex && options.match
        ? await checkPattern(montage.code.text, check, locale, options.match)
        : checkCode(montage.code.text, check, locale));
    }
  }

  const needsProgram = checkpoint.checks.some(check => check.kind === 'compiles' || BEHAVIOUR_KINDS.includes(check.kind));
  if (needsProgram) {
    // Without a board there is no program: the circuit alone is run.
    const compiled = hasBoard(montage) || checkpoint.checks.some(check => check.kind === 'compiles')
      ? await options.compile(montage.code.text) : { ok: true as const, hex: NO_BOARD_HEX };
    for (const check of checkpoint.checks.filter(c => c.kind === 'compiles')) {
      outcomes.push({
        check,
        ok: compiled.ok,
        message: compiled.ok
          ? (fr ? 'Le programme compile' : 'The program compiles')
          : (fr ? `Le programme ne compile pas : ${compiled.firstError}` : `The program does not compile: ${compiled.firstError}`),
      });
    }
    const behaviour = checkpoint.checks.filter(check => BEHAVIOUR_KINDS.includes(check.kind));
    if (behaviour.length > 0) {
      if (!compiled.ok) {
        for (const check of behaviour) {
          outcomes.push({
            check,
            ok: false,
            message: fr ? 'Le comportement ne peut pas être vérifié tant que le programme ne compile pas' : 'The behaviour cannot be checked until the program compiles',
          });
        }
      } else {
        const seconds = checkpoint.seconds ?? DEFAULT_BEHAVIOUR_SECONDS;
        const watched = behaviour.filter(check => check.kind !== 'press');
        const observation = watched.length > 0
          ? await (options.observe ?? observeBehaviour)(montage, compiled.hex, seconds, undefined, watched.some(check => check.kind === 'nightlight'))
          : null;
        for (const check of behaviour) {
          // A run of its own: the other checks look at a circuit nobody touches.
          outcomes.push(check.kind === 'press'
            ? checkPress(await observePress(montage, compiled.hex, check, seconds), check, locale)
            : checkBehaviour(observation!, check, locale)!);
        }
      }
    }
  }

  let quiz: CheckpointResult['quiz'];
  if (checkpoint.quiz && checkpoint.quiz.choices.length > 0) {
    const answers = new Set(options.answers ?? []);
    const ok = checkpoint.quiz.choices.every((choice, index) => choice.correct === answers.has(index));
    quiz = { ok, explanation: checkpoint.quiz.explanation };
  }

  return {
    ok: outcomes.every(outcome => outcome.ok) && (quiz?.ok ?? true),
    outcomes,
    quiz,
  };
}

/** A new checkpoint, with an id unique enough inside one recording. */
export function newCheckpoint(t: number, title: string): CourseCheckpoint {
  return {
    id: `cp_${Math.round(t).toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    t: Math.round(t),
    title,
    instruction: '',
    checks: [],
    hints: [],
  };
}

/** Keeps only well-formed checkpoints, sorted by time: recordings come from files and the network. */
export function sanitizeCheckpoints(value: unknown, duration: number): CourseCheckpoint[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((cp): cp is CourseCheckpoint =>
      !!cp && typeof cp === 'object'
      && typeof cp.id === 'string' && typeof cp.t === 'number' && cp.t >= 0 && cp.t <= duration
      && typeof cp.title === 'string' && Array.isArray(cp.checks) && Array.isArray(cp.hints))
    .map(cp => ({ ...cp, hints: cp.hints.filter(h => typeof h === 'string').slice(0, 3) }))
    .sort((a, b) => a.t - b.t);
}
