import { describe, expect, it } from 'vitest';
import {
  CATEGORY_LABEL,
  HALF_LENGTH,
  aggregateEconomy,
  categorizeRound,
  countConditionMatches,
  deriveScore,
  effectiveClutchWon,
  effectiveScore,
  gameEconomy,
  halfInfo,
  isForceEligibleSlot,
  isUserCategorizedSlot,
  mergeEconomy,
  pct,
  roundConditionMatches,
  roundsPlayedIn,
  scorelineOccurred,
  sideOfRound,
  timelineConditionsMatch,
  visibleRoundCount,
  type CountCondition,
  type RoundCondition,
} from '../../src/utils/rounds';
import type { Round, TradeCounts } from '../../src/types';
import { seedRandom, sampleState } from '../helpers';
import { game, rounds, stat } from './fixtures';

const W = (o: Partial<Round> = {}): Round => ({ result: 'W', ...o });
const L = (o: Partial<Round> = {}): Round => ({ result: 'L', ...o });
const blank = (n: number): Round[] => Array.from({ length: n }, () => ({}));

describe('halfInfo', () => {
  it('maps indices to half and slot', () => {
    expect(HALF_LENGTH).toBe(12);
    expect(halfInfo(0)).toEqual({ half: 1, slot: 0 });
    expect(halfInfo(11)).toEqual({ half: 1, slot: 11 });
    expect(halfInfo(12)).toEqual({ half: 2, slot: 0 });
    expect(halfInfo(23)).toEqual({ half: 2, slot: 11 });
  });

  it('is null for overtime', () => {
    expect(halfInfo(24)).toBeNull();
    expect(halfInfo(30)).toBeNull();
  });
});

describe('sideOfRound', () => {
  it('keeps the starting side for the first half and swaps for the second', () => {
    expect(sideOfRound(0, 'Attack')).toBe('Attack');
    expect(sideOfRound(11, 'Attack')).toBe('Attack');
    expect(sideOfRound(12, 'Attack')).toBe('Defense');
    expect(sideOfRound(23, 'Attack')).toBe('Defense');
    expect(sideOfRound(0, 'Defense')).toBe('Defense');
    expect(sideOfRound(12, 'Defense')).toBe('Attack');
  });

  it('alternates every OT round, round 25 opposite the starting side', () => {
    expect([24, 25, 26, 27].map((i) => sideOfRound(i, 'Attack'))).toEqual([
      'Defense',
      'Attack',
      'Defense',
      'Attack',
    ]);
    expect([24, 25, 26, 27].map((i) => sideOfRound(i, 'Defense'))).toEqual([
      'Attack',
      'Defense',
      'Attack',
      'Defense',
    ]);
  });
});

