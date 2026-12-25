let loading: Promise<typeof import('./blocks')> | null = null;

/**
 * Loads the block editor (Blockly) the first time it is needed.
 *
 * The text editor (Monaco) installs a global `define`, which Blockly's files
 * take for a module loader of their own: they then hand themselves to it
 * instead of to us, and it refuses them. The sign they look for is put away
 * while they load; Monaco itself does not need it.
 */
export function loadBlocks(): Promise<typeof import('./blocks')> {
  loading ??= (async () => {
    const define = (globalThis as { define?: { amd?: unknown } }).define;
    const amd = define?.amd;
    if (define) define.amd = undefined;
    try {
      return await import('./blocks');
    } finally {
      if (define) define.amd = amd;
    }
  })().catch((error) => {
    loading = null;
    throw error;
  });
  return loading;
}
