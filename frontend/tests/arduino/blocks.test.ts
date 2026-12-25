import { describe, expect, it } from 'vitest';
import { blocksToText, emptyBlocksProgram, generateArduinoCode } from '~/lib/arduino/blocks';

// The block generator, headless: block programs are written as Blockly JSON.

type Blk = { type: string; fields?: Record<string, unknown>; inputs?: Record<string, unknown>; extraState?: unknown };

const num = (n: number): Blk => ({ type: 'math_number', fields: { NUM: n } });
const text = (s: string): Blk => ({ type: 'text', fields: { TEXT: s } });
const hl = (v: 'HIGH' | 'LOW'): Blk => ({ type: 'arduino_high_low', fields: { VALUE: v } });
const v = (b: Blk) => ({ block: b });
const withInputs = (type: string, fields: Record<string, unknown>, inputs: Record<string, Blk>): Blk => ({
  type,
  fields,
  inputs: Object.fromEntries(Object.entries(inputs).map(([k, b]) => [k, v(b)])),
});

/** Blocks written in a list are chained with `next`. */
function chain(list: Blk[]): { block: unknown } | undefined {
  let next: unknown;
  for (const b of [...list].reverse()) next = { block: { ...b, ...(next ? { next } : {}) } };
  return next as { block: unknown } | undefined;
}

function program(setup: Blk[], loop: Blk[], variables: Array<{ name: string; id: string }> = []) {
  return {
    blocks: {
      languageVersion: 0,
      blocks: [{ type: 'arduino_program', inputs: JSON.parse(JSON.stringify({ SETUP: chain(setup), LOOP: chain(loop) })) }],
    },
    ...(variables.length ? { variables } : {}),
  };
}

const delay = (ms: number) => withInputs('arduino_delay', {}, { MS: num(ms) });
const write = (pin: string, level: 'HIGH' | 'LOW') => withInputs('arduino_digital_write', { PIN: pin }, { VALUE: hl(level) });
const pinMode = (pin: string, mode: string): Blk => ({ type: 'arduino_pinmode', fields: { PIN: pin, MODE: mode } });

describe('structure', () => {
  it('always emits setup and loop, even for an empty or unusable program', () => {
    const empty = 'void setup() {\n}\n\nvoid loop() {\n}\n';
    expect(generateArduinoCode(emptyBlocksProgram())).toBe(empty);
    expect(generateArduinoCode(undefined)).toBe(empty);
    expect(generateArduinoCode({ nonsense: true })).toBe(empty);
  });

  it('ignores loose blocks next to the program', () => {
    const json = program([], []) as { blocks: { blocks: unknown[] } };
    json.blocks.blocks.push({ type: 'arduino_delay', x: 300, y: 300 });
    expect(generateArduinoCode(json)).toBe('void setup() {\n}\n\nvoid loop() {\n}\n');
  });

  it('blocksToText adds a header comment', () => {
    const out = blocksToText(emptyBlocksProgram());
    expect(out.startsWith('// Generated from blocks by rOOm')).toBe(true);
    expect(out).toContain('void setup()');
  });
});

describe('pins', () => {
  it('writes pinMode, digitalWrite, digitalRead, analogWrite, analogRead', () => {
    const code = generateArduinoCode(
      program(
        [pinMode('13', 'OUTPUT'), pinMode('2', 'INPUT_PULLUP')],
        [
          write('13', 'HIGH'),
          withInputs('arduino_analog_write', { PIN: '9' }, { VALUE: withInputs('arduino_map', {}, { VALUE: { type: 'arduino_analog_read', fields: { PIN: 'A0' } }, FROM_LOW: num(0), FROM_HIGH: num(1023), TO_LOW: num(0), TO_HIGH: num(255) }) }),
          withInputs('controls_if', {}, { IF0: { type: 'arduino_digital_read', fields: { PIN: '2' } } }),
        ],
      ),
    );
    expect(code).toContain('pinMode(13, OUTPUT);');
    expect(code).toContain('pinMode(2, INPUT_PULLUP);');
    expect(code).toContain('digitalWrite(13, HIGH);');
    expect(code).toContain('analogWrite(9, map(analogRead(A0), 0, 1023, 0, 255));');
    expect(code).toContain('if (digitalRead(2)) {');
  });
});