describe('categorizeRound', () => {
  it('makes the first round of each half a pistol', () => {
    const rs = [...rounds('LWWWWWWWWWWW'), ...rounds('WLLLLLLLLLLL')];
    expect(categorizeRound(rs, 0)).toBe('pistol');
    expect(categorizeRound(rs, 12)).toBe('pistol');
  });

  it('makes round 2 antieco after a won pistol, eco after a lost one', () => {
    expect(categorizeRound(rounds('WW'), 1)).toBe('antieco');
    expect(categorizeRound(rounds('LW'), 1)).toBe('eco');
    expect(categorizeRound([{}, W()], 1)).toBe('other');
  });

  it('uses the second half\'s own pistol for its round 2 and 3', () => {
    const rs = [...rounds('LLLLLLLLLLLL'), ...rounds('WWW')];
    expect(categorizeRound(rs, 13)).toBe('antieco');
    expect(categorizeRound(rs, 14)).toBe('bonus');
  });

  it('makes round 3 bonus after two wins, antibonus after two losses, else other', () => {
    expect(categorizeRound(rounds('WWL'), 2)).toBe('bonus');
    expect(categorizeRound(rounds('LLW'), 2)).toBe('antibonus');
    expect(categorizeRound(rounds('WLW'), 2)).toBe('other');
    expect(categorizeRound(rounds('LWW'), 2)).toBe('other');
  });

  it('lets a user tag override rounds 2 and 3', () => {
    for (const cat of ['gun', 'save', 'force'] as const) {
      expect(categorizeRound([W(), W({ category: cat })], 1)).toBe(cat);
      expect(categorizeRound([W(), W(), L({ category: cat })], 2)).toBe(cat);
    }
  });

  it('never overrides the pistol with a tag', () => {
    expect(categorizeRound([W({ category: 'force' })], 0)).toBe('pistol');
  });

  it('uses only the user tag for rounds 4-12 and OT', () => {
    const rs = [...rounds('WWW'), W({ category: 'gun' }), L({ category: 'save' }), W({ category: 'force' }), W()];
    expect(categorizeRound(rs, 3)).toBe('gun');
    expect(categorizeRound(rs, 4)).toBe('save');
    expect(categorizeRound(rs, 5)).toBe('force');
    expect(categorizeRound(rs, 6)).toBe('other');
    const ot = [...rounds('WL'.repeat(12)), W({ category: 'gun' }), L({ category: 'save' }), W({ category: 'force' }), W()];
    expect(categorizeRound(ot, 24)).toBe('gun');
    expect(categorizeRound(ot, 25)).toBe('save');
    expect(categorizeRound(ot, 26)).toBe('force');
    expect(categorizeRound(ot, 27)).toBe('other');
  });

  it('has a label for every category', () => {
    expect(Object.keys(CATEGORY_LABEL).sort()).toEqual(
      ['antibonus', 'antieco', 'bonus', 'eco', 'force', 'gun', 'other', 'pistol', 'save'].sort()
    );
  });
});

describe('isUserCategorizedSlot / isForceEligibleSlot', () => {
  it('lets users mark gun/save from round 4 of each half, and every OT round', () => {
    expect([0, 1, 2, 3, 11, 12, 14, 15, 24, 25].map(isUserCategorizedSlot)).toEqual([
      false, false, false, true, true, false, false, true, true, true,
    ]);
  });

  it('lets any round but a pistol be marked force', () => {
    expect([0, 1, 2, 11, 12, 13, 24].map(isForceEligibleSlot)).toEqual([
      false, true, true, true, false, true, true,
    ]);
  });
});

