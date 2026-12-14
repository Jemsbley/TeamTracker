import { describe, expect, it } from 'vitest';
import { vlrMatchTotals, vlrRating, type VlrMatch, type VlrTotals } from '../../src/utils/vlrRating';
import exampleMatch from '../../vlr-rating/example_match.json';
import expected from '../../vlr-rating/example_expected.json';

const match = exampleMatch as unknown as VlrMatch;
const want = expected as Record<string, { kc: number; dc: number; rounds_died: number; rating: number }>;

describe('vlrMatchTotals on the reference example', () => {
  const totals = vlrMatchTotals(match);

  it('returns totals for every player in the match', () => {
    expect(Object.keys(totals).sort()).toEqual(Object.keys(want).sort());
  });

  for (const id of Object.keys(want)) {
    it(`matches the reference kc, dc, rounds died and rating for ${id}`, () => {
      const t = totals[id];
      expect(Math.abs(t.kc - want[id].kc)).toBeLessThan(1e-6);
      expect(Math.abs(t.dc - want[id].dc)).toBeLessThan(1e-6);
      expect(t.roundsDied).toBe(want[id].rounds_died);
      expect(Math.abs(vlrRating(t)! - want[id].rating)).toBeLessThan(1e-6);
    });
  }

  it('copies rounds, kills, assists and damage from the player list', () => {
    const p = match.players.find((x) => x.id === 'a1')!;
    expect(totals.a1).toMatchObject({ rounds: p.rounds, kills: p.kills, assists: p.assists, damage: p.damage });
  });

  it('charges a team kill to the killer, not the victim (a3 kills a4)', () => {
    expect(totals.a4.dc).toBe(0);
  });

  it('does not depend on the order kills are listed in', () => {
    const shuffled: VlrMatch = {
      ...match,
      rounds: match.rounds.map((r) => ({ ...r, kills: [...r.kills].reverse() })),
    };
    const again = vlrMatchTotals(shuffled);
    for (const id of Object.keys(want)) expect(again[id].kc).toBeCloseTo(totals[id].kc, 9);
  });
});

describe('vlrMatchTotals rules', () => {
  const players = (ids: string[], team: string) =>
    ids.map((id) => ({ id, team, rounds: 1, kills: 0, assists: 0, damage: 0 }));
  const base = { players: [...players(['a1', 'a2', 'a3', 'a4', 'a5'], 'A'), ...players(['b1', 'b2', 'b3', 'b4', 'b5'], 'B')] };

  it('weights an even 5v5 opener at 1 with equal loadouts', () => {
    const t = vlrMatchTotals({ ...base, rounds: [{ loadout: { A: 4000, B: 4000 }, kills: [{ t_ms: 1000, killer: 'a1', victim: 'b1', spike: false }] }] });
    expect(t.a1.kc).toBe(1);
    expect(t.b1.dc).toBe(1);
    expect(t.b1.roundsDied).toBe(1);
    expect(t.a1.roundsDied).toBe(0);
  });

  it('values a kill less when the killer\'s team has the better buy', () => {
    const kill = { t_ms: 1000, killer: 'a1', victim: 'b1', spike: false };
    const even = vlrMatchTotals({ ...base, rounds: [{ loadout: { A: 4000, B: 4000 }, kills: [kill] }] });
    const rich = vlrMatchTotals({ ...base, rounds: [{ loadout: { A: 20000, B: 4000 }, kills: [kill] }] });
    const eco = vlrMatchTotals({ ...base, rounds: [{ loadout: { A: 4000, B: 20000 }, kills: [kill] }] });
    expect(rich.a1.kc).toBeLessThan(even.a1.kc);
    expect(eco.a1.kc).toBeGreaterThan(even.a1.kc);
  });

  it('skips spike deaths but still counts the round died', () => {
    const t = vlrMatchTotals({ ...base, rounds: [{ loadout: {}, kills: [{ t_ms: 99000, killer: 'b1', victim: 'b1', spike: true }] }] });
    expect(t.b1.dc).toBe(0);
    expect(t.b1.roundsDied).toBe(1);
  });

  it('charges a fall to the victim only', () => {
    const t = vlrMatchTotals({ ...base, rounds: [{ loadout: {}, kills: [{ t_ms: 1000, killer: null, victim: 'a2', spike: false }] }] });
    expect(t.a2.dc).toBe(1);
    expect(Object.values(t).reduce((n, x) => n + x.kc, 0)).toBe(0);
  });

  it('ignores deaths of players not in the match', () => {
    const t = vlrMatchTotals({ ...base, rounds: [{ loadout: {}, kills: [{ t_ms: 1000, killer: 'a1', victim: 'ghost', spike: false }] }] });
    expect(t.a1.kc).toBe(0);
  });
});

describe('vlrRating', () => {
  const totals = (o: Partial<VlrTotals>): VlrTotals => ({ rounds: 20, kills: 0, assists: 0, damage: 0, kc: 0, dc: 0, roundsDied: 0, ...o });

  it('is null for a player with no rounds', () => {
    expect(vlrRating(totals({ rounds: 0 }))).toBeNull();
  });

  it('never goes below 0.01', () => {
    expect(vlrRating(totals({ dc: 100, roundsDied: 20 }))).toBe(0.01);
  });

  it('rises with kills and falls with deaths', () => {
    const mid = vlrRating(totals({ kills: 15, kc: 12, dc: 12, roundsDied: 15, damage: 3000 }))!;
    expect(vlrRating(totals({ kills: 20, kc: 16, dc: 12, roundsDied: 15, damage: 3000 }))!).toBeGreaterThan(mid);
    expect(vlrRating(totals({ kills: 15, kc: 12, dc: 16, roundsDied: 18, damage: 3000 }))!).toBeLessThan(mid);
  });
});
