import { describe, expect, it } from 'vitest';
import { ARDUINO_EXAMPLES } from '~/lib/arduino/examples';
import { ArduinoSimCore, CYCLES_PER_MILLI } from '~/lib/arduino/sim/core';
import { compileSteps, compileWithService } from './helpers';
import { bench, lineOf, Walk, walk } from './step-walk';

/** In which order a program run line by line goes through its lines, and where it stops. */

const button = () => bench([{ id: 'btn1', type: 'pushbutton', x: 0, y: -20, rot: 0 }] as never, [['uno1:2', 'btn1:1.l'], ['btn1:2.l', 'uno1:GND.1']]);

describe('the order of the lines', () => {
  it('37. takes only the branch that is right', async () => {
    const at = await walk('int n = 7;\nvoid setup() {\n  if (n > 10) {\n    n = 1;\n  } else if (n > 5) {\n    n = 2;\n  } else {\n    n = 3;\n  }\n  n++;\n}\nvoid loop() {}\n');
    expect(at.lines(5)).toEqual([3, 5, 6, 10, 11]);
  });
  it('38. goes round a for, and leaves it after its last test', async () => {
    const at = await walk('int s = 0;\nvoid setup() {\n  for (int i = 0; i < 3; i++) {\n    s += i;\n  }\n  s = 9;\n}\nvoid loop() {}\n');
    expect(at.lines(9)).toEqual([3, 4, 3, 4, 3, 4, 3, 6, 7]);
  });
  it('39. goes round a while', async () => {
    const at = await walk('int n = 2;\nvoid setup() {\n  while (n > 0) {\n    n--;\n  }\n  n = 5;\n}\nvoid loop() {}\n');
    expect(at.lines(7)).toEqual([3, 4, 3, 4, 3, 6, 7]);
  });
  it('40. does the body of a do while before its test', async () => {
    const at = await walk('int n = 0;\nvoid setup() {\n  do {\n    n++;\n  } while (n < 2);\n  n = 5;\n}\nvoid loop() {}\n');
    expect(at.lines(6)).toEqual([4, 5, 4, 5, 6, 7]);
  });
  it('41. goes to the right case of a switch, and falls into the next one without a break', async () => {
    const at = await walk('int n = 2;\nint s = 0;\nvoid setup() {\n  switch (n) {\n    case 1:\n      s = 1;\n      break;\n    case 2:\n      s = 2;\n    case 3:\n      s += 3;\n      break;\n    default:\n      s = 9;\n  }\n  s++;\n}\nvoid loop() {}\n');
    expect(at.lines(5)).toEqual([4, 9, 11, 16, 17]);
    expect(at.value('s')).toBe('6');
  });
  it('42. obeys break and continue', async () => {
    const code = 'int s = 0;\nvoid setup() {\n  for (int i = 0; i < 9; i++) {\n    if (i == 1) {\n      continue;\n    }\n    if (i == 3) {\n      break;\n    }\n    s += 10;\n  }\n}\nvoid loop() {}\n';
    const at = (await walk(code)).to(12);
    expect(at.value('s')).toBe('20');
  });
  it('43. goes through loops one inside another as many times as they turn', async () => {
    const code = 'int s = 0;\nvoid setup() {\n  for (int i = 0; i < 3; i++) {\n    for (int j = 0; j < 4; j++) {\n      s++;\n    }\n  }\n}\nvoid loop() {}\n';
    const at = await walk(code);
    let turns = 0;
    while (at.next() && at.line !== 8) if (at.line === 5) turns++;
    expect(turns).toBe(12);
  });
  it('44. leaves a function at its return', async () => {
    const at = await walk('int r = 0;\nint signe(int n) {\n  if (n < 0) {\n    return -1;\n  }\n  return 1;\n}\nvoid setup() {\n  r = signe(-5);\n  r = signe(5);\n}\nvoid loop() {}\n');
    expect(at.lines(9)).toEqual([9, 3, 4, 7, 10, 3, 6, 7, 11]);
  });
  it('45. enters a function called for another one, the inner first', async () => {
    const at = await walk('int r = 0;\nint plus(int n) {\n  return n + 1;\n}\nint fois(int n) {\n  return n * 2;\n}\nvoid setup() {\n  r = fois(plus(4));\n}\nvoid loop() {}\n');
    expect(at.lines(6)).toEqual([9, 3, 4, 6, 7, 10]);
    expect(at.value('r')).toBe('10');
  });
  it('46. does not enter what && has no need of', async () => {
    const at = await walk('bool oui() {\n  return true;\n}\nbool non() {\n  return false;\n}\nvoid setup() {\n  if (non() && oui()) {\n    asm("nop");\n  }\n  asm("nop");\n}\nvoid loop() {}\n');
    expect(at.lines(5)).toEqual([8, 5, 6, 11, 12]);
  });
  it('47. stops in a function written on one line', async () => {
    const code = 'int r = 0;\nint carre(int n) { return n * n; }\nvoid setup() {\n  r = carre(6);\n}\nvoid loop() {}\n';
    const at = await walk(code);
    expect(at.lines(3)).toEqual([4, 2, 5]);
    expect(at.value('r')).toBe('36');
  });
  it('48. runs a loop written on one line at once', async () => {
    const at = await walk('int s = 0;\nvoid setup() {\n  for (int i = 0; i < 100; i++) s += i;\n  s++;\n}\nvoid loop() {}\n');
    expect(at.lines(3)).toEqual([3, 4, 5]);
    expect(at.value('s')).toBe('4951');
  });
  it('49. counts several instructions of one line as one', async () => {
    const at = await walk('int a = 0, b = 0;\nvoid setup() {\n  a = 1; b = 2; a = a + b;\n  b = 0;\n}\nvoid loop() {}\n');
    expect(at.lines(2)).toEqual([3, 4]);
    expect(at.value('a')).toBe('3');
  });
  it('50. never stops outside an instruction written over several lines', async () => {
    const code = 'int r = 0;\nint plus(int a, int b, int c) {\n  return a + b + c;\n}\nvoid setup() {\n  r = plus(\n    1,\n    2 + r,\n    3\n  );\n  r++;\n}\nvoid loop() {}\n';
    const at = await walk(code);
    const lines: number[] = [];
    while (at.next() && at.line !== 12) lines.push(at.line);
    expect(at.value('r')).toBe('7');
    expect(lines.every(line => line >= 3 && line <= 11)).toBe(true);
    expect(lines.length).toBeLessThanOrEqual(8);
  });
  it('51. never stops at a comment, a blank line or a declaration', async () => {
    const code = '// Mon programme\n\n#define LED 13\nint n = 0; // compteur\n\n/*\n  long commentaire\n*/\nvoid setup() {\n  // rien ici\n\n  n = 1;\n  /* ni là */\n}\n\nvoid loop() {\n  n++; // plus un\n\n}\n';
    const at = await walk(code);
    expect(new Set(at.lines(20))).toEqual(new Set([12, 14, 17, 19]));
  });
  it('52. goes through the lines a macro stands on, not the one that defines it', async () => {
    const at = await walk('#define DOUBLE(x) ((x) * 2)\n#define PLUS n = n + 1\nint n = 1;\nvoid setup() {\n  n = DOUBLE(n);\n  PLUS;\n}\nvoid loop() {}\n');
    expect(at.lines(3)).toEqual([5, 6, 7]);
    expect(at.value('n')).toBe('3');
  });
  it('53. counts the lines right with the line ends of Windows', async () => {
    const at = await walk('int n = 0;\r\n\r\nvoid setup() {\r\n  n = 1;\r\n  n = 2;\r\n}\r\nvoid loop() {}\r\n');
    expect(at.lines(3)).toEqual([4, 5, 6]);
  });
  it('54. counts them right without a line end after the last one', async () => {
    const at = await walk('int n = 0;\nvoid setup() {}\nvoid loop() {\n  n++; }');
    expect(at.lines(3)).toEqual([2, 4, 4]);
  });
  it('55. counts them right with accents and pictures in the text', async () => {
    const at = await walk('// Été : 🔆 « ça marche »\nString s = "é🔆";\nvoid setup() {\n  s += "à";\n  s += "→";\n}\nvoid loop() {}\n');
    expect(at.lines(3)).toEqual([4, 5, 6]);
    expect(at.value('s')).toBe('"é🔆à→"');
  });
  it('56. stops again at each turn of an empty loop()', async () => {
    const at = await walk('void setup() {\n}\nvoid loop() {\n}\n');
    expect(at.lines(5)).toEqual([2, 4, 4, 4, 4]);
  });
  it('57. is not misled by a function nothing calls', async () => {
    const code = `int n = 0;\nvoid jamais() {\n${Array.from({ length: 80 }, (_, i) => `  n += ${i};`).join('\n')}\n}\nvoid setup() {\n  n = 1;\n}\nvoid loop() {\n  n++;\n}\n`;
    const at = await walk(code);
    const lines = at.lines(12);
    expect(lines.every(line => line > 83)).toBe(true);
    expect(at.value('n')).toBe('6');
  });
  it('58. goes through what makes a global variable before setup()', async () => {
    const at = await walk('int depart() {\n  return 42;\n}\nint n = depart();\nvoid setup() {\n  n++;\n}\nvoid loop() {}\n');
    expect(at.lines(4)).toEqual([2, 3, 6, 7]);
    expect(at.value('n')).toBe('43');
  });
  it('59. names the methods, the templates and the functions without a name', async () => {
    const at = await walk('template <typename T> T plus(T a, T b) {\n  return a + b;\n}\nstruct Lampe {\n  int etat = 0;\n  void change() {\n    etat = !etat;\n  }\n};\nLampe l;\nint r = 0;\nvoid setup() {\n  l.change();\n  r = plus<int>(2, 3);\n  auto f = [](int x) {\n    x *= 10; return x;\n  };\n  r = f(r);\n}\nvoid loop() {}\n');
    const names: Record<number, string> = {};
    while (at.next() && at.line !== 19) names[at.line] = at.fn;
    expect(names[7]).toBe('change');
    expect(names[2]).toMatch(/^plus/);
    expect(names[16]).toBe('lambda');
    expect(at.value('r')).toBe('50');
  });
});