describe('gameEconomy', () => {
  // Attack first. Played rounds: 0-5 and 12-15 (6-11 not entered).
  const rs: Round[] = [
    W({ firstBlood: true, planted: true }), // 0 attack pistol W, plant + postplant win
    W(), // 1 antieco W
    L({ firstBlood: false }), // 2 bonus L
    W({ category: 'gun', clutch: true, clutchWon: true }), // 3
    L({ category: 'save', clutch: true }), // 4 clutch, outcome from result: lost
    W({ category: 'force' }), // 5
    ...blank(6), // 6-11
    L({ planted: true }), // 12 defense pistol L, opp planted
    L(), // 13 eco L
    W(), // 14 antibonus W
    W({ planted: true }), // 15 retake W
  ];
  const g = game({ startingSide: 'Attack', rounds: rs });
  const eco = gameEconomy(g);

  it('counts played rounds and wins', () => {
    expect(eco.total).toBe(10);
    expect(eco.totalWins).toBe(6);
  });

  it('buckets pistols by side', () => {
    expect(eco.attackPistol).toEqual({ wins: 1, total: 1 });
    expect(eco.defensePistol).toEqual({ wins: 0, total: 1 });
  });

  it('buckets every economy category', () => {
    expect(eco.antieco).toEqual({ wins: 1, total: 1 });
    expect(eco.eco).toEqual({ wins: 0, total: 1 });
    expect(eco.bonus).toEqual({ wins: 0, total: 1 });
    expect(eco.antibonus).toEqual({ wins: 1, total: 1 });
    expect(eco.gun).toEqual({ wins: 1, total: 1 });
    expect(eco.save).toEqual({ wins: 0, total: 1 });
    expect(eco.force).toEqual({ wins: 1, total: 1 });
  });

  it('splits first blood vs not (unset counts as no first blood)', () => {
    expect(eco.firstBlood).toEqual({ wins: 1, total: 1 });
    expect(eco.noFirstBlood).toEqual({ wins: 5, total: 9 });
  });

  it('counts clutches, falling back to the round result for the outcome', () => {
    expect(eco.clutch).toEqual({ wins: 1, total: 2 });
  });

  it('counts plants and post-plant/retake wins per side', () => {
    expect(eco.attack).toEqual({ rounds: 6, plants: 1, postplantWins: 1 });
    expect(eco.defense).toEqual({ rounds: 4, plantsAllowed: 2, retakeWins: 1 });
  });

  it('has zero trades without trade data', () => {
    expect(eco.trades).toEqual({
      kills: 0, killsTraded: 0, deaths: 0, deathsTraded: 0,
      firstKills: 0, firstKillsTraded: 0, firstDeaths: 0, firstDeathsTraded: 0,
    });
  });

  it('skips side-based buckets without a starting side', () => {
    const e = gameEconomy(game({ rounds: rs }));
    expect(e.attackPistol.total + e.defensePistol.total).toBe(0);
    expect(e.attack.rounds + e.defense.rounds).toBe(0);
    expect(e.antieco).toEqual({ wins: 1, total: 1 });
    expect(e.total).toBe(10);
  });

  it('handles a game with no rounds', () => {
    const e = gameEconomy(game());
    expect(e.total).toBe(0);
    expect(e.totalWins).toBe(0);
  });

  it('sums the stat lines\' trade counts', () => {
    const t: TradeCounts = {
      kills: 4, killsTraded: 1, deaths: 3, deathsTraded: 2,
      firstKills: 1, firstKillsTraded: 0, firstDeaths: 1, firstDeathsTraded: 1,
    };
    const e = gameEconomy(game({ stats: [stat({ trades: t }), stat({ trades: t }), stat()] }));
    expect(e.trades.kills).toBe(8);
    expect(e.trades.deathsTraded).toBe(4);
    expect(e.trades.firstDeathsTraded).toBe(2);
  });
});

describe('mergeEconomy / aggregateEconomy', () => {
  const g = game({ startingSide: 'Defense', rounds: [W({ planted: true, firstBlood: true }), L(), W({ category: 'gun' })] });

  it('adds every counter', () => {
    const one = gameEconomy(g);
    const two = mergeEconomy(one, one);
    expect(two.total).toBe(6);
    expect(two.totalWins).toBe(4);
    expect(two.defensePistol).toEqual({ wins: 2, total: 2 });
    expect(two.antieco).toEqual({ wins: 0, total: 2 });
    expect(two.gun).toEqual({ wins: 2, total: 2 });
    expect(two.firstBlood).toEqual({ wins: 2, total: 2 });
    expect(two.defense).toEqual({ rounds: 6, plantsAllowed: 2, retakeWins: 2 });
    expect(two.attack).toEqual({ rounds: 0, plants: 0, postplantWins: 0 });
  });

  it('aggregates a list of games, empty list being all zero', () => {
    expect(aggregateEconomy([g, g])).toEqual(mergeEconomy(gameEconomy(g), gameEconomy(g)));
    expect(aggregateEconomy([]).total).toBe(0);
  });
});

describe('visibleRoundCount', () => {
  it('is 24 for an empty or partial regulation game', () => {
    expect(visibleRoundCount([])).toBe(24);
    expect(visibleRoundCount(rounds('WWL'))).toBe(24);
  });

  it('stops at the 13th win with a 2-round lead', () => {
    expect(visibleRoundCount(rounds('W'.repeat(13) + '-'.repeat(11)))).toBe(13);
    expect(visibleRoundCount(rounds('L'.repeat(13)))).toBe(13);
    expect(visibleRoundCount(rounds('W'.repeat(12) + 'L'.repeat(11) + 'W'))).toBe(24);
  });

  it('does not truncate when an earlier round is still empty', () => {
    expect(visibleRoundCount(rounds('-' + 'W'.repeat(13)))).toBe(24);
  });

  it('runs into OT pairs and stops when a pair decides it', () => {
    const reg = 'WL'.repeat(12);
    expect(visibleRoundCount(rounds(reg + 'WW'))).toBe(26);
    expect(visibleRoundCount(rounds(reg + 'WL'))).toBe(26);
    expect(visibleRoundCount(rounds(reg + 'WLLL'))).toBe(28);
    // Rounds past a decided OT are hidden.
    expect(visibleRoundCount(rounds(reg + 'LL' + '--'))).toBe(26);
  });
});

