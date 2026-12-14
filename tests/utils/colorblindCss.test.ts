import { describe, expect, it } from 'vitest';
import css from '../../src/index.css?raw';

// Every source file's text, read through Vite (index.css holds the overrides
// themselves, so it's read separately above).
const sources = import.meta.glob('../../src/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

describe('colorblind mode covers every red/green class', () => {
  it('has an html.colorblind override for each red/green utility the app uses', () => {
    const used = new Set<string>();
    for (const text of Object.values(sources)) {
      for (const m of text.matchAll(/\b(?:text|bg|border)-(?:green|red|emerald)-\d{2,3}(?:\/\d+)?/g)) {
        used.add(m[0]);
      }
    }
    expect(used.size).toBeGreaterThan(10); // the scan found the app's files
    expect(css).toContain('html.colorblind'); // and really read index.css
    const missing = [...used].filter((cls) => !css.includes(`html.colorblind .${cls.replace('/', '\\/')} `));
    // A new red/green class needs a matching rule in src/index.css.
    expect(missing).toEqual([]);
  });
});
