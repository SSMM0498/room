import * as Blockly from 'blockly/core';

// The Arduino C++ generator. A block program is turned into one sketch:
//   includes, globals (components, then variables), helper functions, setup(), loop().
// The generator keeps a few sets while it walks the blocks (includes, globals,
// helpers, lines to add to setup) so each is emitted exactly once, whatever
// the number of blocks that need it.

/** Operator precedence, close to C++'s: a lower number binds tighter. */
export const Order = {
  ATOMIC: 0,
  FUNCTION_CALL: 2,
  UNARY: 3,
  MULTIPLICATIVE: 5,
  ADDITIVE: 6,
  RELATIONAL: 8,
  EQUALITY: 9,
  LOGICAL_AND: 13,
  LOGICAL_OR: 14,
  ASSIGNMENT: 16,
  NONE: 99,
} as const;

// Names a user variable must not take: C++ keywords, Arduino functions and
// constants, and the identifiers the component blocks create (lcd).
const RESERVED = [
  'alignas', 'auto', 'bool', 'break', 'case', 'catch', 'char', 'class', 'const', 'continue', 'default', 'delete', 'do',
  'double', 'else', 'enum', 'false', 'float', 'for', 'if', 'int', 'long', 'namespace', 'new', 'private', 'public',
  'return', 'short', 'signed', 'sizeof', 'static', 'struct', 'switch', 'this', 'true', 'try', 'typedef', 'union',
  'unsigned', 'void', 'volatile', 'while', 'String', 'Serial', 'Servo', 'Wire', 'lcd', 'setup', 'loop',
  'pinMode', 'digitalWrite', 'digitalRead', 'analogRead', 'analogWrite', 'delay', 'delayMicroseconds', 'millis',
  'micros', 'map', 'constrain', 'random', 'abs', 'min', 'max', 'pow', 'tone', 'noTone', 'pulseIn', 'readDistanceCm',
  'HIGH', 'LOW', 'INPUT', 'OUTPUT', 'INPUT_PULLUP', 'LED_BUILTIN', 'byte', 'word', 'boolean',
].join(',');

const INCLUDE_ORDER = ['Servo.h', 'Wire.h', 'LiquidCrystal_I2C.h'];

// Blocks that read or write a variable through a "VAR" field.
const VARIABLE_BLOCKS = new Set(['variables_get', 'variables_set', 'math_change', 'arduino_var_declare']);

const ULTRASONIC_HELPER = `long readDistanceCm(int trig, int echo) {
  digitalWrite(trig, LOW);
  delayMicroseconds(2);
  digitalWrite(trig, HIGH);
  delayMicroseconds(10);
  digitalWrite(trig, LOW);
  // The timeout (30 ms, about 5 m) keeps the program from waiting for an echo that never comes.
  long duration = pulseIn(echo, HIGH, 30000);
  return duration / 58;
}`;

type BlockResult = string | [string, number] | null;

export class ArduinoGenerator extends Blockly.CodeGenerator {
  readonly includes = new Set<string>();
  readonly globals = new Map<string, string>();
  readonly helpers = new Map<string, string>();
  readonly setupLines = new Set<string>();
  private readonly varTypes = new Map<string, string>();
  private readonly usedVars = new Set<string>();
  private workspace: Blockly.Workspace | null = null;
  lcdAddress = '0x27';

  constructor() {
    super('Arduino');
    this.INDENT = '  ';
    // Chains of && and || read the same without parentheses.
    this.ORDER_OVERRIDES = [
      [Order.LOGICAL_AND, Order.LOGICAL_AND],
      [Order.LOGICAL_OR, Order.LOGICAL_OR],
    ];
    this.addReservedWords(RESERVED);
  }

  override init(workspace: Blockly.Workspace): void {
    super.init(workspace);
    this.workspace = workspace;
    this.includes.clear();
    this.globals.clear();
    this.helpers.clear();
    this.setupLines.clear();
    this.varTypes.clear();
    this.usedVars.clear();
    this.lcdAddress = '0x27';

    this.nameDB_ = new Blockly.Names(RESERVED);
    this.nameDB_.setVariableMap(workspace.getVariableMap());
    this.nameDB_.populateVariables(workspace);

    for (const block of workspace.getAllBlocks(true)) {
      if (VARIABLE_BLOCKS.has(block.type)) {
        const id = String(block.getFieldValue('VAR'));
        this.usedVars.add(id);
        if (block.type === 'arduino_var_declare' && !this.varTypes.has(id)) {
          this.varTypes.set(id, String(block.getFieldValue('TYPE')));
        }
      } else if (block.type === 'arduino_lcd_init') {
        this.lcdAddress = String(block.getFieldValue('ADDR'));
      }
    }
  }