describe('deriveScore / effectiveScore', () => {
  it('derives [ours, theirs] from round results, ignoring unset rounds', () => {
    expect(deriveScore(game({ rounds: rounds('WWL-L') }))).toEqual([2, 2]);
    expect(deriveScore(game({ rounds: [] }))).toBeUndefined();
    expect(deriveScore(game())).toBeUndefined();
  });

  it('prefers rounds over the manual score', () => {
    expect(effectiveScore(game({ rounds: rounds('WL'), scoreFor: 13, scoreAgainst: 2 }))).toEqual([1, 1]);
  });

  // Regression: rounds with no results (the editor pads to 24 as soon as any
  // round is touched) used to read as 0–0 and hide the manual score.
  it('falls back to the manual score when no round has a result', () => {
    expect(effectiveScore(game({ rounds: rounds('-'.repeat(24)), scoreFor: 13, scoreAgainst: 5 }))).toEqual([13, 5]);
    expect(deriveScore(game({ rounds: rounds('-'.repeat(24)) }))).toBeUndefined();
  });

  it('uses round results again as soon as one is entered', () => {
    expect(effectiveScore(game({ rounds: rounds('L' + '-'.repeat(23)), scoreFor: 13, scoreAgainst: 5 }))).toEqual([0, 1]);
  });

  it('falls back to the manual score only when both sides are set', () => {
    expect(effectiveScore(game({ scoreFor: 13, scoreAgainst: 2 }))).toEqual([13, 2]);
    expect(effectiveScore(game({ scoreFor: 0, scoreAgainst: 0 }))).toEqual([0, 0]);
    expect(effectiveScore(game({ scoreFor: 13 }))).toBeUndefined();
    expect(effectiveScore(game())).toBeUndefined();
  });
});

describe('scorelineOccurred', () => {
  const g = game({ rounds: rounds('WL-WW') }); // 1-0, 1-1, 2-1, 3-1

  it('is true for every running score the game passed through', () => {
    expect(scorelineOccurred(g, 0, 0)).toBe(true);
    expect(scorelineOccurred(g, 1, 0)).toBe(true);
    expect(scorelineOccurred(g, 1, 1)).toBe(true);
    expect(scorelineOccurred(g, 2, 1)).toBe(true);
    expect(scorelineOccurred(g, 3, 1)).toBe(true);
  });

  it('is false for scores it never reached', () => {
    expect(scorelineOccurred(g, 0, 1)).toBe(false);
    expect(scorelineOccurred(g, 2, 0)).toBe(false);
    expect(scorelineOccurred(g, 4, 1)).toBe(false);
  });

  it('compares only the final score for manual entries', () => {
    const m = game({ scoreFor: 13, scoreAgainst: 5 });
    expect(scorelineOccurred(m, 13, 5)).toBe(true);
    expect(scorelineOccurred(m, 5, 5)).toBe(false);
    expect(scorelineOccurred(game(), 0, 0)).toBe(false);
  });
});

describe('pct', () => {
  it('formats a rate, dash with no sample', () => {
    expect(pct(1, 3)).toBe('33%');
    expect(pct(1, 3, 1)).toBe('33.3%');
    expect(pct(2, 2)).toBe('100%');
    expect(pct(0, 4)).toBe('0%');
    expect(pct(0, 0)).toBe('–');
  });
});

