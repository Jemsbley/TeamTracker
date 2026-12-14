import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Absolute paths: vitest resolves a relative setupFiles entry against the
// parent folder first, so './tests/setup.ts' would pick up the frontend's
// tests/setup.ts at the repo root.
const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    globalSetup: [here('./tests/globalSetup.ts')],
    setupFiles: [here('./tests/setup.ts')],
    // Every file shares one test database, wiped before each test.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 60_000,
    // Routes log the 500s some tests provoke on purpose; only show console
    // output for tests that fail.
    silent: 'passed-only',
  },
});