  /** Only the program block produces code: loose blocks next to it are ignored. */
  override workspaceToCode(workspace?: Blockly.Workspace): string {
    const ws = workspace ?? (Blockly.getMainWorkspace() as Blockly.Workspace);
    this.init(ws);
    const program = ws.getTopBlocks(true).find((b) => b.type === 'arduino_program' && b.isEnabled());
    let body = 'void setup() {\n}\n\nvoid loop() {\n}\n';
    if (program) {
      const result = this.blockToCode(program);
      body = Array.isArray(result) ? result[0] : result;
    }
    return this.finish(body);
  }

  override finish(code: string): string {
    const includes = INCLUDE_ORDER.filter((name) => this.includes.has(name)).map((name) => `#include <${name}>`);

    const globals = [...this.globals.values()];
    for (const model of this.workspace?.getVariableMap().getAllVariables() ?? []) {
      const id = model.getId();
      if (!this.usedVars.has(id)) continue;
      globals.push(`${this.varTypes.get(id) ?? 'int'} ${this.getVariableName(id)};`);
    }

    const sections = [includes.join('\n'), globals.join('\n'), [...this.helpers.values()].join('\n\n'), code.trimEnd()];
    return sections.filter((s) => s.length > 0).join('\n\n') + '\n';
  }

  override scrubNakedValue(line: string): string {
    return line + ';\n';
  }

  override scrub_(block: Blockly.Block, code: string, thisOnly?: boolean): string {
    let comment = '';
    if (!block.outputConnection) {
      const text = block.getCommentText();
      if (text) comment = this.prefixLines(text + '\n', '// ');
    }
    const next = block.nextConnection?.targetBlock() ?? null;
    const nextCode = thisOnly ? '' : (this.blockToCode(next) as string);
    return comment + code + nextCode;
  }

  /** C string literal. */
  quote_(text: string): string {
    return `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`;
  }

  /** The value connected to an input, or a fallback so incomplete blocks still give valid C++. */
  val(block: Blockly.Block, name: string, order: number = Order.NONE, fallback = '0'): string {
    return this.valueToCode(block, name, order) || fallback;
  }

  /** A line that setup() must run before the user's own setup blocks (pin modes, attach, init). */
  addSetup(line: string): void {
    this.setupLines.add(line);
  }

  addGlobal(key: string, line: string): void {
    if (!this.globals.has(key)) this.globals.set(key, line);
  }

  /** The screen is declared once, whichever LCD block comes first. */
  useLcd(): void {
    this.includes.add('Wire.h');
    this.includes.add('LiquidCrystal_I2C.h');
    this.addGlobal('lcd', `LiquidCrystal_I2C lcd(${this.lcdAddress}, 16, 2);`);
    this.addSetup('lcd.init();');
    this.addSetup('lcd.backlight();');
  }

  useServo(pin: string): string {
    const name = `servo_${pin}`;
    this.includes.add('Servo.h');
    this.addGlobal(name, `Servo ${name};`);
    this.addSetup(`${name}.attach(${pin});`);
    return name;
  }

  useUltrasonic(trig: string, echo: string): void {
    this.helpers.set('readDistanceCm', ULTRASONIC_HELPER);
    this.addSetup(`pinMode(${trig}, OUTPUT);`);
    this.addSetup(`pinMode(${echo}, INPUT);`);
  }

  distinctName(base: string): string {
    return this.nameDB_!.getDistinctName(base, Blockly.Names.NameType.VARIABLE);
  }
}

export const arduinoGenerator = new ArduinoGenerator();

type G = ArduinoGenerator;
type B = Blockly.Block;
const f = (block: B, name: string): string => String(block.getFieldValue(name));
const call = (code: string): [string, number] => [code, Order.FUNCTION_CALL];
const fb = arduinoGenerator.forBlock as Record<string, (block: B, g: G) => BlockResult>;

