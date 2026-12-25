// JSON definitions of rOOm's Arduino blocks (the standard Blockly blocks for
// logic, loops, numbers, text and variables are reused as they are).
// Block labels live in messages.ts and are read as "%{BKY_...}".

type Json = Record<string, unknown>;

export const HUE = {
  program: 20,
  pins: 190,
  time: 45,
  math: 230,
  variables: 330,
  serial: 290,
  components: 160,
} as const;

const DIGITAL_PINS: Array<[string, string]> = [
  ...Array.from({ length: 14 }, (_, i): [string, string] => [`D${i}`, String(i)]),
  ...Array.from({ length: 6 }, (_, i): [string, string] => [`A${i}`, `A${i}`]),
];
const PWM_PINS: Array<[string, string]> = [3, 5, 6, 9, 10, 11].map((n): [string, string] => [`D${n}`, String(n)]);
const ANALOG_PINS: Array<[string, string]> = Array.from({ length: 6 }, (_, i): [string, string] => [`A${i}`, `A${i}`]);

const pin = (name: string, options = DIGITAL_PINS): Json => ({ type: 'field_dropdown', name, options });
const input = (name: string, check?: string): Json => ({ type: 'input_value', name, ...(check ? { check } : {}) });

/** A statement block (has previous/next connections). */
function statement(type: string, hue: number, args: Json[], extra: Json = {}): Json {
  const key = type.replace(/^arduino_/, '').toUpperCase();
  return {
    type,
    message0: `%{BKY_ARDU_${key}}`,
    args0: args,
    previousStatement: null,
    nextStatement: null,
    colour: hue,
    tooltip: `%{BKY_ARDU_${key}_TIP}`,
    ...extra,
  };
}

/** A value block (has an output). */
function value(type: string, hue: number, args: Json[]): Json {
  const key = type.replace(/^arduino_/, '').toUpperCase();
  return {
    type,
    message0: `%{BKY_ARDU_${key}}`,
    args0: args,
    output: null,
    colour: hue,
    tooltip: `%{BKY_ARDU_${key}_TIP}`,
  };
}

const dropdown = (name: string, options: Array<[string, string]>): Json => ({ type: 'field_dropdown', name, options });

