import { describe, expect, it } from 'vitest';
import { AGENT_ABILITIES, ALL_AGENTS, MAPS } from '../../src/constants';
import { ABILITY_SLOTS, abilityIconUrl } from '../../src/utils/abilities';
import { agentIconUrl } from '../../src/utils/agentIcon';
import { mapIconUrl } from '../../src/utils/mapIcon';
import { minimapUrl } from '../../src/utils/minimapIcon';

/**
 * The agent and ability art ships as small WebP (see
 * scripts/optimize-images.mjs). Every agent and ability the app knows about
 * must still resolve to an image, and the multi-megabyte PNGs must not creep
 * back into the bundle.
 */

// Every file in the art folders, as Vite sees it. `?raw` reads each file as
// text: binary decodes to roughly one character per byte (never more), which
// is close enough to guard against multi-megabyte originals coming back,
// without needing Node's fs.
const agentFiles = import.meta.glob('../../src/assets/agents/*', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;
const abilityFiles = import.meta.glob('../../src/assets/abilities/*/*', {
  query: '?url',
  import: 'default',
  eager: true,
}) as Record<string, string>;
const logo = import.meta.glob('../../src/assets/icons/generator.png', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

/** Approximate size of a file read with `?raw`. */
const bytes = (raw: string) => raw.length;
const pngs = (files: Record<string, string>) => Object.keys(files).filter((f) => /\.png$/i.test(f));

const isWebp = (url: string | undefined) => /\.webp(\?|$)/.test(url ?? '');

describe('agent art', () => {
  it('resolves a WebP portrait for every agent', () => {
    for (const a of ALL_AGENTS) {
      expect(agentIconUrl(a), a).toBeTypeOf('string');
      expect(isWebp(agentIconUrl(a)), a).toBe(true);
    }
  });

  it('ships no agent PNGs and keeps each portrait small', () => {
    expect(Object.keys(agentFiles).length).toBeGreaterThanOrEqual(ALL_AGENTS.length);
    expect(pngs(agentFiles)).toEqual([]);
    for (const [f, data] of Object.entries(agentFiles)) {
      expect(bytes(data), f).toBeLessThan(40 * 1024);
    }
  });
});

describe('ability art', () => {
  it('resolves a WebP icon for all four slots of every agent', () => {
    for (const a of Object.keys(AGENT_ABILITIES)) {
      for (const s of ABILITY_SLOTS) {
        expect(abilityIconUrl(a, s), `${a} ${s}`).toBeTypeOf('string');
        expect(isWebp(abilityIconUrl(a, s)), `${a} ${s}`).toBe(true);
      }
    }
  });

  it('covers every agent on the roster of agents', () => {
    for (const a of ALL_AGENTS) {
      for (const s of ABILITY_SLOTS) expect(abilityIconUrl(a, s), `${a} ${s}`).toBeTypeOf('string');
    }
  });

  it('ships no ability PNGs', () => {
    expect(Object.keys(abilityFiles).length).toBeGreaterThanOrEqual(ALL_AGENTS.length * 4);
    expect(pngs(abilityFiles)).toEqual([]);
  });
});

describe('map art', () => {
  it('still resolves splash art and a minimap for every map', () => {
    for (const m of MAPS) {
      expect(mapIconUrl(m), m).toBeTypeOf('string');
      expect(minimapUrl(m), m).toBeTypeOf('string');
    }
  });
});

describe('logo', () => {
  it('stays a light PNG, since every page header loads it', () => {
    const [data] = Object.values(logo);
    expect(data.slice(1, 4), 'logo is a PNG').toBe('PNG');
    expect(bytes(data)).toBeLessThan(64 * 1024);
  });
});
