import { describe, expect, it } from 'vitest';
import type { ArduinoMontage, ArduinoPart, ArduinoWire } from '~/types/arduino';
import { NO_BOARD_HEX } from '~/lib/arduino/bench';
import { ArduinoSimCore } from '~/lib/arduino/sim/core';

/** Diodes, capacitors, transistors, regulator and relay, in circuits without a board. */

let count = 0;
const part = (id: string, type: ArduinoPart['type'], props: ArduinoPart['props'] = {}): ArduinoPart => ({ id, type, x: 100 * ++count, y: 0, rot: 0, props });
const wire = (from: string, to: string): ArduinoWire => ({ id: `w${++count}`, from, to, color: '#000', bends: [] });
/** `links`: groups of points joined together, `a b c`. */
function run(parts: ArduinoPart[], links: string[], step = 1) {
  const montage: ArduinoMontage = {
    format: 1, parts, code: { mode: 'text', text: '' },
    wires: links.flatMap((group) => {
      const [first, ...others] = group.split(' ');
      return others.map(other => wire(first!, other));
    }),
  };
  const core = new ArduinoSimCore({ montage, hex: NO_BOARD_HEX, locale: 'fr' });
  let cycles = 0;
  const show = (ms = 50) => {
    const end = cycles + ms * 16_000;
    while (cycles < end) core.runUntil(cycles = Math.min(end, cycles + step * 16_000));
    return core.snapshot();
  };
  /** The state of the instant: a first look closes the average. */
  const now = (ms = 50) => { show(ms); return show(1); };
  return { core, show, now, ids: () => core.snapshot().problems.map(problem => problem.id) };
}
const pile = (volts = 9) => part('p', 'battery', { volts });
const r = (id: string, ohms: number) => part(id, 'resistor', { ohms });
const volts = (id = 'm') => part(id, 'multimeter', { dial: 0 });
const read = (seen: ReturnType<ArduinoSimCore['snapshot']>, id = 'm') => seen.componentVisuals[id]!.meter!.value!;

describe('diodes', () => {
  it('lets the current through one way, and keeps 0.7 V', () => {
    const on = run([pile(), r('r1', 1000), part('d', 'diode'), volts()], ['p:+ d:A', 'd:K r1:1', 'r1:2 p:-', 'm:V d:A', 'm:COM d:K']).now();
    expect(read(on)).toBeCloseTo(0.7, 1);
    expect(on.componentVisuals.d!.currentMa).toBeCloseTo(8.3, 1);
    const off = run([pile(), r('r1', 1000), part('d', 'diode')], ['p:+ d:K', 'd:A r1:1', 'r1:2 p:-']).now();
    expect(off.componentVisuals.d!.currentMa).toBeLessThan(0.001);
  });

  it('a Zener diode holds its voltage whatever the battery', () => {
    for (const level of [9, 12]) {
      const seen = run([pile(level), r('r1', 470), part('z', 'zener', { volts: 5.1 }), volts()], ['p:+ r1:1', 'r1:2 z:K m:V', 'z:A p:- m:COM']).now();
      expect(read(seen)).toBeGreaterThan(5.05);
      expect(read(seen)).toBeLessThan(5.25);
    }
    // The other way round it is a plain diode.
    expect(read(run([pile(), r('r1', 470), part('z', 'zener', { volts: 5.1 }), volts()], ['p:+ r1:1', 'r1:2 z:A m:V', 'z:K p:- m:COM']).now())).toBeCloseTo(0.7, 1);
  });
});

describe('capacitors', () => {
  const rc = (uf: number, ohms: number) => [pile(), r('r1', ohms), part('c', 'capacitor', { uf }), volts()];
  const links = ['p:+ r1:1', 'r1:2 c:+ m:V', 'c:- p:- m:COM'];

  it('fills to 63 % in one time constant, and nearly full in five', () => {
    const { now } = run(rc(100, 10_000), links);
    expect(read(now(999))).toBeCloseTo(9 * 0.632, 1);
    expect(read(now(3999))).toBeCloseTo(9 * 0.9933, 1);
  });

  it('gives the same run whatever the size of the slices', () => {
    const one = run(rc(47, 4700), links, 1);
    const other = run(rc(47, 4700), links, 16);
    expect(read(one.now(160))).toBe(read(other.now(160)));
  });

  it('keeps an LED on when the battery is cut, then lets it go', () => {
    const { core, now } = run(
      [pile(), part('s', 'switch', { value: 1 }), r('r1', 1000), part('l', 'led', { color: 'red' }), part('c', 'capacitor', { uf: 1000 })],
      ['p:+ s:C', 's:2 c:+ r1:1', 'r1:2 l:A', 'l:C c:- p:-'],
    );
    now(500);
    core.updateSensor('s', { value: 0 });
    expect(now(300).componentVisuals.l!.currentMa).toBeGreaterThan(3);
    expect(now(6000).componentVisuals.l!.currentMa).toBeLessThan(0.1);
  });

  it('across a button, empties when it is pressed and fills again slowly: no bounce goes through', () => {
    const { core, now } = run([pile(), r('r1', 33_000), part('b', 'pushbutton'), part('c', 'capacitor', { uf: 1 }), volts()], ['p:+ r1:1', 'r1:2 b:1.l c:+ m:V', 'b:2.l c:- p:- m:COM']);
    expect(read(now(300))).toBeCloseTo(9, 0);
    core.setButtonPressed('b', true);
    expect(read(now(3))).toBeLessThan(0.05);
    core.setButtonPressed('b', false);
    expect(read(now(1))).toBeLessThan(1);
    expect(read(now(300))).toBeCloseTo(9, 0);
  });

  it('put straight on a battery is no lasting short circuit; reversed, it is reported', () => {
    expect(run([pile(), part('c', 'capacitor', { uf: 100 })], ['p:+ c:+', 'c:- p:-']).now(200).problems).toEqual([]);
    expect(run([pile(), part('c', 'capacitor', { uf: 100 })], ['p:+ c:-', 'c:+ p:-']).now(200).problems.map(problem => problem.id)).toEqual(['rt:capacitor-reversed-c']);
  });
});