describe('time', () => {
  it('writes delay, delayMicroseconds, millis, micros', () => {
    const code = generateArduinoCode(
      program(
        [],
        [
          delay(250),
          withInputs('arduino_delay_us', {}, { US: num(10) }),
          withInputs('variables_set', { VAR: { id: 't' } }, { VALUE: { type: 'arduino_millis' } }),
          withInputs('variables_set', { VAR: { id: 't' } }, { VALUE: { type: 'arduino_micros' } }),
        ],
        [{ name: 't', id: 't' }],
      ),
    );
    expect(code).toContain('delay(250);');
    expect(code).toContain('delayMicroseconds(10);');
    expect(code).toContain('t = millis();');
    expect(code).toContain('t = micros();');
  });
});

describe('logic', () => {
  it('writes if / else if / else with comparisons, and, or, not', () => {
    const cond = (op: string, a: number) => withInputs('logic_compare', { OP: op }, { A: { type: 'arduino_analog_read', fields: { PIN: 'A0' } }, B: num(a) });
    const ifBlock: Blk = {
      type: 'controls_if',
      extraState: { elseIfCount: 1, hasElse: true },
      inputs: {
        IF0: v(withInputs('logic_operation', { OP: 'AND' }, { A: cond('GT', 100), B: withInputs('logic_negate', {}, { BOOL: cond('EQ', 500) }) })),
        DO0: v(write('13', 'HIGH')),
        IF1: v(withInputs('logic_operation', { OP: 'OR' }, { A: cond('LTE', 10), B: { type: 'logic_boolean', fields: { BOOL: 'FALSE' } } })),
        DO1: v(write('13', 'LOW')),
        ELSE: v(delay(1)),
      },
    };
    const code = generateArduinoCode(program([], [ifBlock]));
    expect(code).toContain('if (analogRead(A0) > 100 && !(analogRead(A0) == 500)) {\n    digitalWrite(13, HIGH);\n  } else if (analogRead(A0) <= 10 || false) {');
    expect(code).toContain('} else {\n    delay(1);\n  }');
  });
});

describe('loops', () => {
  it('writes repeat, while, until, for and break/continue', () => {
    const code = generateArduinoCode(
      program(
        [],
        [
          { type: 'controls_repeat_ext', inputs: { TIMES: v(num(3)), DO: v(delay(1)) } },
          { type: 'controls_whileUntil', fields: { MODE: 'WHILE' }, inputs: { BOOL: v({ type: 'logic_boolean', fields: { BOOL: 'TRUE' } }), DO: v({ type: 'controls_flow_statements', fields: { FLOW: 'BREAK' } }) } },
          { type: 'controls_whileUntil', fields: { MODE: 'UNTIL' }, inputs: { BOOL: v(withInputs('logic_compare', { OP: 'LT' }, { A: num(1), B: num(2) })), DO: v({ type: 'controls_flow_statements', fields: { FLOW: 'CONTINUE' } }) } },
          { type: 'controls_for', fields: { VAR: { id: 'i' } }, inputs: { FROM: v(num(0)), TO: v(num(180)), BY: v(num(5)), DO: v(delay(15)) } },
          { type: 'controls_for', fields: { VAR: { id: 'i' } }, inputs: { FROM: v(num(180)), TO: v(num(0)), BY: v(num(-1)), DO: v(delay(15)) } },
        ],
        [] as never,
      ),
    );
    // The for-loop variable is local to its loop: no global declaration for it.
    expect(code).not.toContain('int i;');
    expect(code).toContain('for (int count = 0; count < 3; count++) {');
    expect(code).toContain('while (true) {\n    break;\n  }');
    expect(code).toContain('while (!(1 < 2)) {\n    continue;\n  }');
    expect(code).toContain('for (int i = 0; i <= 180; i += 5) {');
    expect(code).toContain('for (int i = 180; i >= 0; i--) {');
  });
});