// --- Structure ---------------------------------------------------------
fb.arduino_program = (block, g) => {
  // Both bodies are generated first: component blocks inside them add lines to setup.
  const setup = g.statementToCode(block, 'SETUP');
  const loop = g.statementToCode(block, 'LOOP');
  const auto = [...g.setupLines].map((line) => g.INDENT + line + '\n').join('');
  return `void setup() {\n${auto}${setup}}\n\nvoid loop() {\n${loop}}\n`;
};

// --- Pins --------------------------------------------------------------
fb.arduino_pinmode = (b) => `pinMode(${f(b, 'PIN')}, ${f(b, 'MODE')});\n`;
fb.arduino_digital_write = (b, g) => `digitalWrite(${f(b, 'PIN')}, ${g.val(b, 'VALUE', Order.NONE, 'LOW')});\n`;
fb.arduino_digital_read = (b) => call(`digitalRead(${f(b, 'PIN')})`);
fb.arduino_analog_write = (b, g) => `analogWrite(${f(b, 'PIN')}, ${g.val(b, 'VALUE')});\n`;
fb.arduino_analog_read = (b) => call(`analogRead(${f(b, 'PIN')})`);
fb.arduino_high_low = (b) => [f(b, 'VALUE'), Order.ATOMIC];

// --- Time --------------------------------------------------------------
fb.arduino_delay = (b, g) => `delay(${g.val(b, 'MS', Order.NONE, '1000')});\n`;
fb.arduino_delay_us = (b, g) => `delayMicroseconds(${g.val(b, 'US', Order.NONE, '10')});\n`;
fb.arduino_millis = () => call('millis()');
fb.arduino_micros = () => call('micros()');

// --- Logic (Blockly's standard blocks) ----------------------------------
fb.controls_if = (b, g) => {
  let code = '';
  let n = 0;
  do {
    const cond = g.val(b, `IF${n}`, Order.NONE, 'false');
    const branch = g.statementToCode(b, `DO${n}`);
    code += `${n > 0 ? ' else ' : ''}if (${cond}) {\n${branch}}`;
    n++;
  } while (b.getInput(`IF${n}`));
  if (b.getInput('ELSE')) code += ` else {\n${g.statementToCode(b, 'ELSE')}}`;
  return code + '\n';
};
const COMPARE: Record<string, string> = { EQ: '==', NEQ: '!=', LT: '<', LTE: '<=', GT: '>', GTE: '>=' };
fb.logic_compare = (b, g) => {
  const op = f(b, 'OP');
  const order = op === 'EQ' || op === 'NEQ' ? Order.EQUALITY : Order.RELATIONAL;
  return [`${g.val(b, 'A', order)} ${COMPARE[op]} ${g.val(b, 'B', order)}`, order];
};
fb.logic_operation = (b, g) => {
  const and = f(b, 'OP') === 'AND';
  const order = and ? Order.LOGICAL_AND : Order.LOGICAL_OR;
  return [`${g.val(b, 'A', order, 'false')} ${and ? '&&' : '||'} ${g.val(b, 'B', order, 'false')}`, order];
};
fb.logic_negate = (b, g) => [`!${g.val(b, 'BOOL', Order.UNARY, 'true')}`, Order.UNARY];
fb.logic_boolean = (b) => [f(b, 'BOOL') === 'TRUE' ? 'true' : 'false', Order.ATOMIC];

// --- Loops -------------------------------------------------------------
fb.controls_repeat_ext = (b, g) => {
  const times = g.val(b, 'TIMES', Order.RELATIONAL);
  const counter = g.distinctName('count');
  return `for (int ${counter} = 0; ${counter} < ${times}; ${counter}++) {\n${g.statementToCode(b, 'DO')}}\n`;
};
fb.controls_whileUntil = (b, g) => {
  const until = f(b, 'MODE') === 'UNTIL';
  const cond = g.val(b, 'BOOL', until ? Order.UNARY : Order.NONE, until ? 'true' : 'false');
  return `while (${until ? '!' : ''}${cond}) {\n${g.statementToCode(b, 'DO')}}\n`;
};
fb.controls_for = (b, g) => {
  const name = g.getVariableName(f(b, 'VAR'));
  const from = g.val(b, 'FROM', Order.NONE, '0');
  const to = g.val(b, 'TO', Order.RELATIONAL, '0');
  const by = g.val(b, 'BY', Order.ASSIGNMENT, '1');
  const literal = /^-?\d+$/.test(by);
  // With a literal step the direction is known; otherwise count upwards.
  const down = literal && Number(by) < 0;
  const step = by === '1' ? `${name}++` : by === '-1' ? `${name}--` : `${name} += ${by}`;
  return `for (int ${name} = ${from}; ${name} ${down ? '>=' : '<='} ${to}; ${step}) {\n${g.statementToCode(b, 'DO')}}\n`;
};
fb.controls_flow_statements = (b) => (f(b, 'FLOW') === 'BREAK' ? 'break;\n' : 'continue;\n');

