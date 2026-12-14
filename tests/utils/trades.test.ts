import { describe, expect, it } from 'vitest';
import {
  TRADE_RATE_KEYS,
  TRADE_STAT_INFO,
  TRADE_WINDOW_MS,
  ZERO_TRADES,
  addTrades,
  computeTrades,
  openerTraded,
  sumTrades,
  tradeFraction,
  tradeRates,
  type TimelineKill,
} from '../../src/utils/trades';
import type { TradeCounts } from '../../src/types';
import { stat } from './fixtures';

// a* are on team A, b* on team B.
const teamOf = (id: string) => (id.startsWith('a') ? 'A' : id.startsWith('b') ? 'B' : undefined);
const k = (round: number, t: number, killer: string, victim: string): TimelineKill => ({ round, t, killer, victim });

describe('computeTrades', () => {
  it('uses a 5 second window', () => {
    expect(TRADE_WINDOW_MS).toBe(5000);
  });

  it('marks a kill traded when the victim\'s team kills the killer within the window', () => {
    const m = computeTrades([k(1, 10_000, 'a1', 'b1'), k(1, 14_000, 'b2', 'a1')], teamOf);
    expect(m.get('a1')).toEqual({
      ...ZERO_TRADES,
      kills: 1, killsTraded: 1, deaths: 1, deathsTraded: 0,
      firstKills: 1, firstKillsTraded: 1,
    });
    expect(m.get('b1')).toEqual({ ...ZERO_TRADES, deaths: 1, deathsTraded: 1, firstDeaths: 1, firstDeathsTraded: 1 });
    expect(m.get('b2')).toEqual({ ...ZERO_TRADES, kills: 1 });
  });

  it('counts exactly 5s as traded but not 5.001s', () => {
    expect(computeTrades([k(1, 0, 'a1', 'b1'), k(1, 5000, 'b2', 'a1')], teamOf).get('b1')!.deathsTraded).toBe(1);
    expect(computeTrades([k(1, 0, 'a1', 'b1'), k(1, 5001, 'b2', 'a1')], teamOf).get('b1')!.deathsTraded).toBe(0);
  });

  it('sorts each round by time and keeps rounds apart', () => {
    const m = computeTrades(
      [k(2, 1000, 'b2', 'a1'), k(1, 3000, 'b1', 'a2'), k(1, 2000, 'a1', 'b3')],
      teamOf
    );
    // Round 1 opener is a1 → b3 at 2s (b1 → a2 at 3s doesn't kill a1, so no trade).
    expect(m.get('a1')!.firstKills).toBe(1);
    expect(m.get('a1')!.killsTraded).toBe(0);
    expect(m.get('b1')!.firstKills).toBe(0);
    // a1's round-2 death doesn't trade its round-1 kill.
    expect(m.get('a1')!.firstDeaths).toBe(1);
    expect(m.get('b2')!.firstKills).toBe(1);
  });

  it('ignores team kills, kills of/by unknown players, and does not count them as openers', () => {
    const m = computeTrades(
      [k(1, 500, 'a1', 'a2'), k(1, 600, 'spike', 'b1'), k(1, 1000, 'a1', 'b2')],
      teamOf
    );
    expect(m.has('a2')).toBe(false);
    expect(m.has('b1')).toBe(false);
    expect(m.get('b2')!.firstDeaths).toBe(1);
  });

  it('only counts the killer dying to the victim\'s team', () => {
    // a2 kills b1, then b2 kills a3 (not the killer): not a trade.
    const m = computeTrades([k(1, 0, 'a2', 'b1'), k(1, 1000, 'b2', 'a3')], teamOf);
    expect(m.get('b1')!.deathsTraded).toBe(0);
  });

  it('is empty with no kills', () => {
    expect(computeTrades([], teamOf).size).toBe(0);
  });
});

describe('openerTraded', () => {
  it('is whether the round\'s first enemy kill was traded', () => {
    expect(openerTraded([k(1, 3000, 'b2', 'a1'), k(1, 1000, 'a1', 'b1')], teamOf)).toBe(true);
    expect(openerTraded([k(1, 1000, 'a1', 'b1'), k(1, 9000, 'b2', 'a1')], teamOf)).toBe(false);
  });

  it('skips team kills when finding the opener, undefined with none', () => {
    expect(openerTraded([k(1, 0, 'a1', 'a2'), k(1, 1000, 'a1', 'b1')], teamOf)).toBe(false);
    expect(openerTraded([k(1, 0, 'a1', 'a2')], teamOf)).toBeUndefined();
    expect(openerTraded([], teamOf)).toBeUndefined();
  });
});

describe('addTrades / sumTrades / tradeRates / tradeFraction', () => {
  const a: TradeCounts = { kills: 10, killsTraded: 2, deaths: 8, deathsTraded: 4, firstKills: 2, firstKillsTraded: 1, firstDeaths: 4, firstDeathsTraded: 1 };

  it('adds field by field', () => {
    expect(addTrades(a, a)).toEqual({ kills: 20, killsTraded: 4, deaths: 16, deathsTraded: 8, firstKills: 4, firstKillsTraded: 2, firstDeaths: 8, firstDeathsTraded: 2 });
    expect(addTrades(ZERO_TRADES, a)).toEqual(a);
  });

  it('sums only stat lines with trades, null when none have them', () => {
    expect(sumTrades([stat({ trades: a }), stat(), stat({ trades: a })])).toEqual(addTrades(a, a));
    expect(sumTrades([stat(), stat()])).toBeNull();
    expect(sumTrades([])).toBeNull();
  });

  it('computes the four rates in %, NaN without a sample', () => {
    expect(tradeRates(a)).toEqual({ fdTraded: 25, fbTraded: 50, deathTrade: 50, killTrade: 20 });
    const none = tradeRates(null);
    expect(Object.values(none).every(Number.isNaN)).toBe(true);
    expect(tradeRates(ZERO_TRADES).killTrade).toBeNaN();
  });

  it('gives each rate\'s numerator and denominator', () => {
    expect(tradeFraction(a, 'fdTraded')).toEqual([1, 4]);
    expect(tradeFraction(a, 'fbTraded')).toEqual([1, 2]);
    expect(tradeFraction(a, 'deathTrade')).toEqual([4, 8]);
    expect(tradeFraction(a, 'killTrade')).toEqual([2, 10]);
    expect(tradeFraction(null, 'killTrade')).toEqual([0, 0]);
  });

  it('labels every rate, with the "traded back" ones lower-is-better', () => {
    expect(TRADE_RATE_KEYS).toEqual(Object.keys(TRADE_STAT_INFO));
    expect(TRADE_STAT_INFO.fbTraded.lowerIsBetter).toBe(true);
    expect(TRADE_STAT_INFO.killTrade.lowerIsBetter).toBe(true);
    expect(TRADE_STAT_INFO.fdTraded.lowerIsBetter).toBe(false);
    expect(TRADE_STAT_INFO.deathTrade.lowerIsBetter).toBe(false);
  });
});