describe('math', () => {
  it('writes arithmetic with the right parentheses, map, constrain, random, abs, min, max', () => {
    const x = withInputs('math_arithmetic', { OP: 'MULTIPLY' }, { A: withInputs('math_arithmetic', { OP: 'ADD' }, { A: num(1), B: num(2) }), B: num(3) });
    const code = generateArduinoCode(
      program([], [
        withInputs('arduino_serial_print', { KIND: 'println' }, { VALUE: x }),
        withInputs('arduino_serial_print', { KIND: 'println' }, { VALUE: withInputs('arduino_constrain', {}, { VALUE: num(300), LOW: num(0), HIGH: num(255) }) }),
        withInputs('arduino_serial_print', { KIND: 'println' }, { VALUE: withInputs('arduino_random', {}, { MIN: num(1), MAX: num(6) }) }),
        withInputs('arduino_serial_print', { KIND: 'println' }, { VALUE: withInputs('arduino_abs', {}, { VALUE: num(-4) }) }),
        withInputs('arduino_serial_print', { KIND: 'println' }, { VALUE: withInputs('arduino_minmax', { OP: 'max' }, { A: num(1), B: num(2) }) }),
        withInputs('arduino_serial_print', { KIND: 'println' }, { VALUE: withInputs('math_arithmetic', { OP: 'MINUS' }, { A: num(9), B: withInputs('math_arithmetic', { OP: 'MINUS' }, { A: num(4), B: num(1) }) }) }),
      ]),
    );
    expect(code).toContain('Serial.println((1 + 2) * 3);');
    expect(code).toContain('Serial.println(constrain(300, 0, 255));');
    expect(code).toContain('Serial.println(random(1, 7));');
    expect(code).toContain('Serial.println(abs(-4));');
    expect(code).toContain('Serial.println(max(1, 2));');
    expect(code).toContain('Serial.println(9 - (4 - 1));');
  });
});

describe('text', () => {
  it('writes string literals (escaped) and join', () => {
    const code = generateArduinoCode(
      program([], [
        withInputs('arduino_serial_print', { KIND: 'print' }, { VALUE: text('say "hi"\n') }),
        {
          type: 'arduino_serial_print',
          fields: { KIND: 'println' },
          inputs: { VALUE: v({ type: 'text_join', extraState: { itemCount: 2 }, inputs: { ADD0: v(text('T=')), ADD1: v({ type: 'arduino_pot', fields: { PIN: 'A0' } }) } }) },
        },
      ]),
    );
    expect(code).toContain('Serial.print("say \\"hi\\"\\n");');
    expect(code).toContain('Serial.println(String("T=") + String(analogRead(A0)));');
  });
});

describe('variables', () => {
  it('declares globals with the right C++ type, once, and only for used variables', () => {
    const decl = (type: string, id: string, value: Blk): Blk => ({ type: 'arduino_var_declare', fields: { TYPE: type, VAR: { id } }, inputs: { VALUE: v(value) } });
    const code = generateArduinoCode(
      program(
        [decl('float', 'f', num(1.5)), decl('bool', 'b', { type: 'logic_boolean', fields: { BOOL: 'TRUE' } }), decl('String', 's', text('x')), decl('int', 'n', num(0))],
        [
          withInputs('math_change', { VAR: { id: 'n' } }, { DELTA: num(1) }),
          withInputs('variables_set', { VAR: { id: 'n' } }, { VALUE: num(2) }),
          withInputs('variables_set', { VAR: { id: 'untyped' } }, { VALUE: num(2) }),
        ],
        [
          { name: 'f', id: 'f' }, { name: 'b', id: 'b' }, { name: 's', id: 's' }, { name: 'n', id: 'n' },
          { name: 'untyped', id: 'untyped' }, { name: 'unused', id: 'unused' },
        ],
      ),
    );
    expect(code.startsWith('float f;\nbool b;\nString s;\nint n;\nint untyped;\n\nvoid setup() {\n')).toBe(true);
    expect(code).not.toContain('unused');
    expect(code).toContain('f = 1.5;');
    expect(code).toContain('b = true;');
    expect(code).toContain('s = "x";');
    expect(code).toContain('n += 1;');
    expect(code.match(/int n;/g)).toHaveLength(1);
  });

  it('renames a variable that clashes with a reserved word', () => {
    const code = generateArduinoCode(
      program([], [withInputs('variables_set', { VAR: { id: 'a' } }, { VALUE: num(1) })], [{ name: 'delay', id: 'a' }]),
    );
    expect(code).not.toMatch(/\bdelay =/);
    expect(code).toMatch(/int delay2;/);
  });
});

