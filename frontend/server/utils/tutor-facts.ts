import type { ArduinoMontage } from '../../app/types/arduino';
import { buildCircuitTopology, runPreLaunchChecks } from '../../app/lib/arduino/circuit';

/**
 * What the server can say for certain about a circuit and its program, given to
 * the tutor so that it does not guess. Pure (tests/school/tutor.test.ts).
 */

export interface PinUse {
  pin: string;
  /** Lines of the program that use it, from 1. */
  lines: number[];
  /** Line of the constant that holds its number. */
  constant?: number;
}

export interface CircuitFacts {
  /** The facts, in words. */
  lines: string[];
  /** Pins the program uses where nothing is wired. */
  unwired: PinUse[];
  /** Pins wired to something that the program never uses. */
  idle: Array<{ pin: string; wires: string[]; parts: string[] }>;
  /** LEDs with nothing to limit their current. */
  bareLeds: string[];
}

const PIN = /^(\d|1[0-3]|A[0-5])$/;
const CALLS = /\b(pinMode|digitalWrite|digitalRead|analogWrite|analogRead|tone|noTone|pulseIn|attach|digitalPinToInterrupt)\s*\(\s*(\w+)/g;
const CONSTANTS = [
  /^\s*(?:(?:static|const|constexpr|unsigned)\s+)*(?:int|byte|uint8_t|short|long|char)\s+(\w+)\s*=\s*(\w+)\s*;/,
  /^\s*#define\s+(\w+)\s+(\w+)\s*$/,
];

function pinNamed(text: string, analog = false): string | null {
  if (text === 'LED_BUILTIN') return '13';
  const number = /^\d+$/.test(text) ? Number(text) : null;
  const name = number === null ? text : analog && number < 6 ? `A${number}` : number > 13 && number < 20 ? `A${number - 14}` : String(number);
  return PIN.test(name) ? name : null;
}

/** The pins a program uses, or null for `all` when one of them could not be read. */
export function programPins(code: string): { pins: PinUse[]; complete: boolean } {
  const text = code.replace(/\/\*[\s\S]*?\*\//g, comment => comment.replace(/[^\n]/g, ' ')).replace(/\/\/.*/g, '');
  const constants = new Map<string, { value: string; line: number }>();
  const uses = new Map<string, PinUse>();
  let complete = true;
  const lines = text.split('\n');
  lines.forEach((line, index) => {
    for (const pattern of CONSTANTS) {
      const found = pattern.exec(line);
      if (found) constants.set(found[1]!, { value: found[2]!, line: index + 1 });
    }
  });
  lines.forEach((line, index) => {
    for (const [, call, name] of line.matchAll(CALLS)) {
      const constant = constants.get(name!);
      const pin = pinNamed(constant?.value ?? name!, call === 'analogRead');
      if (!pin) {
        complete = false;
        continue;
      }
      const use = uses.get(pin) ?? { pin, lines: [], ...(constant ? { constant: constant.line } : {}) };
      if (!use.lines.includes(index + 1)) use.lines.push(index + 1);
      uses.set(pin, use);
    }
  });
  return { pins: [...uses.values()], complete };
}

/** Expects a montage already checked (`montageOk`). */
export function circuitFacts(montage: ArduinoMontage): CircuitFacts {
  const code = montage.code.text;
  const board = montage.parts.find(part => part.type === 'arduino-uno')?.id ?? 'uno';
  const breadboards = new Set(montage.parts.filter(part => part.type === 'breadboard-400').map(part => part.id));
  const { pinToNode, nodeToPins } = buildCircuitTopology(montage.parts, montage.wires);

  /** The pins joined to this one, the holes of the breadboards left out. */
  const joined = (ref: string) => (nodeToPins.get(pinToNode.get(ref) ?? -1) ?? []).filter(pin => !breadboards.has(pin.split(':')[0]!));
  const boardPins = (ref: string) => joined(ref).filter(pin => pin.startsWith(`${board}:`)).map(pin => pin.slice(board.length + 1));
  const others = (pin: string) => [...new Set(joined(`${board}:${pin}`).map(ref => ref.split(':')[0]!).filter(id => id !== board))];

  const { pins, complete } = programPins(code);
  // The built-in LED needs no wire.
  const unwired = pins.filter(use => others(use.pin).length === 0 && !/\bLED_BUILTIN\b/.test(code));
  const used = new Set(pins.map(use => use.pin));
  // The serial link and the I2C display use theirs without naming them.
  if (/\bSerial\b/.test(code)) used.add('0').add('1');
  if (/\b(Wire|LiquidCrystal_I2C)\b/.test(code)) used.add('A4').add('A5');
  const all = [...Array.from({ length: 14 }, (_, i) => String(i)), ...Array.from({ length: 6 }, (_, i) => `A${i}`)];
  const idle = !complete || !code.trim() ? [] : all.filter(pin => !used.has(pin) && others(pin).length > 0).map(pin => ({
    pin,
    parts: others(pin),
    wires: montage.wires.filter(wire => wire.from === `${board}:${pin}` || wire.to === `${board}:${pin}`).map(wire => wire.id),
  }));
  const ground = (ref: string) => boardPins(ref).some(pin => pin.startsWith('GND'));
  const source = (ref: string) => boardPins(ref).some(pin => !pin.startsWith('GND'));
  const bareLeds = montage.parts.filter(part => part.type === 'led')
    .filter(({ id }) => (source(`${id}:A`) && ground(`${id}:C`)) || (source(`${id}:C`) && ground(`${id}:A`)))
    .map(part => part.id);

  const props = (values: object | undefined) => Object.entries(values ?? {}).filter(([key]) => key !== 'locked').map(([key, value]) => `${key}=${value}`).join(', ');
  const nets = [...nodeToPins.keys()].map(node => (nodeToPins.get(node) ?? []).filter(pin => !breadboards.has(pin.split(':')[0]!))).filter(net => net.length > 1);
  return {
    unwired,
    idle,
    bareLeds,
    lines: [
      `Composants : ${montage.parts.map(part => `${part.id} (${part.type}${props(part.props) && ` ${props(part.props)}`})`).join(', ') || 'aucun'}.`,
      ...nets.map(net => `Reliés ensemble : ${net.join(', ')}.`),
      ...unwired.map(use => `Le programme utilise la broche ${use.pin} (ligne ${use.lines.join(', ')}), où rien n’est branché.`),
      ...idle.map(({ pin, parts }) => `La broche ${pin} est reliée à ${parts.join(', ')}, mais le programme ne l’utilise pas.`),
      ...bareLeds.map(id => `${id} est reliée à la carte sans résistance : son courant n’est pas limité.`),
      ...runPreLaunchChecks(montage, 'fr').map(problem => problem.message),
    ],
  };
}