describe('time and what happens beside the program', () => {
  it('60. makes a delay last what it says, as one line', async () => {
    const at = (await walk('void setup() {\n  delay(250);\n  delay(0);\n  delayMicroseconds(500);\n}\nvoid loop() {}\n')).to(2);
    const start = at.core.cycles;
    expect(at.lines(1)).toEqual([3]);
    expect((at.core.cycles - start) / CYCLES_PER_MILLI).toBeCloseTo(250, 0);
    expect(at.lines(1)).toEqual([4]);
    const before = at.core.cycles;
    at.next();
    expect((at.core.cycles - before) / 16).toBeGreaterThan(495);
    expect((at.core.cycles - before) / 16).toBeLessThan(560);
  });
  it('61. does not count the time spent stopped', async () => {
    const at = (await walk('unsigned long t = 0;\nvoid setup() {\n  t = millis();\n  t = millis();\n}\nvoid loop() {}\n')).to(5);
    expect(Number(at.value('t'))).toBeLessThan(3);
  });
  it('62. enters the routine of a timer, and comes back where it was', async () => {
    const code = 'volatile int tours = 0;\nint n = 0;\nISR(TIMER1_COMPA_vect) {\n  tours++;\n}\nvoid setup() {\n  noInterrupts();\n  TCCR1A = 0;\n  TCCR1B = _BV(WGM12) | _BV(CS10);\n  OCR1A = 4000;\n  TIMSK1 = _BV(OCIE1A);\n  interrupts();\n}\nvoid loop() {\n  n++;\n}\n';
    const at = (await walk(code)).to(4);
    expect(at.fn).toBe('__vector_11');
    const before = Number(at.value('n'));
    at.to(5);
    expect(at.value('tours')).toBe('1');
    at.to(15);
    at.to(16);
    expect(Number(at.value('n'))).toBeGreaterThanOrEqual(before);
    const lines = at.lines(400);
    expect(new Set(lines)).toEqual(new Set([4, 5, 15, 16]));
  });
  it('63. enters the function of attachInterrupt when the button is pressed', async () => {
    const at = await walk('volatile bool appui = false;\nint n = 0;\nvoid quand() {\n  appui = true;\n}\nvoid setup() {\n  pinMode(2, INPUT_PULLUP);\n  attachInterrupt(digitalPinToInterrupt(2), quand, FALLING);\n}\nvoid loop() {\n  n++;\n}\n', button());
    at.to(12);
    expect(at.lines(6)).not.toContain(4);
    at.core.setButtonPressed('btn1', true);
    at.to(5, 6);
    expect(at.value('appui')).toBe('true');
  });
  it('64. waits in a loop on one line until the button is pressed', async () => {
    const at = await walk('void setup() {\n  pinMode(2, INPUT_PULLUP);\n  while (digitalRead(2) == HIGH) {}\n  asm("nop");\n}\nvoid loop() {}\n', button());
    at.to(3);
    let turns = 0;
    while (turns < 5 && at.next(40) && at.line === 3) turns++;
    expect(at.line).toBe(3);
    at.core.setButtonPressed('btn1', true);
    at.to(4, 5);
  });
  it('65. wakes the processor of a delay for an interrupt, then ends the delay', async () => {
    const at = await walk('volatile int n = 0;\nvoid quand() {\n  n++;\n}\nvoid setup() {\n  pinMode(2, INPUT_PULLUP);\n  attachInterrupt(digitalPinToInterrupt(2), quand, FALLING);\n  delay(100);\n  n = n + 10;\n}\nvoid loop() {}\n', button());
    at.to(8);
    const start = at.core.cycles;
    expect(at.next(30)).toBe(false);
    at.core.setButtonPressed('btn1', true);
    expect(at.lines(3)).toEqual([3, 4, 9]);
    expect((at.core.cycles - start) / CYCLES_PER_MILLI).toBeCloseTo(100, 0);
    at.next();
    expect(at.value('n')).toBe('11');
  });
  it('66. prints exactly what the same program prints when it is launched', async () => {
    const at = await walk('int fib(int n) {\n  if (n < 2) {\n    return n;\n  }\n  return fib(n - 1) + fib(n - 2);\n}\nvoid setup() {\n  Serial.begin(115200);\n  for (int i = 0; i < 9; i++) {\n    Serial.print(fib(i));\n    Serial.print(\' \');\n  }\n  Serial.println(1.0 / 3, 4);\n  Serial.flush();\n}\nvoid loop() {}\n');
    at.to(15, 5000);
    expect(at.output).toBe('0 1 1 2 3 5 8 13 21 0.3333\r\n');
  });
});

