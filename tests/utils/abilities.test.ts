import { describe, expect, it } from 'vitest';
import { AGENT_ABILITIES, ALL_AGENTS, MAPS } from '../../src/constants';
import { ABILITY_SLOTS, abilityIconUrl, abilityName, aggregateAbilities } from '../../src/utils/abilities';
import { agentIconUrl } from '../../src/utils/agentIcon';
import { mapIconUrl } from '../../src/utils/mapIcon';

describe('aggregateAbilities', () => {
  it('puts C/Q/E per round and the ultimate per map', () => {
    const out = aggregateAbilities([
      { c: 10, q: 20, e: 30, x: 2, rounds: 20 },
      undefined,
      { c: 10, q: 0, e: 10, x: 1, rounds: 20 },
    ]);
    expect(out).toEqual({
      c: 0.5,
      q: 0.5,
      e: 1,
      x: 1.5,
      totals: { c: 20, q: 20, e: 40, x: 3 },
      rounds: 40,
      maps: 2,
    });
  });

  it('is null when nothing recorded casts', () => {
    expect(aggregateAbilities([])).toBeNull();
    expect(aggregateAbilities([undefined, undefined])).toBeNull();
  });

  it('gives 0 per round when no rounds were recorded', () => {
    expect(aggregateAbilities([{ c: 3, q: 3, e: 3, x: 1, rounds: 0 }])).toMatchObject({ c: 0, q: 0, e: 0, x: 1 });
  });
});

describe('ability names and icons', () => {
  it('names abilities by agent and slot, under any agent spelling', () => {
    expect(abilityName('Jett', 'c')).toBe('Cloudburst');
    expect(abilityName('Kayo', 'x')).toBe('NULL/cmd');
    expect(abilityName('KAY/O', 'q')).toBe('FLASH/drive');
  });

  it('falls back to the keybind for unknown agents', () => {
    expect(abilityName('Mystery', 'e')).toBe('E');
  });

  it('names all four slots for every agent', () => {
    expect(ABILITY_SLOTS).toEqual(['c', 'q', 'e', 'x']);
    for (const a of ALL_AGENTS) {
      expect(AGENT_ABILITIES[a]).toBeDefined();
      for (const s of ABILITY_SLOTS) expect(abilityName(a, s)).not.toBe(s.toUpperCase());
    }
  });

  it('finds ability icons by agent key', () => {
    expect(abilityIconUrl('Jett', 'c')).toBeTypeOf('string');
    expect(abilityIconUrl('KAY/O', 'x')).toBeTypeOf('string');
    expect(abilityIconUrl('Mystery', 'c')).toBeUndefined();
  });

  it('finds agent icons for every agent, under any spelling', () => {
    for (const a of ALL_AGENTS) expect(agentIconUrl(a)).toBeTypeOf('string');
    expect(agentIconUrl('kayo')).toBe(agentIconUrl('KAY/O'));
    expect(agentIconUrl('')).toBeUndefined();
    expect(agentIconUrl(null)).toBeUndefined();
    expect(agentIconUrl('Mystery')).toBeUndefined();
  });

  it('finds map art for every map, case-insensitively', () => {
    for (const m of MAPS) expect(mapIconUrl(m)).toBeTypeOf('string');
    expect(mapIconUrl('bind')).toBe(mapIconUrl('Bind'));
    expect(mapIconUrl(undefined)).toBeUndefined();
    expect(mapIconUrl('Atlantis')).toBeUndefined();
  });
});
