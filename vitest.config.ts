import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      include: ['tests/**/*.test.{ts,tsx}'],
      environment: 'jsdom',
      setupFiles: ['./tests/setup.ts'],
      // CSS is skipped in tests, except index.css, which the colorblind
      // coverage test reads as text.
      css: { include: [/src\/index\.css/] },
      // A fixed zone with a non-zero UTC offset, so date code that slips back
      // to UTC fails here rather than only for users in the evening.
      env: { TZ: 'America/New_York' },
      restoreMocks: true,
    },
  })
);