// --- Math --------------------------------------------------------------
fb.math_number = (b) => {
  const n = Number(b.getFieldValue('NUM'));
  return [String(n), n < 0 ? Order.UNARY : Order.ATOMIC];
};
fb.math_arithmetic = (b, g) => {
  const op = f(b, 'OP');
  if (op === 'POWER') return call(`pow(${g.val(b, 'A')}, ${g.val(b, 'B')})`);
  const sign = { ADD: '+', MINUS: '-', MULTIPLY: '*', DIVIDE: '/' }[op]!;
  const order = op === 'ADD' || op === 'MINUS' ? Order.ADDITIVE : Order.MULTIPLICATIVE;
  return [`${g.val(b, 'A', order)} ${sign} ${g.val(b, 'B', order)}`, order];
};
fb.arduino_map = (b, g) =>
  call(`map(${['VALUE', 'FROM_LOW', 'FROM_HIGH', 'TO_LOW', 'TO_HIGH'].map((n) => g.val(b, n)).join(', ')})`);
fb.arduino_constrain = (b, g) => call(`constrain(${g.val(b, 'VALUE')}, ${g.val(b, 'LOW')}, ${g.val(b, 'HIGH')})`);
fb.arduino_random = (b, g) => {
  // Arduino's random() leaves the maximum out; the block includes it.
  const max = g.val(b, 'MAX', Order.ADDITIVE);
  const upper = /^\d+$/.test(max) ? String(Number(max) + 1) : `${max} + 1`;
  return call(`random(${g.val(b, 'MIN')}, ${upper})`);
};
fb.arduino_abs = (b, g) => call(`abs(${g.val(b, 'VALUE')})`);
fb.arduino_minmax = (b, g) => call(`${f(b, 'OP')}(${g.val(b, 'A')}, ${g.val(b, 'B')})`);

// --- Text --------------------------------------------------------------
fb.text = (b, g) => [g.quote_(f(b, 'TEXT')), Order.ATOMIC];
fb.text_join = (b, g) => {
  const count = Number((b as unknown as { itemCount_?: number }).itemCount_ ?? 0);
  if (count === 0) return ['""', Order.ATOMIC];
  const literal = /^"(?:[^"\\]|\\.)*"$/;
  const parts: string[] = [];
  for (let i = 0; i < count; i++) {
    const code = g.val(b, `ADD${i}`, Order.NONE, '""');
    const isText = b.getInputTargetBlock(`ADD${i}`)?.type === 'text_join';
    // The first operand must be a String object, or + would add pointers.
    parts.push(isText || (literal.test(code) && i > 0) ? code : `String(${code})`);
  }
  return parts.length === 1 ? [parts[0]!, Order.FUNCTION_CALL] : [parts.join(' + '), Order.ADDITIVE];
};

// --- Variables ---------------------------------------------------------
fb.variables_get = (b, g) => [g.getVariableName(f(b, 'VAR')), Order.ATOMIC];
fb.variables_set = (b, g) => `${g.getVariableName(f(b, 'VAR'))} = ${g.val(b, 'VALUE', Order.ASSIGNMENT)};\n`;
fb.math_change = (b, g) => `${g.getVariableName(f(b, 'VAR'))} += ${g.val(b, 'DELTA', Order.ASSIGNMENT)};\n`;
fb.arduino_var_declare = (b, g) => {
  const empty = { int: '0', float: '0.0', bool: 'false', String: '""' }[f(b, 'TYPE')] ?? '0';
  return `${g.getVariableName(f(b, 'VAR'))} = ${g.val(b, 'VALUE', Order.ASSIGNMENT, empty)};\n`;
};