describe('programs that need more than the language', () => {
  const compiles = (name: string, code: string, last: string) => it(name, async () => {
    const at = (await walk(code)).to(lineOf(code, last));
    expect(at.line).toBeGreaterThan(0);
  });
  compiles('67. accepts _delay_ms and _delay_us', '#include <util/delay.h>\nvoid setup() {\n  _delay_ms(5);\n  _delay_us(100);\n  asm("nop"); // end\n}\nvoid loop() {}\n', '// end');
  compiles('68. accepts the EEPROM', '#include <EEPROM.h>\nint v = 0;\nvoid setup() {\n  EEPROM.put(0, 1234);\n  EEPROM.get(0, v);\n  EEPROM.update(5, 7);\n  v++; // end\n}\nvoid loop() {}\n', '// end');
  compiles('69. accepts Wire, SPI, Servo, the display and SoftwareSerial together', '#include <Wire.h>\n#include <SPI.h>\n#include <Servo.h>\n#include <SoftwareSerial.h>\n#include <LiquidCrystal_I2C.h>\nServo s;\nSoftwareSerial radio(7, 8);\nLiquidCrystal_I2C lcd(0x27, 16, 2);\nvoid setup() {\n  Wire.begin();\n  SPI.begin();\n  s.attach(9);\n  radio.begin(9600);\n  asm("nop"); // end\n}\nvoid loop() {}\n', '// end');
  compiles('70. accepts the watchdog, sleep and atomic blocks', '#include <avr/wdt.h>\n#include <avr/sleep.h>\n#include <util/atomic.h>\nvolatile int n = 0;\nvoid setup() {\n  wdt_disable();\n  set_sleep_mode(SLEEP_MODE_IDLE);\n  ATOMIC_BLOCK(ATOMIC_RESTORESTATE) {\n    n = 3;\n  }\n  n++; // end\n}\nvoid loop() {}\n', '// end');

  it('71. says the line of a mistake as it is in the program', async () => {
    for (const [code, line] of [['int n = ;\nvoid setup() {}\nvoid loop() {}\n', 1], ['void setup() {\n}\nvoid loop() {\n  n++;\n}', 4]] as const) {
      const step = await compileWithService(code, true);
      const normal = await compileWithService(code);
      expect(step.ok || normal.ok).toBe(false);
      if (step.ok || normal.ok) continue;
      expect(step.errors[0]!.line).toBe(line);
      expect(step.errors.map(({ line, code, column }) => ({ line, code, column }))).toEqual(normal.errors.map(({ line, code, column }) => ({ line, code, column })));
    }
  });
  it('72. gives the same warnings as a launch', async () => {
    const code = 'int f(int n) {\n  if (n = 3) {\n    return 1;\n  }\n}\nvoid setup() {\n  f(2);\n}\nvoid loop() {}\n';
    const [step, normal] = [await compileWithService(code, true), await compileWithService(code)];
    expect(step.ok && normal.ok).toBe(true);
    if (!step.ok || !normal.ok) return;
    expect(new Set(step.warnings.map(one => one.line))).toEqual(new Set(normal.warnings.map(one => one.line)));
  });
});