describe('transistors', () => {
  const led = part('l', 'led', { color: 'red' });

  it('NPN: a small current in the base opens a larger one', () => {
    const seen = run([pile(), r('rb', 10_000), r('r1', 470), led, part('q', 'npn')], ['p:+ r1:1 rb:1', 'rb:2 q:B', 'r1:2 l:A', 'l:C q:C', 'q:E p:-']).now();
    expect(seen.componentVisuals.q!.currentMa).toBeCloseTo(14, 0);
    const off = run([pile(), r('rb', 10_000), r('r1', 470), led, part('q', 'npn')], ['p:+ r1:1', 'rb:1 p:-', 'rb:2 q:B', 'r1:2 l:A', 'l:C q:C', 'q:E p:-']).now();
    expect(off.componentVisuals.l!.currentMa).toBeLessThan(0.01);
  });

  it('NPN: with too little in the base, the current is 150 times it', () => {
    const seen = run([pile(), r('rb', 1_000_000), r('r1', 470), part('q', 'npn')], ['p:+ r1:1 rb:1', 'rb:2 q:B', 'r1:2 q:C', 'q:E p:-']).now();
    expect(seen.componentVisuals.q!.currentMa).toBeCloseTo(150 * 8.3e-3, 1);
  });

  it('NPN: no resistor on the base is reported', () => {
    expect(run([pile(), r('r1', 470), part('q', 'npn')], ['p:+ r1:1 q:B', 'r1:2 q:C', 'q:E p:-']).now().problems.map(problem => problem.id)).toContain('rt:base-q');
  });

  it('MOSFET: opened by a voltage, and a gate left in the air is reported', () => {
    const parts = () => [pile(), r('rg', 10_000), r('r1', 47), part('q', 'mosfet')];
    const seen = run(parts(), ['p:+ r1:1 q:G rg:1', 'rg:2 p:-', 'r1:2 q:D', 'q:S p:-']).now();
    expect(seen.componentVisuals.q!.currentMa).toBeCloseTo(185, -1);
    expect(seen.problems.map(problem => problem.id)).not.toContain('rt:gate-q');
    expect(run(parts(), ['p:+ r1:1', 'r1:2 q:D', 'q:S p:-']).now().problems.map(problem => problem.id)).toContain('rt:gate-q');
  });

  it('a night light: the photoresistor opens the transistor in the dark', () => {
    const lamp = (light: number) => run(
      [pile(), r('r2', 100_000), part('ldr', 'photoresistor', { light }), r('r1', 470), led, part('q', 'npn')],
      ['p:+ r1:1 r2:1', 'r2:2 q:B ldr:1', 'ldr:2 p:- q:E', 'r1:2 l:A', 'l:C q:C'],
    ).now().componentVisuals.l!.currentMa!;
    expect(lamp(5)).toBeGreaterThan(8);
    expect(lamp(90)).toBeLessThan(0.01);
  });
});

describe('regulator', () => {
  const parts = (level: number, ohms: number) => [pile(level), part('u', 'regulator', { volts: 5 }), r('r1', ohms), volts()];
  const links = ['p:+ u:IN', 'u:GND p:- r1:2 m:COM', 'u:OUT r1:1 m:V'];

  it('gives 5 V, whatever comes in and whatever is asked', () => {
    expect(read(run(parts(9, 1000), links).now())).toBeCloseTo(5, 1);
    expect(read(run(parts(12, 100), links).now())).toBeCloseTo(5, 1);
  });

  it('lacks voltage at its input, or heats up', () => {
    const low = run(parts(4.5, 1000), links).now();
    expect(read(low)).toBeCloseTo(3, 1);
    expect(low.problems.map(problem => problem.id)).toContain('rt:dropout-u');
    expect(run(parts(12, 22), links).now().problems.map(problem => problem.id)).toContain('rt:hot-u');
  });
});

describe('relay', () => {
  const parts = (diode: boolean) => [
    pile(4.5), part('s', 'switch', { value: 0 }), part('k', 'relay-coil'), ...(diode ? [part('d', 'diode')] : []),
    part('b', 'battery', { volts: 9 }), r('r1', 470), part('l', 'led', { color: 'red' }),
  ];
  const links = (diode: boolean) => ['p:+ s:C', `s:2 k:A1${diode ? ' d:K' : ''}`, `k:A2 p:-${diode ? ' d:A' : ''}`, 'b:+ k:COM', 'k:NO r1:1', 'r1:2 l:A', 'l:C b:-'];

  it('closes a second circuit that touches nothing of the first', () => {
    const { core, now } = run(parts(true), links(true));
    expect(now().componentVisuals.l!.currentMa).toBeLessThan(0.001);
    core.updateSensor('s', { value: 1 });
    const on = now();
    expect(on.componentVisuals.k!.relayOn).toBe(true);
    expect(on.componentVisuals.l!.currentMa).toBeGreaterThan(10);
    core.updateSensor('s', { value: 0 });
    const off = now();
    expect(off.componentVisuals.l!.currentMa).toBeLessThan(0.001);
    expect(off.problems).toEqual([]);
  });

  it('without its diode, the spike of the coil is reported', () => {
    const { core, now } = run(parts(false), links(false));
    core.updateSensor('s', { value: 1 });
    now();
    core.updateSensor('s', { value: 0 });
    expect(now().problems.map(problem => problem.id)).toEqual(['rt:kickback-k']);
  });
});
