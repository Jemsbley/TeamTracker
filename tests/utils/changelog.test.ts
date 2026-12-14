import { describe, expect, it } from 'vitest';
import { CHANGELOG, formatReleaseDate } from '../../src/utils/changelog';
import pkg from '../../package.json';

const OPTS: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'long', day: 'numeric' };

describe('formatReleaseDate', () => {
  it('formats the date as a local calendar date, not UTC midnight', () => {
    // Parsed as UTC, "2026-12-14" is 7pm on Dec 13 in New York.
    expect(formatReleaseDate('2026-12-14')).toBe(new Date(2026, 11, 14).toLocaleDateString(undefined, OPTS));
    expect(formatReleaseDate('2026-12-14')).not.toBe(new Date(2026, 11, 13).toLocaleDateString(undefined, OPTS));
  });

  it('handles the first of the month and of the year', () => {
    expect(formatReleaseDate('2026-01-01')).toBe(new Date(2026, 0, 1).toLocaleDateString(undefined, OPTS));
    expect(formatReleaseDate('2026-03-01')).toBe(new Date(2026, 2, 1).toLocaleDateString(undefined, OPTS));
  });
});

describe('CHANGELOG', () => {
  const semver = (v: string) => v.split('.').map(Number);
  const cmp = (a: string, b: string) => {
    const [x, y] = [semver(a), semver(b)];
    for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
    return 0;
  };

  it('shows the package version in the header chip', () => {
    expect(CHANGELOG[0].version).toBe(pkg.version);
  });

  it('lists unique semver versions, newest first', () => {
    const versions = CHANGELOG.map((e) => e.version);
    for (const v of versions) expect(v).toMatch(/^\d+\.\d+\.\d+$/);
    expect(new Set(versions).size).toBe(versions.length);
    for (let i = 1; i < versions.length; i++) expect(cmp(versions[i - 1], versions[i])).toBeGreaterThan(0);
  });

  it('dates every entry with a real ISO date, never going forward in time down the list', () => {
    for (const e of CHANGELOG) {
      expect(e.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isNaN(new Date(`${e.date}T00:00:00`).getTime())).toBe(false);
    }
    for (let i = 1; i < CHANGELOG.length; i++) expect(CHANGELOG[i - 1].date >= CHANGELOG[i].date).toBe(true);
  });

  it('gives every entry a title and non-empty change lines', () => {
    for (const e of CHANGELOG) {
      expect(e.title.trim()).not.toBe('');
      for (const c of e.changes) expect(c.trim()).not.toBe('');
    }
  });
});
