import { describe, expect, it } from 'vitest';
import type { ArduinoMontage, ArduinoPart, ArduinoWire } from '~/types/arduino';
import { NO_BOARD_HEX } from '~/lib/arduino/bench';
import { runPreLaunchChecks } from '~/lib/arduino/circuit';
import { verifyCheckpoint } from '~/lib/arduino/course/checkpoints';
import { ArduinoSimCore } from '~/lib/arduino/sim/core';
import { exampleMontage } from './helpers';

/** Circuits without a board: batteries, multimeters, switches. */

let count = 0;
const part = (id: string, type: ArduinoPart['type'], props: ArduinoPart['props'] = {}): ArduinoPart => ({ id, type, x: 100 * ++count, y: 0, rot: 0, props });
const wire = (from: string, to: string): ArduinoWire => ({ id: `w${++count}`, from, to, color: '#000', bends: [] });
const circuit = (parts: ArduinoPart[], links: Array<[string, string]>): ArduinoMontage => ({
  format: 1, parts, wires: links.map(([from, to]) => wire(from, to)), code: { mode: 'text', text: '' },
});
function run(montage: ArduinoMontage) {
  const core = new ArduinoSimCore({ montage: JSON.parse(JSON.stringify(montage)) as ArduinoMontage, hex: NO_BOARD_HEX, locale: 'fr' });
  let cycles = 0;
  const show = (ms = 50) => {
    cycles += ms * 16_000;
    core.runUntil(cycles);
    return core.snapshot();
  };
  show();
  return { core, show };
}
const pile = (volts = 9) => part('p', 'battery', { volts });
const r = (id: string, ohms: number) => part(id, 'resistor', { ohms });
const meter = (dial: number, id = 'm') => part(id, 'multimeter', { dial });

