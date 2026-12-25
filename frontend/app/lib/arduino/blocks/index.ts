import * as Blockly from 'blockly/core';
import 'blockly/blocks';
import * as en from 'blockly/msg/en';
import { BLOCK_DEFINITIONS } from './defs';
import { arduinoGenerator } from './generator';
import { blockMessages, type BlocksLocale } from './messages';

// Entry point of the block programming library. Everything here works without
// a browser (Blockly's headless Workspace), so the generated text can be rebuilt
// from the saved JSON anywhere, tests included.

export { arduinoGenerator, Order } from './generator';
export { buildToolbox, variablesFlyout } from './toolbox';
export { blockMessages, type BlocksLocale } from './messages';
export { Blockly };

let registered = false;

/** Registers the Arduino blocks once, with English labels until a language is applied. */
export function registerArduinoBlocks(): void {
  if (registered) return;
  registered = true;
  Blockly.setLocale(en as unknown as Record<string, string>);
  Blockly.setLocale(blockMessages('en'));
  Blockly.defineBlocksWithJsonArray(BLOCK_DEFINITIONS);
  // The program block is the root of every program: it cannot be removed.
  const block = Blockly.Blocks['arduino_program'] as { init: () => void };
  const jsonInit = block.init;
  block.init = function (this: Blockly.Block) {
    jsonInit.call(this);
    this.setDeletable(false);
  };
}

/** Applies Blockly's own messages and rOOm's, in the given language. Blocks made afterwards use it. */
export async function applyBlocksLocale(locale: BlocksLocale): Promise<void> {
  registerArduinoBlocks();
  if (locale === 'fr') {
    const fr = await import('blockly/msg/fr');
    Blockly.setLocale(fr as unknown as Record<string, string>);
  } else {
    Blockly.setLocale(en as unknown as Record<string, string>);
  }
  Blockly.setLocale(blockMessages(locale));
}

/** A starting workspace: the program block alone, with empty setup and loop. */
export function emptyBlocksProgram(): unknown {
  return {
    blocks: {
      languageVersion: 0,
      blocks: [{ type: 'arduino_program', id: 'arduino-program', x: 24, y: 24 }],
    },
  };
}

/** Loads the saved JSON in a headless workspace; falls back to the empty program for unusable input. */
function withWorkspace<T>(blocksJson: unknown, use: (ws: Blockly.Workspace) => T): T {
  registerArduinoBlocks();
  const ws = new Blockly.Workspace();
  try {
    const state = blocksJson && typeof blocksJson === 'object' ? blocksJson : emptyBlocksProgram();
    try {
      Blockly.serialization.workspaces.load(state as object, ws);
    } catch {
      ws.clear();
      Blockly.serialization.workspaces.load(emptyBlocksProgram() as object, ws);
    }
    return use(ws);
  } finally {
    ws.dispose();
  }
}

/** The C++ sketch of a block program (Blockly JSON as saved by the editor). */
export function generateArduinoCode(blocksJson: unknown): string {
  return withWorkspace(blocksJson, (ws) => arduinoGenerator.workspaceToCode(ws));
}

/** Same as generateArduinoCode, for the one-way "blocks to text" conversion: the header says the text is now free to edit. */
export function blocksToText(blocksJson: unknown): string {
  const header = '// Generated from blocks by rOOm. This text is yours now: it does not turn back into blocks.\n';
  return header + generateArduinoCode(blocksJson);
}
