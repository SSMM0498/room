import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Tests without a browser: the Arduino simulator (tests/arduino, see its
// README.md) and the pure rules of the school (tests/school).
export default defineConfig({
  resolve: {
    alias: {
      '~~': fileURLToPath(new URL('.', import.meta.url)),
      '~': fileURLToPath(new URL('./app', import.meta.url)),
      '#shared': fileURLToPath(new URL('./shared', import.meta.url)),
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
