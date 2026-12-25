/**
 * Checkpoints of the replayable courses: each kind of check, on the examples
 * of the workshop, with their real compiled programs.
 */
import { describe, expect, it } from 'vitest';
import { buildCircuitTopology } from '~/lib/arduino/circuit';
import {
  checkCode,
  checkMontage,
  newCheckpoint,
  observeBehaviour,
  sanitizeCheckpoints,
  stripComments,
  verifyCheckpoint,
  type CompileFn,
  type CourseCheckpoint,
} from '~/lib/arduino/course/checkpoints';
import { compileHex, exampleMontage } from './helpers';

const compile: CompileFn = async (code) => {
  try {
    return { ok: true, hex: await compileHex(code) };
  } catch (error) {
    return { ok: false, firstError: String(error) };
  }
};

describe('checks on the montage', () => {
  it('finds components, counts them, and reads resistor values', () => {
    const montage = exampleMontage('ex-02-pwm-led');
    expect(checkMontage(montage, { kind: 'part', partType: 'led', min: 1 }, 'en')!.ok).toBe(true);
    const two = checkMontage(montage, { kind: 'part', partType: 'led', min: 2 }, 'en')!;
    expect(two.ok).toBe(false);
    expect(two.message).toContain('you have 1');
    expect(checkMontage(montage, { kind: 'part', partType: 'servo', min: 1 }, 'fr')!.message).toMatch(/^Ajoutez/);
    expect(checkMontage(montage, { kind: 'resistor', minOhms: 200, maxOhms: 330 }, 'en')!.ok).toBe(true);
    expect(checkMontage(montage, { kind: 'resistor', minOhms: 1000, maxOhms: 10_000 }, 'en')!.ok).toBe(false);
  });

  it('follows wires and breadboard strips to tell whether two points are connected', () => {
    const montage = exampleMontage('ex-02-pwm-led');
    const topo = buildCircuitTopology(montage.parts, montage.wires);
    // Whatever pin of a component shares pin 9's node: the check must see the link.
    const node = topo.pinToNode.get('uno:9')!;
    const linked = topo.nodeToPins.get(node)!.find(ref => /^(led1|r1):/.test(ref))!;
    expect(linked).toBeDefined();
    const [partId, pin] = linked.split(':') as [string, string];
    const partType = montage.parts.find(part => part.id === partId)!.type;
    expect(checkMontage(montage, { kind: 'link', a: { partType: 'arduino-uno', pin: '9' }, b: { partType, pin } }, 'en')!.ok).toBe(true);
    const missing = checkMontage(montage, { kind: 'link', a: { partType: 'arduino-uno', pin: '13' }, b: { partType, pin } }, 'en')!;
    expect(missing.ok).toBe(false);
    expect(missing.message).toMatch(/^Connect /);
  });
});

describe('checks on the program', () => {
  it('ignores comments and spacing', () => {
    expect(stripComments('a(); // b();\n/* c(); */ d();')).not.toContain('b()');
    const code = 'void loop() {\n  // digitalWrite(12, HIGH);\n  digitalWrite( 13 ,HIGH );\n}';
    expect(checkCode(code, { kind: 'code', pattern: 'digitalWrite(13, HIGH)', label: 'digitalWrite' }, 'en').ok).toBe(true);
    expect(checkCode(code, { kind: 'code', pattern: 'digitalWrite(12, HIGH)', label: 'digitalWrite' }, 'en').ok).toBe(false);
    expect(checkCode(code, { kind: 'code', pattern: 'for\\s*\\(', regex: true, label: 'a for loop' }, 'en').ok).toBe(false);
    expect(checkCode(code, { kind: 'code', pattern: '[', regex: true, label: 'broken' }, 'en').ok).toBe(false);
  });
});

