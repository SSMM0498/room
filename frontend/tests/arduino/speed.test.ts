import { describe, expect, it } from 'vitest';
import { ARDUINO_EXAMPLES } from '~/lib/arduino/examples';
import { benchForExample } from './helpers';

/**
 * Simulation speed of the twelve examples, as a share of real time.
 *
 * The target is 100 % on the reference machine, which is not this one in
 * general: the test reports the figures, and only fails under 100 % when
 * ARDUINO_SPEED_ASSERT=1 is set.
 */
const SIMULATED_MS = 5000;

describe('simulation speed', () => {
  it.each(ARDUINO_EXAMPLES.map(example => [example.id]))('%s keeps up with real time', async (id) => {
    const bench = await benchForExample(id);
    bench.run(200); // warm-up, so that the engine has compiled the hot loop

    const started = performance.now();
    // Snapshots 60 times per simulated second, as the page takes them.
    for (let elapsed = 0; elapsed < SIMULATED_MS; elapsed += 1000 / 60) {
      bench.run(1000 / 60);
      bench.core.snapshot();
    }
    const percent = Math.round((SIMULATED_MS / (performance.now() - started)) * 100);
    process.stdout.write(`  ${id}: ${percent} % of real time\n`);

    if (process.env.ARDUINO_SPEED_ASSERT === '1') expect(percent).toBeGreaterThanOrEqual(100);
  });
});