describe('the examples of the editor, line by line', () => {
  const examples = ARDUINO_EXAMPLES.filter(one => one.montage.parts.some(part => part.type === 'arduino-uno'));
  it.each(examples.map((one, index) => [73 + index, one.id, one.montage] as const))('%i. %s runs the same stopped at each line or not', async (_, _id, montage) => {
    const code = montage.code.text;
    const { hex, debug } = await compileSteps(code);
    const make = () => new ArduinoSimCore({ montage: JSON.parse(JSON.stringify(montage)), hex, locale: 'fr' });
    const at = new Walk(make(), debug);
    const source = code.split('\n');
    const end = 400 * CYCLES_PER_MILLI;
    let stops = 0;
    while (at.core.cycles < end && stops < 4000 && at.next(400)) {
      stops++;
      // A line one stops at is never blank nor a comment.
      expect(source[at.line - 1]!.trim().replace(/^\/\/.*/, '')).not.toBe('');
      expect(at.fn).not.toBe('');
    }
    expect(stops).toBeGreaterThan(3);
    const free = make();
    free.runUntil(at.core.cycles);
    expect(free.cycles).toBe(at.core.cycles);
    expect(free.cpu.pc).toBe(at.core.cpu.pc);
    expect(Buffer.from(free.cpu.data).equals(Buffer.from(at.core.cpu.data))).toBe(true);
    expect(new TextDecoder('latin1').decode(free.takeSerialOutput())).toBe(at.output);
  });
});