describe('effectiveClutchWon / roundsPlayedIn', () => {
  it('prefers the explicit clutch outcome', () => {
    expect(effectiveClutchWon(L({ clutchWon: true }))).toBe(true);
    expect(effectiveClutchWon(W({ clutchWon: false }))).toBe(false);
    expect(effectiveClutchWon(W())).toBe(true);
    expect(effectiveClutchWon(L())).toBe(false);
    expect(effectiveClutchWon({})).toBe(false);
  });

  it('counts rounds played from rounds, else the manual score', () => {
    expect(roundsPlayedIn(game({ rounds: rounds('WL--W') }))).toBe(3);
    expect(roundsPlayedIn(game({ scoreFor: 13, scoreAgainst: 9 }))).toBe(22);
    expect(roundsPlayedIn(game())).toBe(0);
  });
});

describe('roundConditionMatches', () => {
  const g = game({
    rounds: [
      W({ firstBlood: true, firstBloodPlayerId: 'p1', planted: true }),
      L({ firstBlood: false, firstDeathPlayerId: 'p2', clutch: true, clutchPlayerId: 'p3' }),
      W({ clutch: true, clutchPlayerId: 'p4', clutchWon: false }),
      {},
    ],
  });
  const c = (roundIndex: number, field: RoundCondition['field'], value: string): RoundCondition => ({
    id: 'c',
    roundIndex,
    field,
    value,
  });

  it('is false for a round that does not exist', () => {
    expect(roundConditionMatches(g, c(10, 'result', 'W'))).toBe(false);
    expect(roundConditionMatches(game(), c(0, 'result', 'W'))).toBe(false);
  });

  it('matches result and category', () => {
    expect(roundConditionMatches(g, c(0, 'result', 'W'))).toBe(true);
    expect(roundConditionMatches(g, c(0, 'result', 'L'))).toBe(false);
    expect(roundConditionMatches(g, c(0, 'category', 'pistol'))).toBe(true);
    expect(roundConditionMatches(g, c(1, 'category', 'antieco'))).toBe(true);
    expect(roundConditionMatches(g, c(1, 'category', 'eco'))).toBe(false);
  });

  it('matches first blood us/them, leaving unset rounds out of both', () => {
    expect(roundConditionMatches(g, c(0, 'firstBlood', 'us'))).toBe(true);
    expect(roundConditionMatches(g, c(1, 'firstBlood', 'them'))).toBe(true);
    expect(roundConditionMatches(g, c(2, 'firstBlood', 'us'))).toBe(false);
    expect(roundConditionMatches(g, c(2, 'firstBlood', 'them'))).toBe(false);
  });

  it('matches the first blood, first death and clutch players', () => {
    expect(roundConditionMatches(g, c(0, 'firstBloodPlayer', 'p1'))).toBe(true);
    expect(roundConditionMatches(g, c(0, 'firstBloodPlayer', 'p2'))).toBe(false);
    expect(roundConditionMatches(g, c(1, 'firstDeathPlayer', 'p2'))).toBe(true);
    expect(roundConditionMatches(g, c(0, 'firstDeathPlayer', ''))).toBe(false);
    expect(roundConditionMatches(g, c(1, 'clutchPlayer', 'p3'))).toBe(true);
    expect(roundConditionMatches(g, c(3, 'clutchPlayer', 'p3'))).toBe(false);
  });

  it('matches planted and clutch yes/no', () => {
    expect(roundConditionMatches(g, c(0, 'planted', 'yes'))).toBe(true);
    expect(roundConditionMatches(g, c(1, 'planted', 'no'))).toBe(true);
    expect(roundConditionMatches(g, c(1, 'planted', 'yes'))).toBe(false);
    expect(roundConditionMatches(g, c(1, 'clutch', 'yes'))).toBe(true);
    expect(roundConditionMatches(g, c(0, 'clutch', 'no'))).toBe(true);
  });

  it('matches clutch result only on clutch rounds', () => {
    expect(roundConditionMatches(g, c(1, 'clutchResult', 'lost'))).toBe(true); // falls back to L
    expect(roundConditionMatches(g, c(2, 'clutchResult', 'lost'))).toBe(true); // explicit false
    expect(roundConditionMatches(g, c(2, 'clutchResult', 'won'))).toBe(false);
    expect(roundConditionMatches(g, c(0, 'clutchResult', 'won'))).toBe(false);
  });
});

