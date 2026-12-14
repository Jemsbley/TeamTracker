import { describe, expect, it } from 'vitest';
import { ALL_AGENTS } from '../../src/constants';
import {
  agentKey,
  canonicalAgent,
  reportWithCanonicalAgents,
  withCanonicalAgents,
} from '../../src/utils/agentName';
import type { ScoutingReport } from '../../src/types';
import { game, stat } from './fixtures';

describe('agentKey', () => {
  it('keeps only lowercase letters and digits', () => {
    expect(agentKey('KAY/O')).toBe('kayo');
    expect(agentKey('Kayo')).toBe('kayo');
    expect(agentKey('kay-o')).toBe('kayo');
    expect(agentKey(' Jett ')).toBe('jett');
    expect(agentKey('')).toBe('');
  });

  it('gives every agent a distinct key', () => {
    expect(new Set(ALL_AGENTS.map(agentKey)).size).toBe(ALL_AGENTS.length);
  });
});

describe('canonicalAgent', () => {
  it('maps any spelling to the display name', () => {
    expect(canonicalAgent('Kayo')).toBe('KAY/O');
    expect(canonicalAgent('kay/o')).toBe('KAY/O');
    expect(canonicalAgent('jett')).toBe('Jett');
    expect(canonicalAgent('KILLJOY')).toBe('Killjoy');
  });

  it('leaves every canonical name as is', () => {
    for (const a of ALL_AGENTS) expect(canonicalAgent(a)).toBe(a);
  });

  it('returns unknown and empty names unchanged', () => {
    expect(canonicalAgent('Mystery')).toBe('Mystery');
    expect(canonicalAgent('')).toBe('');
  });
});

describe('withCanonicalAgents', () => {
  it('returns the same game when nothing needs renaming', () => {
    const g = game({ stats: [stat({ agent: 'Jett' }), stat({ agent: 'KAY/O' })] });
    expect(withCanonicalAgents(g)).toBe(g);
  });

  it('renames stat line agents without mutating the original', () => {
    const g = game({ stats: [stat({ agent: 'Jett' }), stat({ agent: 'Kayo' })] });
    const out = withCanonicalAgents(g);
    expect(out).not.toBe(g);
    expect(out.stats.map((s) => s.agent)).toEqual(['Jett', 'KAY/O']);
    expect(g.stats[1].agent).toBe('Kayo');
    expect(out.id).toBe(g.id);
  });
});

describe('reportWithCanonicalAgents', () => {
  const report = (comps: string[][]): ScoutingReport => ({
    id: 'r',
    teamName: 'Opp',
    maps: [{ map: 'Bind', wins: 1, losses: 0, comps }],
  });

  it('returns the same report without maps or when names are already canonical', () => {
    const none: ScoutingReport = { id: 'r', teamName: 'Opp', tags: [] };
    expect(reportWithCanonicalAgents(none)).toBe(none);
    const ok = report([['Jett', 'KAY/O', '']]);
    expect(reportWithCanonicalAgents(ok)).toBe(ok);
  });

  it('renames comp agents', () => {
    const old = report([['Jett', 'Kayo', ''], ['omen']]);
    const out = reportWithCanonicalAgents(old);
    expect(out.maps![0].comps).toEqual([['Jett', 'KAY/O', ''], ['Omen']]);
    expect(old.maps![0].comps[0][1]).toBe('Kayo');
  });
});