describe('serial', () => {
  it('writes begin, print, println, available, read, parseInt', () => {
    const code = generateArduinoCode(
      program(
        [{ type: 'arduino_serial_begin', fields: { BAUD: '115200' } }],
        [
          withInputs('controls_if', {}, { IF0: withInputs('logic_compare', { OP: 'GT' }, { A: { type: 'arduino_serial_available' }, B: num(0) }) }),
          withInputs('variables_set', { VAR: { id: 'x' } }, { VALUE: { type: 'arduino_serial_read' } }),
          withInputs('variables_set', { VAR: { id: 'x' } }, { VALUE: { type: 'arduino_serial_parseint' } }),
          withInputs('arduino_serial_print', { KIND: 'print' }, { VALUE: num(1) }),
        ],
        [{ name: 'x', id: 'x' }],
      ),
    );
    expect(code).toContain('Serial.begin(115200);');
    expect(code).toContain('if (Serial.available() > 0) {');
    expect(code).toContain('x = Serial.read();');
    expect(code).toContain('x = Serial.parseInt();');
    expect(code).toContain('Serial.print(1);');
  });
});

describe('components', () => {
  it('LED, RGB, buzzer, button, sensors configure their pins in setup', () => {
    const code = generateArduinoCode(
      program([], [
        { type: 'arduino_led_set', fields: { PIN: '13', STATE: 'HIGH' } },
        { type: 'arduino_led_set', fields: { PIN: '13', STATE: 'LOW' } },
        withInputs('arduino_led_brightness', { PIN: '9' }, { VALUE: num(128) }),
        withInputs('arduino_rgb', { R_PIN: '9', G_PIN: '10', B_PIN: '11' }, { R: num(255), G: num(0), B: num(64) }),
        withInputs('arduino_buzzer_tone', { PIN: '8' }, { FREQ: num(440) }),
        withInputs('arduino_buzzer_tone_ms', { PIN: '8' }, { FREQ: num(880), MS: num(100) }),
        { type: 'arduino_buzzer_off', fields: { PIN: '8' } },
        withInputs('controls_if', {}, { IF0: { type: 'arduino_button', fields: { PIN: '2' } } }),
        withInputs('arduino_serial_print', { KIND: 'println' }, { VALUE: { type: 'arduino_tmp36', fields: { PIN: 'A2' } } }),
        withInputs('arduino_serial_print', { KIND: 'println' }, { VALUE: { type: 'arduino_ldr', fields: { PIN: 'A1' } } }),
      ]),
    );
    // Each pin is configured once, however many blocks use it.
    expect(code.match(/pinMode\(13, OUTPUT\);/g)).toHaveLength(1);
    expect(code.match(/pinMode\(8, OUTPUT\);/g)).toHaveLength(1);
    expect(code).toContain('pinMode(2, INPUT_PULLUP);');
    expect(code).toContain('if (digitalRead(2) == LOW) {');
    expect(code).toContain('analogWrite(11, 64);');
    expect(code).toContain('tone(8, 880, 100);');
    expect(code).toContain('noTone(8);');
    expect(code).toContain('Serial.println((analogRead(A2) * 5.0 / 1023.0 - 0.5) * 100.0);');
    expect(code).toContain('Serial.println(analogRead(A1));');
  });

  it('servo adds the include, the global and the attach once', () => {
    const code = generateArduinoCode(
      program([], [withInputs('arduino_servo_write', { PIN: '9' }, { ANGLE: num(0) }), withInputs('arduino_servo_write', { PIN: '9' }, { ANGLE: num(90) })]),
    );
    expect(code.match(/#include <Servo.h>/g)).toHaveLength(1);
    expect(code.match(/Servo servo_9;/g)).toHaveLength(1);
    expect(code.match(/servo_9.attach\(9\);/g)).toHaveLength(1);
    expect(code).toContain('servo_9.write(90);');
  });

  it('ultrasonic emits its helper function once', () => {
    const dist = (): Blk => ({ type: 'arduino_ultrasonic', fields: { TRIG: '9', ECHO: '10' } });
    const code = generateArduinoCode(
      program([], [
        withInputs('arduino_serial_print', { KIND: 'println' }, { VALUE: dist() }),
        withInputs('arduino_serial_print', { KIND: 'println' }, { VALUE: dist() }),
      ]),
    );
    expect(code.match(/long readDistanceCm\(/g)).toHaveLength(1);
    expect(code).toContain('pulseIn(echo, HIGH, 30000)');
    expect(code).toContain('pinMode(9, OUTPUT);');
    expect(code).toContain('pinMode(10, INPUT);');
    expect(code.match(/Serial.println\(readDistanceCm\(9, 10\)\);/g)).toHaveLength(2);
  });

  it('LCD adds includes and the screen once, with the chosen address', () => {
    const code = generateArduinoCode(
      program([{ type: 'arduino_lcd_init', fields: { ADDR: '0x3F' } }], [
        { type: 'arduino_lcd_clear' },
        withInputs('arduino_lcd_cursor', {}, { COL: num(0), ROW: num(1) }),
        withInputs('arduino_lcd_print', {}, { VALUE: num(42) }),
      ]),
    );
    expect(code.match(/#include <Wire.h>/g)).toHaveLength(1);
    expect(code.match(/#include <LiquidCrystal_I2C.h>/g)).toHaveLength(1);
    expect(code).toContain('LiquidCrystal_I2C lcd(0x3F, 16, 2);');
    expect(code.match(/lcd.init\(\);/g)).toHaveLength(1);
    expect(code).toContain('lcd.setCursor(0, 1);');
    expect(code).toContain('lcd.print(42);');
  });
});

describe('full programs', () => {
  it('blink', () => {
    const code = generateArduinoCode(program([pinMode('13', 'OUTPUT')], [write('13', 'HIGH'), delay(500), write('13', 'LOW'), delay(500)]));
    expect(code).toBe(`void setup() {
  pinMode(13, OUTPUT);
}

void loop() {
  digitalWrite(13, HIGH);
  delay(500);
  digitalWrite(13, LOW);
  delay(500);
}
`);
  });

  it('button + LED', () => {
    const ifBlock: Blk = {
      type: 'controls_if',
      extraState: { hasElse: true },
      inputs: {
        IF0: v({ type: 'arduino_button', fields: { PIN: '2' } }),
        DO0: v({ type: 'arduino_led_set', fields: { PIN: '13', STATE: 'HIGH' } }),
        ELSE: v({ type: 'arduino_led_set', fields: { PIN: '13', STATE: 'LOW' } }),
      },
    };
    expect(generateArduinoCode(program([], [ifBlock]))).toBe(`void setup() {
  pinMode(2, INPUT_PULLUP);
  pinMode(13, OUTPUT);
}

void loop() {
  if (digitalRead(2) == LOW) {
    digitalWrite(13, HIGH);
  } else {
    digitalWrite(13, LOW);
  }
}
`);
  });

  it('servo sweep', () => {
    const sweep = (from: number, to: number, by: number): Blk => ({
      type: 'controls_for',
      fields: { VAR: { id: 'a' } },
      inputs: {
        FROM: v(num(from)),
        TO: v(num(to)),
        BY: v(num(by)),
        DO: v(withInputs('arduino_servo_write', { PIN: '9' }, { ANGLE: { type: 'variables_get', fields: { VAR: { id: 'a' } } } })),
      },
    });
    const withDelay = (b: Blk): Blk => ({ ...b, inputs: { ...b.inputs, DO: v({ ...(b.inputs!.DO as { block: Blk }).block, next: { block: delay(15) } } as Blk) } });
    const json = program([], [withDelay(sweep(0, 180, 1)), withDelay(sweep(180, 0, -1))], [{ name: 'angle', id: 'a' }]);
    expect(generateArduinoCode(json)).toBe(`#include <Servo.h>

Servo servo_9;
int angle;

void setup() {
  servo_9.attach(9);
}

void loop() {
  for (int angle = 0; angle <= 180; angle++) {
    servo_9.write(angle);
    delay(15);
  }
  for (int angle = 180; angle >= 0; angle--) {
    servo_9.write(angle);
    delay(15);
  }
}
`);
  });

  it('LCD hello', () => {
    const json = program([], [
      { type: 'arduino_lcd_clear' },
      withInputs('arduino_lcd_print', {}, { VALUE: text('Hello, rOOm!') }),
      delay(1000),
    ]);
    expect(generateArduinoCode(json)).toBe(`#include <Wire.h>
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);

void setup() {
  lcd.init();
  lcd.backlight();
}

void loop() {
  lcd.clear();
  lcd.print("Hello, rOOm!");
  delay(1000);
}
`);
  });
});