describe('countConditionMatches / timelineConditionsMatch', () => {
  const g = game({
    rounds: [
      W({ firstBloodPlayerId: 'p1', clutch: true, clutchPlayerId: 'p1', clutchWon: true }),
      W({ firstBloodPlayerId: 'p1', clutch: true, clutchPlayerId: 'p1' }),
      L({ firstDeathPlayerId: 'p1', clutch: true, clutchPlayerId: 'p1' }),
      L({ firstDeathPlayerId: 'p2', clutch: true, clutchPlayerId: 'p2', clutchWon: false }),
      L({ clutch: false, clutchPlayerId: 'p2' }),
    ],
  });
  const cc = (field: CountCondition['field'], playerId: string, count: number): CountCondition => ({
    id: 'k',
    kind: 'count',
    field,
    playerId,
    count,
  });

  it('tallies per-player events across the game', () => {
    expect(countConditionMatches(g, cc('firstBloodPlayer', 'p1', 2))).toBe(true);
    expect(countConditionMatches(g, cc('firstBloodPlayer', 'p1', 3))).toBe(false);
    expect(countConditionMatches(g, cc('firstDeathPlayer', 'p1', 1))).toBe(true);
    expect(countConditionMatches(g, cc('clutchWonPlayer', 'p1', 2))).toBe(true);
    expect(countConditionMatches(g, cc('clutchLostPlayer', 'p1', 1))).toBe(true);
    expect(countConditionMatches(g, cc('clutchLostPlayer', 'p1', 2))).toBe(false);
    // A round not marked as a clutch never counts.
    expect(countConditionMatches(g, cc('clutchLostPlayer', 'p2', 2))).toBe(false);
    expect(countConditionMatches(g, cc('clutchLostPlayer', 'p2', 1))).toBe(true);
  });

  it('treats a count of 0 as always met', () => {
    expect(countConditionMatches(game(), cc('firstBloodPlayer', 'p9', 0))).toBe(true);
  });

  it('requires every condition', () => {
    const round: RoundCondition = { id: 'r', roundIndex: 0, field: 'result', value: 'W' };
    expect(timelineConditionsMatch(g, [])).toBe(true);
    expect(timelineConditionsMatch(g, [round, cc('firstBloodPlayer', 'p1', 2)])).toBe(true);
    expect(timelineConditionsMatch(g, [round, cc('firstBloodPlayer', 'p1', 3)])).toBe(false);
    expect(timelineConditionsMatch(g, [{ ...round, value: 'L' }])).toBe(false);
  });
});

describe('on the guest sample', () => {
  it('keeps the economy buckets consistent with the round totals', () => {
    seedRandom(11);
    const { games } = sampleState();
    const eco = aggregateEconomy(games);
    const played = games.reduce((n, g) => n + roundsPlayedIn(g), 0);
    const withRounds = games.filter((g) => g.rounds && g.rounds.length);
    expect(eco.total).toBe(withRounds.reduce((n, g) => n + roundsPlayedIn(g), 0));
    expect(eco.total).toBeLessThanOrEqual(played);
    expect(eco.firstBlood.total + eco.noFirstBlood.total).toBe(eco.total);
    expect(eco.firstBlood.wins + eco.noFirstBlood.wins).toBe(eco.totalWins);
    for (const b of [eco.attackPistol, eco.defensePistol, eco.eco, eco.antieco, eco.gun, eco.save, eco.force, eco.clutch]) {
      expect(b.wins).toBeLessThanOrEqual(b.total);
    }
    for (const g of withRounds) {
      const sc = deriveScore(g)!;
      expect(sc[0] + sc[1]).toBe(roundsPlayedIn(g));
      expect(visibleRoundCount(g.rounds!)).toBeGreaterThanOrEqual(13);
    }
  });
});
