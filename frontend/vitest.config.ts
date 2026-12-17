import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Tests of the Arduino simulator. They run without a browser: the simulation
// core does not depend on the display. See tests/arduino/README.md.
export default defineConfig({
  resolve: {
    alias: {
      '~~': fileURLToPath(new URL('.', import.meta.url)),
      '~': fileURLToPath(new URL('./app', import.meta.url)),
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
