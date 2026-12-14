import { describe, expect, it } from 'vitest';
import pkg from '../../package.json';
import { CHANGELOG, formatReleaseDate } from '../../src/utils/changelog';

/** [major, minor, patch] of an x.y.z version. */
function parts(v: string): number[] {
  return v.split('.').map(Number);
}

function compare(a: string, b: string): number {
  const [pa, pb] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
}

describe('release hygiene', () => {
  it('package.json version matches the newest changelog entry', () => {
    expect(CHANGELOG[0].version).toBe(pkg.version);
  });

  it('every version is x.y.z', () => {
    for (const e of CHANGELOG) expect(e.version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('versions are strictly descending (newest first, no duplicates)', () => {
    for (let i = 1; i < CHANGELOG.length; i++) {
      expect(
        compare(CHANGELOG[i - 1].version, CHANGELOG[i].version),
        `${CHANGELOG[i - 1].version} should be newer than ${CHANGELOG[i].version}`
      ).toBeGreaterThan(0);
    }
  });

  it('dates are real YYYY-MM-DD dates, never going forward in time down the list', () => {
    for (const e of CHANGELOG) {
      expect(e.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const d = new Date(`${e.date}T00:00:00`);
      expect(Number.isNaN(d.getTime()), `${e.version} date ${e.date}`).toBe(false);
      // Rejects rollovers like 2026-02-30.
      const [y, m, day] = e.date.split('-').map(Number);
      expect([d.getFullYear(), d.getMonth() + 1, d.getDate()]).toEqual([y, m, day]);
    }
    for (let i = 1; i < CHANGELOG.length; i++) {
      expect(CHANGELOG[i - 1].date >= CHANGELOG[i].date).toBe(true);
    }
  });

  it('every entry has a title, and the newest lists what changed', () => {
    for (const e of CHANGELOG) expect(e.title.trim()).not.toBe('');
    expect(CHANGELOG[0].changes.length).toBeGreaterThan(0);
  });

  it('release dates display on the day they say, not a day early', () => {
    expect(formatReleaseDate('2026-12-14')).toContain('14');
  });
});
