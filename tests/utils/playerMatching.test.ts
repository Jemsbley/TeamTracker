import { describe, expect, it } from 'vitest';
import { guessUsTeam, matchPlayersToRoster } from '../../src/utils/playerMatching';
import type { TrackerImportedPlayer } from '../../src/utils/trackerImport';
import type { Player } from '../../src/types';

const tp = (identifier: string, team: 'Red' | 'Blue' = 'Red'): TrackerImportedPlayer => {
  const { playerId: _p, ...s } = {
    playerId: '',
    agent: 'Jett',
    acs: 200,
    hsPercent: 20,
    kills: 10,
    deaths: 10,
    assists: 5,
    damageDelta: 0,
    adr: 130,
    kastPercent: 70,
    firstKills: 1,
    firstDeaths: 1,
    multikills: 0,
  };
  return { identifier, name: identifier.split('#')[0], team, agent: 'Jett', stat: s };
};
const rp = (id: string, name: string, lastSeenIgn?: string): Player => ({
  id,
  rosterId: 'r',
  name,
  isMainRoster: true,
  lastSeenIgn,
});

describe('guessUsTeam', () => {
  const roster = [rp('p1', 'Ace'), rp('p2', 'Bolt', 'Thunder#NA1'), rp('p3', 'Cinder')];

  it('picks the side with more recognizable players', () => {
    const players = [tp('Ace#NA1', 'Blue'), tp('Thunder#NA1', 'Blue'), tp('Cinder#X', 'Red'), tp('Zed#EU', 'Red')];
    expect(guessUsTeam(players, roster)).toBe('Blue');
  });

  it('matches remembered identifiers and names case-insensitively', () => {
    expect(guessUsTeam([tp('thunder#na1', 'Blue')], roster)).toBe('Blue');
    expect(guessUsTeam([tp('ACE#1', 'Red')], roster)).toBe('Red');
  });

  it('prefers Red on a tie', () => {
    expect(guessUsTeam([tp('Ace#1', 'Blue'), tp('Cinder#1', 'Red')], roster)).toBe('Red');
  });

  it('is null when nobody is recognizable (fuzzy names do not count)', () => {
    expect(guessUsTeam([tp('Acey#1', 'Red'), tp('Zed#1', 'Blue')], roster)).toBeNull();
    expect(guessUsTeam([], roster)).toBeNull();
  });
});

describe('matchPlayersToRoster', () => {
  it('matches a remembered identifier first, even over an exact name', () => {
    // "Bolt#NA1" was last seen as p9, though p2 is named Bolt.
    const roster = [rp('p2', 'Bolt'), rp('p9', 'Someone', 'Bolt#NA1')];
    expect(matchPlayersToRoster([tp('Bolt#NA1')], roster)).toEqual({ 'Bolt#NA1': 'p9' });
  });

  it('then matches exact display names, case-insensitively', () => {
    const roster = [rp('p1', 'ace'), rp('p2', 'Bolt')];
    expect(matchPlayersToRoster([tp('ACE#1'), tp('Bolt#2')], roster)).toEqual({ 'ACE#1': 'p1', 'Bolt#2': 'p2' });
  });

  it('then the closest name above the similarity threshold', () => {
    const roster = [rp('p1', 'Cinder'), rp('p2', 'Echo')];
    // "Cindr" vs "Cinder": 1 edit over 6 chars = 0.83.
    expect(matchPlayersToRoster([tp('Cindr#1')], roster)).toEqual({ 'Cindr#1': 'p1' });
  });

  it('leaves a weak fuzzy match unassigned', () => {
    const roster = [rp('p1', 'Cinder')];
    expect(matchPlayersToRoster([tp('Zephyr#1')], roster)).toEqual({});
  });

  it('assigns each roster player at most once', () => {
    const roster = [rp('p1', 'Ace')];
    const out = matchPlayersToRoster([tp('Ace#1'), tp('Ace#2')], roster);
    expect(out).toEqual({ 'Ace#1': 'p1' });
  });

  it('does not let a fuzzy match steal a player claimed by an exact one', () => {
    const roster = [rp('p1', 'Dusk'), rp('p2', 'Dust')];
    // "Dusk" matches p1 exactly; "Dusky" is then fuzzily closest to the
    // remaining "Dust" (0.6) rather than the taken "Dusk".
    const out = matchPlayersToRoster([tp('Dusky#1'), tp('Dusk#1')], roster);
    expect(out['Dusk#1']).toBe('p1');
    expect(out['Dusky#1']).toBe('p2');
  });

  it('returns {} with no players', () => {
    expect(matchPlayersToRoster([], [rp('p1', 'Ace')])).toEqual({});
    expect(matchPlayersToRoster([tp('Ace#1')], [])).toEqual({});
  });
});
