import * as Blockly from 'blockly/core';
import { HUE } from './defs';

// The toolbox (the category list and the blocks in each flyout). Names are read
// from Blockly.Msg when it is built, so call it after the language is applied.

type Item = Record<string, unknown>;

const num = (value: number) => ({ shadow: { type: 'math_number', fields: { NUM: value } } });
const text = (value: string) => ({ shadow: { type: 'text', fields: { TEXT: value } } });
const level = (value: 'HIGH' | 'LOW') => ({ shadow: { type: 'arduino_high_low', fields: { VALUE: value } } });

/** A block with its default pins/values; `shadows` fill value inputs with editable defaults. */
function block(type: string, fields?: Record<string, string>, inputs?: Record<string, unknown>, extra: Item = {}): Item {
  return { kind: 'block', type, ...(fields ? { fields } : {}), ...(inputs ? { inputs } : {}), ...extra };
}

const msg = (key: string): string => Blockly.Msg[key] ?? key;

export function buildToolbox(): Blockly.utils.toolbox.ToolboxDefinition {
  const category = (key: string, colour: number, contents: Item[]): Item => ({
    kind: 'category',
    name: msg(key),
    colour: String(colour),
    contents,
  });

  const toolbox = {
    kind: 'categoryToolbox',
    contents: [
      category('ARDU_CAT_PINS', HUE.pins, [
        block('arduino_pinmode', { PIN: '13', MODE: 'OUTPUT' }),
        block('arduino_digital_write', { PIN: '13' }, { VALUE: level('HIGH') }),
        block('arduino_digital_read', { PIN: '2' }),
        block('arduino_analog_write', { PIN: '9' }, { VALUE: num(128) }),
        block('arduino_analog_read', { PIN: 'A0' }),
        block('arduino_high_low', { VALUE: 'HIGH' }),
      ]),
      category('ARDU_CAT_TIME', HUE.time, [
        block('arduino_delay', undefined, { MS: num(1000) }),
        block('arduino_delay_us', undefined, { US: num(10) }),
        block('arduino_millis'),
        block('arduino_micros'),
      ]),
      category('ARDU_CAT_LOGIC', 210, [
        block('controls_if'),
        block('controls_if', undefined, undefined, { extraState: { hasElse: true } }),
        block('controls_if', undefined, undefined, { extraState: { elseIfCount: 1, hasElse: true } }),
        block('logic_compare', { OP: 'EQ' }, { A: num(0), B: num(0) }),
        block('logic_operation', { OP: 'AND' }),
        block('logic_negate'),
        block('logic_boolean', { BOOL: 'TRUE' }),
        block('arduino_high_low', { VALUE: 'HIGH' }),
      ]),
      category('ARDU_CAT_LOOPS', 120, [
        block('controls_repeat_ext', undefined, { TIMES: num(10) }),
        block('controls_whileUntil', { MODE: 'WHILE' }),
        block('controls_for', undefined, { FROM: num(1), TO: num(10), BY: num(1) }),
        block('controls_flow_statements', { FLOW: 'BREAK' }),
        block('controls_flow_statements', { FLOW: 'CONTINUE' }),
      ]),
      category('ARDU_CAT_MATH', HUE.math, [
        block('math_number', { NUM: '0' }),
        block('math_arithmetic', { OP: 'ADD' }, { A: num(1), B: num(1) }),
        block('arduino_map', undefined, { VALUE: num(0), FROM_LOW: num(0), FROM_HIGH: num(1023), TO_LOW: num(0), TO_HIGH: num(255) }),
        block('arduino_constrain', undefined, { VALUE: num(0), LOW: num(0), HIGH: num(255) }),
        block('arduino_random', undefined, { MIN: num(1), MAX: num(6) }),
        block('arduino_abs', undefined, { VALUE: num(-1) }),
        block('arduino_minmax', { OP: 'min' }, { A: num(0), B: num(0) }),
      ]),
      category('ARDU_CAT_TEXT', 165, [
        block('text', { TEXT: 'abc' }),
        block('text_join', undefined, undefined, { extraState: { itemCount: 2 } }),
      ]),
      // Filled by a callback (see BlocksEditor): Blockly's variable blocks plus the typed declaration.
      { kind: 'category', name: msg('ARDU_CAT_VARIABLES'), colour: String(HUE.variables), custom: 'ARDU_VARIABLES' },
      category('ARDU_CAT_SERIAL', HUE.serial, [
        block('arduino_serial_begin', { BAUD: '9600' }),
        block('arduino_serial_print', { KIND: 'println' }, { VALUE: text('Hello') }),
        block('arduino_serial_available'),
        block('arduino_serial_read'),
        block('arduino_serial_parseint'),
      ]),
      category('ARDU_CAT_COMPONENTS', HUE.components, [
        block('arduino_led_set', { PIN: '13', STATE: 'HIGH' }),
        block('arduino_led_brightness', { PIN: '9' }, { VALUE: num(128) }),
        block('arduino_rgb', { R_PIN: '9', G_PIN: '10', B_PIN: '11' }, { R: num(255), G: num(0), B: num(0) }),
        block('arduino_buzzer_tone', { PIN: '8' }, { FREQ: num(440) }),
        block('arduino_buzzer_tone_ms', { PIN: '8' }, { FREQ: num(440), MS: num(500) }),
        block('arduino_buzzer_off', { PIN: '8' }),
        block('arduino_button', { PIN: '2' }),
        block('arduino_pot', { PIN: 'A0' }),
        block('arduino_ldr', { PIN: 'A1' }),
        block('arduino_tmp36', { PIN: 'A2' }),
        block('arduino_servo_write', { PIN: '9' }, { ANGLE: num(90) }),
        block('arduino_ultrasonic', { TRIG: '9', ECHO: '10' }),
        block('arduino_lcd_init', { ADDR: '0x27' }),
        block('arduino_lcd_print', undefined, { VALUE: text('Hello') }),
        block('arduino_lcd_cursor', undefined, { COL: num(0), ROW: num(0) }),
        block('arduino_lcd_clear'),
      ]),
    ],
  };
  return toolbox as unknown as Blockly.utils.toolbox.ToolboxDefinition;
}

/** The flyout of the Variables category: Blockly's own blocks and a typed declaration. */
export function variablesFlyout(workspace: Blockly.WorkspaceSvg): Item[] {
  const items = Blockly.Variables.flyoutCategory(workspace) as unknown as Item[];
  const first = workspace.getVariableMap().getAllVariables()[0];
  if (first) items.push(block('arduino_var_declare', { TYPE: 'int' }, { VALUE: num(0) }, { fields: { TYPE: 'int', VAR: { id: first.getId() } } }));
  return items;
}
