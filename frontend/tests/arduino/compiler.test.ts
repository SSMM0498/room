import { describe, expect, it } from 'vitest';
import { compileWithService } from './helpers';

/**
 * The compilation service against sketches written to harm it. A learner's
 * sketch is hostile input: it may try to read a file of the server, or to
 * exhaust its time or its memory.
 */

const BLINK = `void setup() { pinMode(13, OUTPUT); }
void loop() { digitalWrite(13, HIGH); delay(500); digitalWrite(13, LOW); delay(500); }
`;

const errorCodes = async (code: string): Promise<string[]> => {
  const result = await compileWithService(code);
  expect(result.ok).toBe(false);
  return result.ok ? [] : result.errors.map(e => e.code);
};

describe('compilation service', () => {
  it('compiles a sketch and reports its sizes', async () => {
    const result = await compileWithService(BLINK);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.hex.startsWith(':')).toBe(true);
    expect(result.flash.max).toBe(32256);
    expect(result.flash.used).toBeGreaterThan(400);
    expect(result.flash.used).toBeLessThan(2000);
    expect(result.ram.max).toBe(2048);
  });

  it('provides Servo, Wire, EEPROM and the display library', async () => {
    const result = await compileWithService(`#include <Servo.h>
#include <Wire.h>
#include <EEPROM.h>
#include <LiquidCrystal_I2C.h>
Servo servo;
LiquidCrystal_I2C lcd(0x27, 16, 2);
byte heart[8] = {0, 10, 31, 31, 14, 4, 0, 0};
void setup() { servo.attach(9); lcd.init(); lcd.backlight(); lcd.createChar(0, heart); lcd.print("ok"); EEPROM.write(0, 1); }
void loop() {}
`);
    expect(result.ok).toBe(true);
  });

  it('names the missing library', async () => {
    const result = await compileWithService(`#include <Adafruit_NeoPixel.h>\n${BLINK}`);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors[0]!.code).toBe('missing-header');
    expect(result.errors[0]!.args?.header).toBe('Adafruit_NeoPixel.h');
    expect(result.errors[0]!.line).toBe(1);
  });

  it.each([
    ['an absolute path', '#include "/etc/passwd"'],
    ['a path that climbs out', '#include "../../../../etc/passwd"'],
    ['a path built by a macro', '#define SECRET "/etc/passwd"\n#include SECRET'],
    ['a digraph', '%:include "/etc/passwd"'],
    ['a line continuation', '#inc\\\nlude "/etc/passwd"'],
    ['an assembler directive', 'asm(".incbin \\"/etc/passwd\\"");'],
  ])('refuses an include that targets a file of the server: %s', async (_name, attack) => {
    const result = await compileWithService(`${attack}\n${BLINK}`);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(['forbidden-include', 'forbidden-directive']).toContain(result.errors[0]!.code);
    // Nothing of the file leaks into the answer.
    expect(JSON.stringify(result)).not.toContain('root:');
  });

  // The service stops a compilation after 10 s, and its container has 512 MB.
  // With GCC a sketch written to be slow exhausts the memory before the time,
  // so either refusal is a pass here; the 10 s limit itself is tested with a
  // stand-in compiler in docker/arduino-compiler/main_test.go.
  it.each([
    ['ten million tokens out of three lines', `#define A(x) x x x x x x x x x x
#define B(x) A(A(A(A(A(A(A(x)))))))
int table[] = { B(1 +) 0 };`],
    ['a billion terms in one expression', `#define A(x) x x x x x x x x x x
#define B(x) A(A(A(A(A(A(A(A(A(x)))))))))
long total = B(123456789L +) 0;`],
    ['sixteen million compile-time calls', `constexpr unsigned long f(int n, unsigned long k) { return n == 0 ? k : f(n - 1, 2 * k) + f(n - 1, 2 * k + 1); }
constexpr unsigned long big = f(24, 1);`],
  ])('refuses a sketch too slow or too greedy to compile, then keeps working: %s', async (_name, bomb) => {
    const started = Date.now();
    const codes = await errorCodes(`${bomb}\n${BLINK}`);
    expect(['compile-timeout', 'compile-killed']).toContain(codes[0]);
    expect(Date.now() - started).toBeLessThan(15_000);

    const after = await compileWithService(BLINK);
    expect(after.ok).toBe(true);
  });

  it('refuses a sketch over 100 KB', async () => {
    const codes = await errorCodes(`${BLINK}// ${'x'.repeat(101 * 1024)}\n`);
    expect(codes).toEqual(['code-too-long']);
  });
});