// --- Serial ------------------------------------------------------------
fb.arduino_serial_begin = (b) => `Serial.begin(${f(b, 'BAUD')});\n`;
fb.arduino_serial_print = (b, g) => `Serial.${f(b, 'KIND')}(${g.val(b, 'VALUE', Order.NONE, '""')});\n`;
fb.arduino_serial_available = () => call('Serial.available()');
fb.arduino_serial_read = () => call('Serial.read()');
fb.arduino_serial_parseint = () => call('Serial.parseInt()');

// --- Components --------------------------------------------------------
// Component blocks configure their own pins, in setup(), before the user's blocks.
fb.arduino_led_set = (b, g) => {
  g.addSetup(`pinMode(${f(b, 'PIN')}, OUTPUT);`);
  return `digitalWrite(${f(b, 'PIN')}, ${f(b, 'STATE')});\n`;
};
fb.arduino_led_brightness = (b, g) => {
  g.addSetup(`pinMode(${f(b, 'PIN')}, OUTPUT);`);
  return `analogWrite(${f(b, 'PIN')}, ${g.val(b, 'VALUE')});\n`;
};
fb.arduino_rgb = (b, g) => {
  let code = '';
  for (const [pinField, valueField] of [['R_PIN', 'R'], ['G_PIN', 'G'], ['B_PIN', 'B']] as const) {
    g.addSetup(`pinMode(${f(b, pinField)}, OUTPUT);`);
    code += `analogWrite(${f(b, pinField)}, ${g.val(b, valueField)});\n`;
  }
  return code;
};
fb.arduino_buzzer_tone = (b, g) => {
  g.addSetup(`pinMode(${f(b, 'PIN')}, OUTPUT);`);
  return `tone(${f(b, 'PIN')}, ${g.val(b, 'FREQ', Order.NONE, '440')});\n`;
};
fb.arduino_buzzer_tone_ms = (b, g) => {
  g.addSetup(`pinMode(${f(b, 'PIN')}, OUTPUT);`);
  return `tone(${f(b, 'PIN')}, ${g.val(b, 'FREQ', Order.NONE, '440')}, ${g.val(b, 'MS', Order.NONE, '500')});\n`;
};
fb.arduino_buzzer_off = (b) => `noTone(${f(b, 'PIN')});\n`;
// Button convention: wired between the pin and GND, read with the internal pull-up,
// so "pressed" is LOW.
fb.arduino_button = (b, g) => {
  g.addSetup(`pinMode(${f(b, 'PIN')}, INPUT_PULLUP);`);
  return [`digitalRead(${f(b, 'PIN')}) == LOW`, Order.EQUALITY];
};
fb.arduino_pot = (b) => call(`analogRead(${f(b, 'PIN')})`);
fb.arduino_ldr = (b) => call(`analogRead(${f(b, 'PIN')})`);
fb.arduino_tmp36 = (b) => [`(analogRead(${f(b, 'PIN')}) * 5.0 / 1023.0 - 0.5) * 100.0`, Order.MULTIPLICATIVE];
fb.arduino_servo_write = (b, g) => `${g.useServo(f(b, 'PIN'))}.write(${g.val(b, 'ANGLE', Order.NONE, '90')});\n`;
fb.arduino_ultrasonic = (b, g) => {
  g.useUltrasonic(f(b, 'TRIG'), f(b, 'ECHO'));
  return call(`readDistanceCm(${f(b, 'TRIG')}, ${f(b, 'ECHO')})`);
};
fb.arduino_lcd_init = (_b, g) => {
  g.useLcd();
  return '';
};
fb.arduino_lcd_print = (b, g) => {
  g.useLcd();
  return `lcd.print(${g.val(b, 'VALUE', Order.NONE, '""')});\n`;
};
fb.arduino_lcd_cursor = (b, g) => {
  g.useLcd();
  return `lcd.setCursor(${g.val(b, 'COL')}, ${g.val(b, 'ROW')});\n`;
};
fb.arduino_lcd_clear = (_b, g) => {
  g.useLcd();
  return 'lcd.clear();\n';
};