describe('checks on the behaviour', () => {
  it('measures a blinking pin, a steady pin and the serial text', async () => {
    const blink = exampleMontage('ex-01-blink');
    const observation = await observeBehaviour(blink, await compileHex(blink.code.text), 3);
    // 500 ms on, 500 ms off: 1 Hz, high half of the time.
    expect(observation.pins['13']!.changes / 2 / 3).toBeCloseTo(1, 0);
    expect(observation.pins['13']!.highShare).toBeGreaterThan(0.4);

    const pot = exampleMontage('ex-06-potentiometer');
    const serial = await observeBehaviour(pot, await compileHex(pot.code.text), 1.5);
    expect(serial.serial).toContain('A0 = ');
  });

  it('reads the servo angle', async () => {
    const servo = exampleMontage('ex-10-servo');
    const observation = await observeBehaviour(servo, await compileHex(servo.code.text), 2);
    expect(observation.servoAngles.length).toBe(1);
    expect(observation.servoAngles[0]).toBeGreaterThanOrEqual(0);
    expect(observation.servoAngles[0]).toBeLessThanOrEqual(180);
  });
});

describe('a whole checkpoint', () => {
  it('passes when every check passes, and lists what is missing otherwise', async () => {
    const blink = exampleMontage('ex-01-blink');
    const checkpoint: CourseCheckpoint = {
      ...newCheckpoint(12_000, 'Blink'),
      checks: [
        { kind: 'compiles' },
        { kind: 'code', pattern: 'pinMode(13, OUTPUT)', label: 'pinMode(13, OUTPUT)' },
        { kind: 'pin', pin: '13', expect: 'blinking', minHz: 0.5, maxHz: 2 },
      ],
      quiz: {
        question: 'How long is the LED on?',
        choices: [{ text: '500 ms', correct: true }, { text: '1 s', correct: false }],
        explanation: 'delay(500) after HIGH.',
      },
    };
    const passed = await verifyCheckpoint(checkpoint, blink, { locale: 'en', compile, answers: [0] });
    expect(passed.ok).toBe(true);
    expect(passed.outcomes.every(o => o.ok)).toBe(true);

    const wrongAnswer = await verifyCheckpoint(checkpoint, blink, { locale: 'en', compile, answers: [0, 1] });
    expect(wrongAnswer.ok).toBe(false);
    expect(wrongAnswer.quiz?.ok).toBe(false);

    // A program that keeps the LED on: the pin check fails, the others pass.
    const steady = structuredClone(blink);
    steady.code.text = 'void setup() {\n  pinMode(13, OUTPUT);\n  digitalWrite(13, HIGH);\n}\n\nvoid loop() {\n}\n';
    const failed = await verifyCheckpoint(checkpoint, steady, { locale: 'fr', compile, answers: [0] });
    expect(failed.ok).toBe(false);
    expect(failed.outcomes.filter(o => !o.ok).map(o => o.check.kind)).toEqual(['pin']);
    expect(failed.outcomes.find(o => !o.ok)!.message).toContain('doit clignoter');

    const steadyHigh = await verifyCheckpoint(
      { ...checkpoint, quiz: undefined, checks: [{ kind: 'pin', pin: '13', expect: 'high' }] },
      steady,
      { locale: 'en', compile },
    );
    expect(steadyHigh.ok).toBe(true);
  });

  it('does not simulate a program that does not compile', async () => {
    const broken = exampleMontage('ex-01-blink');
    broken.code.text = 'void setup() {';
    let observed = false;
    const result = await verifyCheckpoint(
      { ...newCheckpoint(0, 'x'), checks: [{ kind: 'compiles' }, { kind: 'serial', contains: 'hi' }] },
      broken,
      {
        locale: 'en',
        compile: async () => ({ ok: false, firstError: 'expected }' }),
        observe: async () => {
          observed = true;
          throw new Error('should not run');
        },
      },
    );
    expect(observed).toBe(false);
    expect(result.ok).toBe(false);
    expect(result.outcomes.map(o => o.ok)).toEqual([false, false]);
  });

  it('keeps only well-formed checkpoints from a file', () => {
    const good = newCheckpoint(5000, 'ok');
    const list = sanitizeCheckpoints([{ ...good, hints: ['a', 'b', 'c', 'd'] }, { id: 1 }, { ...good, id: 'late', t: 99_999 }], 10_000);
    expect(list.map(cp => cp.id)).toEqual([good.id]);
    expect(list[0]!.hints).toHaveLength(3);
  });
});
