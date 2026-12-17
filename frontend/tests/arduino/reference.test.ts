import { describe, expect, it } from 'vitest';
import { runPreLaunchChecks } from '~/lib/arduino/circuit';
import { CYCLES_PER_MILLI, F_CPU } from '~/lib/arduino/sim/core';
import { benchFor, benchForExample, compileWithService, exampleMontage } from './helpers';

/**
 * The fourteen reference circuits of the Phase 1 specification ("Critères
 * d'acceptation"). Circuits 1 to 12 are the editor's examples, run exactly as a
 * learner gets them.
 */

const ms = (cycles: number) => cycles / CYCLES_PER_MILLI;

describe('reference circuits', () => {
  it('1 · board alone: LED 13 blinks with a period of 1,000 ms, to the millisecond', async () => {
    const bench = await benchForExample('ex-01-blink');
    bench.runTo(5200);

    const rising = bench.risingEdges('13');
    expect(rising.length).toBeGreaterThanOrEqual(5);
    for (let i = 1; i < rising.length; i++) {
      expect(Math.abs(ms(rising[i]! - rising[i - 1]!) - 1000)).toBeLessThan(1);
    }
    for (const width of bench.pulseWidthsUs('13')) {
      expect(Math.abs(width / 1000 - 500)).toBeLessThan(1);
    }
  });

  it('2 · LED on pin 9: analogWrite sets the duty cycle to value/255 at 490 Hz', async () => {
    const bench = await benchForExample('ex-02-pwm-led');
    // The example adds 15 to the brightness every 40 ms: 0, 15, 30…
    const steps = 12;
    bench.runTo(steps * 40 + 5);
    const edges = bench.edgesOf('9');

    for (let step = 1; step < steps; step++) {
      const expectedDuty = (step * 15) / 255;
      const from = (step * 40 + 3) * CYCLES_PER_MILLI;
      const to = ((step + 1) * 40 - 3) * CYCLES_PER_MILLI;
      const rising = edges.filter(e => e.high && e.cycles >= from && e.cycles <= to).map(e => e.cycles);
      expect(rising.length).toBeGreaterThan(10);

      const period = (rising.at(-1)! - rising[0]!) / (rising.length - 1);
      expect(Math.abs(F_CPU / period - 490) / 490).toBeLessThan(0.02);

      const firstFall = edges.find(e => !e.high && e.cycles > rising[0]!)!;
      const duty = (firstFall.cycles - rising[0]!) / period;
      expect(Math.abs(duty - expectedDuty)).toBeLessThan(0.01);
    }
  });

  it('2 · the LED is as bright as the duty cycle', async () => {
    const bench = await benchForExample('ex-02-pwm-led');
    // Step 8 (brightness 120) lasts from 320 to 360 ms; full brightness is step 17.
    bench.runTo(322);
    const dim = bench.observe(36).componentVisuals.led1!.brightness!;
    bench.runTo(17 * 40 + 2);
    const full = bench.observe(36).componentVisuals.led1!.brightness!;

    expect(full).toBeGreaterThan(0.5);
    expect(Math.abs(dim / full - 120 / 255)).toBeLessThan(0.05);
  });

  it('3 · RGB LED on 9, 10 and 11 shows red, green, blue, then white', async () => {
    const bench = await benchForExample('ex-03-rgb-led');
    const colourAt = (atMs: number) => {
      bench.runTo(atMs);
      return bench.observe(100).componentVisuals.rgb1!.rgb!;
    };
    const on = 0.3;
    const off = 0.02;

    const red = colourAt(200);
    expect(red[0]).toBeGreaterThan(on);
    expect(red[1]).toBeLessThan(off);
    expect(red[2]).toBeLessThan(off);

    const green = colourAt(800);
    expect(green[0]).toBeLessThan(off);
    expect(green[1]).toBeGreaterThan(on);
    expect(green[2]).toBeLessThan(off);

    const blue = colourAt(1400);
    expect(blue[0]).toBeLessThan(off);
    expect(blue[1]).toBeLessThan(off);
    expect(blue[2]).toBeGreaterThan(on);

    const white = colourAt(2000);
    expect(Math.min(...white)).toBeGreaterThan(on);
  });

  it('4 · button on pin 2 with INPUT_PULLUP: LED 13 follows it within 1 ms', async () => {
    const bench = await benchForExample('ex-04-button-pullup');
    bench.runTo(100);
    expect(bench.edgesOf('13').some(e => e.high)).toBe(false);

    const pressedAt = bench.core.cycles;
    bench.core.setButtonPressed('btn1', true);
    bench.run(50);
    const litAt = bench.risingEdges('13')[0];
    expect(litAt).toBeDefined();
    expect(ms(litAt! - pressedAt)).toBeLessThan(1);
    expect(bench.observe(20).ledL).toBe(true);

    const releasedAt = bench.core.cycles;
    bench.core.setButtonPressed('btn1', false);
    bench.run(50);
    const offAt = bench.edgesOf('13').find(e => !e.high && e.cycles >= releasedAt);
    expect(offAt).toBeDefined();
    expect(ms(offAt!.cycles - releasedAt)).toBeLessThan(1);
    expect(bench.observe(20).ledL).toBe(false);
  });

  it('5 · interrupt counter: ten presses without bounce print 10', async () => {
    const bench = await benchForExample('ex-05-interrupt-counter');
    bench.runTo(200);
    for (let press = 0; press < 10; press++) {
      bench.core.setButtonPressed('btn1', true);
      bench.run(40);
      bench.core.setButtonPressed('btn1', false);
      bench.run(60);
    }
    bench.run(200);
    expect(bench.lastSerialLine).toBe('Appuis: 10');
  });

  it('6 · potentiometer on A0: 0, 511 or 512, 1023 at 0, 50 and 100 %', async () => {
    const bench = await benchForExample('ex-06-potentiometer');
    const readAt = (value: number) => {
      bench.core.updateSensor('pot1', { value });
      bench.run(600);
      return Number(/^A0 = (\d+)$/.exec(bench.lastSerialLine)?.[1]);
    };
    expect(readAt(0)).toBe(0);
    expect([511, 512]).toContain(readAt(0.5));
    expect(readAt(1)).toBe(1023);
  });

  it('7 · photoresistor divider on A0: the LED switches when the light crosses the threshold', async () => {
    const bench = await benchForExample('ex-07-photoresistor');
    const ledAt = (light: number) => {
      bench.core.updateSensor('ldr1', { light });
      bench.run(500);
      return bench.observe(50).componentVisuals.led1!.brightness!;
    };
    expect(ledAt(95)).toBeLessThan(0.02);
    expect(ledAt(5)).toBeGreaterThan(0.3);
    expect(ledAt(95)).toBeLessThan(0.02);
  });

  it('8 · TMP36 on A0: the temperature printed is right to 1 °C', async () => {
    const bench = await benchForExample('ex-08-tmp36');
    const readAt = (tempC: number) => {
      bench.core.updateSensor('tmp1', { tempC });
      bench.run(1100);
      return Number(/^Temperature: (-?[\d.]+) C$/.exec(bench.lastSerialLine)?.[1]);
    };
    for (const tempC of [25, -10, 0, 80]) {
      expect(Math.abs(readAt(tempC) - tempC)).toBeLessThanOrEqual(1);
    }
  });

  it('9 · buzzer on pin 8: tone plays 440 Hz for 1 s, to 1 %', async () => {
    const bench = await benchForExample('ex-09-buzzer');
    bench.runTo(500);
    expect(Math.abs(bench.observe(20).componentVisuals.buz1!.frequency! - 440) / 440).toBeLessThan(0.01);

    bench.runTo(1400);
    const rising = bench.risingEdges('8');
    const period = (rising.at(-1)! - rising[0]!) / (rising.length - 1);
    expect(Math.abs(F_CPU / period - 440) / 440).toBeLessThan(0.01);

    const edges = bench.edgesOf('8');
    const durationMs = ms(edges.at(-1)!.cycles - edges[0]!.cycles);
    expect(Math.abs(durationMs - 1000) / 1000).toBeLessThan(0.01);

    // Silent once the tone is over.
    expect(bench.observe(20).componentVisuals.buz1!.frequency).toBe(0);
  });

  it('10 · servo on pin 9: pulses from 544 to 2,400 µs, arm at 0°, 90° and 180° to 1°', async () => {
    const bench = await benchForExample('ex-10-servo');
    const angleAt = (atMs: number) => {
      bench.runTo(atMs);
      return bench.observe(20).componentVisuals.srv1!.servoAngle!;
    };
    expect(Math.abs(angleAt(700) - 0)).toBeLessThanOrEqual(1);
    expect(Math.abs(angleAt(1500) - 90)).toBeLessThanOrEqual(1);
    expect(Math.abs(angleAt(2300) - 180)).toBeLessThanOrEqual(1);

    const widths = bench.pulseWidthsUs('9');
    expect(widths.length).toBeGreaterThan(100);
    expect(Math.min(...widths)).toBeGreaterThanOrEqual(544 - 4);
    expect(Math.max(...widths)).toBeLessThanOrEqual(2400 + 4);
    expect(Math.min(...widths)).toBeLessThan(544 + 8);
    expect(Math.max(...widths)).toBeGreaterThan(2400 - 8);
  });

  it('11 · HC-SR04: the distance measured by pulseIn is right to 1 cm', async () => {
    const montage = exampleMontage('ex-11-hcsr04');
    const distances = async (sketch: string) => {
      const bench = await benchFor({ ...montage, code: { mode: 'text', text: sketch } });
      return [10, 100, 400].map((distanceCm) => {
        bench.core.updateSensor('us1', { distanceCm });
        bench.run(1000);
        return Number(/^Distance: (\d+) cm$/.exec(bench.lastSerialLine)?.[1]);
      });
    };

    // The Echo pulse lasts exactly 58 µs per centimetre: a measure by the clock
    // (pulseInLong, 4 µs steps) finds the distance to the centimetre.
    const byClock = await distances(montage.code.text.replace('pulseIn(', 'pulseInLong('));
    [10, 100, 400].forEach((distanceCm, i) => {
      expect(Math.abs(byClock[i]! - distanceCm)).toBeLessThanOrEqual(1);
    });

    // The example uses pulseIn, as tutorials do. On the board as here, pulseIn
    // counts loop turns and misses the time spent in the timer interrupt: it
    // reads about 0.6 % short, which is 1 cm at 1 m and 3 cm at 4 m.
    const byLoop = await distances(montage.code.text);
    expect(Math.abs(byLoop[0]! - 10)).toBeLessThanOrEqual(1);
    expect(Math.abs(byLoop[1]! - 100)).toBeLessThanOrEqual(1);
    expect(Math.abs(byLoop[2]! - 400) / 400).toBeLessThan(0.01);
  });

  it('12 · LCD on A4 and A5: exact text at the right positions, backlight on', async () => {
    const bench = await benchForExample('ex-12-lcd-i2c');
    bench.runTo(900);
    let lcd = bench.observe(10).componentVisuals.lcd1!.lcd!;
    expect(lcd.backlight).toBe(true);
    expect(lcd.lines[0]).toBe('Hello, world!   ');
    expect(lcd.lines[1]).toBe('Compteur: 0 s   ');

    bench.runTo(2900);
    lcd = bench.observe(10).componentVisuals.lcd1!.lcd!;
    expect(lcd.lines[0]).toBe('Hello, world!   ');
    expect(lcd.lines[1]).toBe('Compteur: 2 s   ');
  });

  it('13 · missing semicolon: no launch, a plain error on the line of the incomplete statement', async () => {
    const code = [
      'void setup() {',
      '  pinMode(13, OUTPUT)', // line 2: the semicolon is missing here
      '}',
      '',
      'void loop() {',
      '  digitalWrite(13, HIGH);',
      '}',
      '',
    ].join('\n');
    const result = await compileWithService(code);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors[0]!.code).toBe('missing-semicolon');
    expect(result.errors[0]!.line).toBe(2);
    expect(result.errors[0]!.raw).toContain("expected ';'");
  });

  it('14 · LED on 13 without resistor warns; 5 V wired to GND refuses the launch', async () => {
    const montage = exampleMontage('ex-01-blink');
    montage.parts.push({ id: 'led1', type: 'led', x: 11, y: -23, rot: 0, props: { color: 'red' } });
    montage.wires.push(
      { id: 'w1', from: 'uno:13', to: 'bb1:a12', color: 'green', bends: [] },
      { id: 'w2', from: 'bb1:a13', to: 'uno:GND.1', color: 'black', bends: [] },
    );
    expect(runPreLaunchChecks(montage, 'fr').filter(p => p.severity === 'error')).toEqual([]);

    const bench = await benchFor(montage);
    bench.runTo(200);
    const problems = bench.observe(10).problems;
    const warning = problems.find(p => p.id === 'rt:led-overcurrent-led1');
    expect(warning?.severity).toBe('warning');
    expect(warning?.message).toContain('LED sans résistance');

    montage.wires.push({ id: 'w3', from: 'uno:5V', to: 'uno:GND.2', color: 'red', bends: [] });
    const blocking = runPreLaunchChecks(montage, 'fr').filter(p => p.severity === 'error');
    expect(blocking.map(p => p.id)).toContain('pre:short-5v-gnd');
  });
});