describe('circuits without a board', () => {
  it('Ohm: the current is U / R', () => {
    const { show } = run(circuit([pile(), r('r1', 1000), meter(1)], [['p:+', 'r1:1'], ['r1:2', 'm:V'], ['m:COM', 'p:-']]));
    const seen = show().componentVisuals;
    expect(seen.m!.meter).toMatchObject({ text: '8.98', unit: 'mA' });
    expect(seen.p!.flow!['+']).toBeCloseTo(8.98, 1);
    expect(seen.r1!.flow!['1']).toBeCloseTo(-8.98, 1);
  });

  it('series: the voltages add up; the leads the other way round read a minus', () => {
    const { show } = run(circuit([pile(), r('r1', 1000), r('r2', 2000), meter(0, 'a'), meter(0, 'b')],
      [['p:+', 'r1:1'], ['r1:2', 'r2:1'], ['r2:2', 'p:-'], ['a:V', 'r1:1'], ['a:COM', 'r1:2'], ['b:COM', 'r2:1'], ['b:V', 'r2:2']]));
    const seen = show().componentVisuals;
    expect(seen.a!.meter!.text).toBe('3.00');
    expect(seen.b!.meter!.text).toBe('-6.00');
  });

  it('parallel: the currents add up', () => {
    const { show } = run(circuit([pile(), r('r1', 1000), r('r2', 1000), meter(1)],
      [['p:+', 'm:V'], ['m:COM', 'r1:1'], ['m:COM', 'r2:1'], ['r1:2', 'p:-'], ['r2:2', 'p:-']]));
    expect(show().componentVisuals.m!.meter!.value).toBeCloseTo(17.9, 1);
  });

  it('LEDs: in series, reversed, without a resistor', () => {
    const leds = (id: string) => part(id, 'led', { color: 'red' });
    const ok = run(circuit([pile(), r('r1', 220), leds('a'), leds('b'), leds('c')], [['p:+', 'r1:1'], ['r1:2', 'a:A'], ['a:C', 'b:A'], ['b:C', 'c:A'], ['c:C', 'p:-']])).show();
    expect(ok.componentVisuals.a!.currentMa).toBeCloseTo(3 / 281.5 * 1000, 0);
    const back = run(circuit([pile(), r('r1', 470), leds('a')], [['p:-', 'r1:1'], ['r1:2', 'a:A'], ['a:C', 'p:+']])).show();
    expect(back.componentVisuals.a!.brightness).toBe(0);
    const bare = run(circuit([pile(), leds('a')], [['p:+', 'a:A'], ['a:C', 'p:-']])).show();
    expect(bare.componentVisuals.a!.overCurrent).toBe(true);
  });

  it('a switch opens and closes the loop while it runs', () => {
    const { core, show } = run(circuit([pile(), r('r1', 1000), part('s', 'switch', { value: 0 }), meter(1)],
      [['p:+', 's:C'], ['s:2', 'r1:1'], ['r1:2', 'm:V'], ['m:COM', 'p:-']]));
    expect(show().componentVisuals.m!.meter!.text).toBe('0.00');
    core.updateSensor('s', { value: 1 });
    expect(show().componentVisuals.m!.meter!.value).toBeCloseTo(8.98, 1);
  });

  it('ohmmeter: a resistor, nothing, a wire, and a powered circuit', () => {
    const read = (dial: number, parts: ArduinoPart[], links: Array<[string, string]>) => run(circuit([meter(dial), ...parts], links)).show().componentVisuals.m!;
    expect(read(2, [r('r1', 4700)], [['m:V', 'r1:1'], ['m:COM', 'r1:2']]).meter).toMatchObject({ text: '4.70', unit: 'kΩ' });
    expect(read(2, [r('r1', 220)], [['m:V', 'r1:1'], ['m:COM', 'r1:2']]).meter).toMatchObject({ text: '220', unit: 'Ω' });
    expect(read(2, [], []).meter!.text).toBe('OL');
    const wired = read(3, [], [['m:V', 'm:COM']]);
    expect(wired.meter!.text).toBe('0.0');
    expect(wired.frequency).toBeGreaterThan(0);
    const live = read(2, [pile(), r('r1', 1000)], [['p:+', 'r1:1'], ['r1:2', 'p:-'], ['m:V', 'r1:1'], ['m:COM', 'r1:2']]);
    expect(live.meter!.text).toBe('Err');
  });

  it('too much: a resistor that gets hot, an ammeter across the battery, a short circuit', () => {
    const hot = run(circuit([pile(), r('r1', 100)], [['p:+', 'r1:1'], ['r1:2', 'p:-']])).show();
    expect(hot.componentVisuals.r1!.hot).toBe(true);
    expect(hot.problems.map(problem => problem.id)).toContain('rt:resistor-hot-r1');
    const fuse = run(circuit([pile(), meter(1)], [['p:+', 'm:V'], ['p:-', 'm:COM']])).show();
    expect(fuse.problems.map(problem => problem.id)).toContain('rt:meter-fuse-m');
    const short = runPreLaunchChecks(circuit([pile()], [['p:+', 'p:-']]), 'fr');
    expect(short.find(problem => problem.id === 'pre:short-p')?.severity).toBe('error');
    expect(runPreLaunchChecks(circuit([r('r1', 100)], []), 'fr').some(problem => problem.id === 'pre:no-source')).toBe(true);
  });

  it('batteries one after the other add up', () => {
    const { show } = run(circuit([part('p', 'battery', { volts: 1.5 }), part('q', 'battery', { volts: 3 }), meter(0)], [['p:+', 'q:-'], ['m:COM', 'p:-'], ['m:V', 'q:+']]));
    expect(show().componentVisuals.m!.meter!.text).toBe('4.50');
  });

  it('the example: nothing blocks it, and its LED lights once the switch is moved', () => {
    const montage = exampleMontage('ex-13-battery');
    expect(runPreLaunchChecks(montage, 'fr')).toEqual([]);
    const { core, show } = run(montage);
    expect(show().componentVisuals.led1!.brightness).toBeCloseTo(0, 5);
    core.updateSensor('int1', { value: 1 });
    expect(show().componentVisuals.mm1!.meter!.value).toBeCloseTo(14.2, 1);
  });

  it('a checkpoint reads the multimeter without compiling anything', async () => {
    const montage = exampleMontage('ex-13-battery');
    const compile = () => { throw new Error('nothing to compile'); };
    const checkpoint = { id: 'c', t: 0, title: '', instruction: '', hints: [], seconds: 1, checks: [{ kind: 'meter' as const, mode: 'mA' as const, min: 13, max: 15 }, { kind: 'lit' as const, min: 1 }] };
    const options = { locale: 'fr' as const, compile, answers: [], match: async () => true };
    expect((await verifyCheckpoint(checkpoint as never, montage, options as never)).ok).toBe(false);
    montage.parts.find(one => one.id === 'int1')!.props = { value: 1 };
    const result = await verifyCheckpoint(checkpoint as never, montage, options as never);
    expect(result.outcomes.map(outcome => outcome.message)).toEqual(['Le multimètre lit un courant entre 13 et 15 mA', '1 LED allumée']);
    expect(result.ok).toBe(true);
  });
});