export const BLOCK_DEFINITIONS: Json[] = [
  // Structure: the one block every program hangs from.
  {
    type: 'arduino_program',
    message0: '%{BKY_ARDU_PROGRAM}',
    message1: '%{BKY_ARDU_PROGRAM_SETUP} %1',
    args1: [{ type: 'input_statement', name: 'SETUP' }],
    message2: '%{BKY_ARDU_PROGRAM_LOOP} %1',
    args2: [{ type: 'input_statement', name: 'LOOP' }],
    colour: HUE.program,
    tooltip: '%{BKY_ARDU_PROGRAM_TIP}',
  },

  // Pins
  statement('arduino_pinmode', HUE.pins, [
    pin('PIN'),
    dropdown('MODE', [
      ['%{BKY_ARDU_MODE_INPUT}', 'INPUT'],
      ['%{BKY_ARDU_MODE_OUTPUT}', 'OUTPUT'],
      ['%{BKY_ARDU_MODE_PULLUP}', 'INPUT_PULLUP'],
    ]),
  ]),
  statement('arduino_digital_write', HUE.pins, [pin('PIN'), input('VALUE')]),
  value('arduino_digital_read', HUE.pins, [pin('PIN')]),
  statement('arduino_analog_write', HUE.pins, [pin('PIN', PWM_PINS), input('VALUE')]),
  value('arduino_analog_read', HUE.pins, [pin('PIN', ANALOG_PINS)]),
  {
    type: 'arduino_high_low',
    message0: '%1',
    args0: [dropdown('VALUE', [['HIGH', 'HIGH'], ['LOW', 'LOW']])],
    output: null,
    colour: HUE.pins,
    tooltip: '%{BKY_ARDU_HIGH_LOW_TIP}',
  },

  // Time
  statement('arduino_delay', HUE.time, [input('MS')]),
  statement('arduino_delay_us', HUE.time, [input('US')]),
  value('arduino_millis', HUE.time, []),
  value('arduino_micros', HUE.time, []),

  // Math
  value('arduino_map', HUE.math, [input('VALUE'), input('FROM_LOW'), input('FROM_HIGH'), input('TO_LOW'), input('TO_HIGH')]),
  value('arduino_constrain', HUE.math, [input('VALUE'), input('LOW'), input('HIGH')]),
  value('arduino_random', HUE.math, [input('MIN'), input('MAX')]),
  value('arduino_abs', HUE.math, [input('VALUE')]),
  value('arduino_minmax', HUE.math, [dropdown('OP', [['%{BKY_ARDU_MIN}', 'min'], ['%{BKY_ARDU_MAX}', 'max']]), input('A'), input('B')]),

  // Variables: a typed declaration (the plain get/set/change blocks are Blockly's)
  statement('arduino_var_declare', HUE.variables, [
    dropdown('TYPE', [
      ['%{BKY_ARDU_TYPE_INT}', 'int'],
      ['%{BKY_ARDU_TYPE_FLOAT}', 'float'],
      ['%{BKY_ARDU_TYPE_BOOL}', 'bool'],
      ['%{BKY_ARDU_TYPE_STRING}', 'String'],
    ]),
    { type: 'field_variable', name: 'VAR', variable: 'item' },
    input('VALUE'),
  ]),

  // Serial
  statement('arduino_serial_begin', HUE.serial, [dropdown('BAUD', [['9600', '9600'], ['115200', '115200']])]),
  statement('arduino_serial_print', HUE.serial, [
    dropdown('KIND', [['%{BKY_ARDU_SERIAL_PRINT_PLAIN}', 'print'], ['%{BKY_ARDU_SERIAL_PRINT_LINE}', 'println']]),
    input('VALUE'),
  ]),
  value('arduino_serial_available', HUE.serial, []),
  value('arduino_serial_read', HUE.serial, []),
  value('arduino_serial_parseint', HUE.serial, []),

  // Components
  statement('arduino_led_set', HUE.components, [pin('PIN'), dropdown('STATE', [['%{BKY_ARDU_STATE_ON}', 'HIGH'], ['%{BKY_ARDU_STATE_OFF}', 'LOW']])]),
  statement('arduino_led_brightness', HUE.components, [pin('PIN', PWM_PINS), input('VALUE')]),
  statement('arduino_rgb', HUE.components, [pin('R_PIN', PWM_PINS), pin('G_PIN', PWM_PINS), pin('B_PIN', PWM_PINS), input('R'), input('G'), input('B')]),
  statement('arduino_buzzer_tone', HUE.components, [pin('PIN'), input('FREQ')]),
  statement('arduino_buzzer_tone_ms', HUE.components, [pin('PIN'), input('FREQ'), input('MS')]),
  statement('arduino_buzzer_off', HUE.components, [pin('PIN')]),
  value('arduino_button', HUE.components, [pin('PIN')]),
  value('arduino_pot', HUE.components, [pin('PIN', ANALOG_PINS)]),
  value('arduino_ldr', HUE.components, [pin('PIN', ANALOG_PINS)]),
  value('arduino_tmp36', HUE.components, [pin('PIN', ANALOG_PINS)]),
  statement('arduino_servo_write', HUE.components, [pin('PIN'), input('ANGLE')]),
  value('arduino_ultrasonic', HUE.components, [pin('TRIG'), pin('ECHO')]),
  statement('arduino_lcd_init', HUE.components, [dropdown('ADDR', [['0x27', '0x27'], ['0x3F', '0x3F']])]),
  statement('arduino_lcd_print', HUE.components, [input('VALUE')]),
  statement('arduino_lcd_cursor', HUE.components, [input('COL'), input('ROW')]),
  statement('arduino_lcd_clear', HUE.components, []),
];
