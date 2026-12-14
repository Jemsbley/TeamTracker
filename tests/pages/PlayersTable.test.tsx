import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import PlayersPage from '../../src/pages/PlayersPage';
import { hydrateSettings } from '../../src/settingsStore';
import { fixtureState } from '../fixtures';
import { loadState, renderAt, resetApp } from '../helpers';

const headers = () => screen.getAllByRole('columnheader').map((h) => h.textContent ?? '');
const hasHeader = (label: string) => headers().some((h) => h.replace(/[▲▼↑↓\s]/g, '') === label);

beforeEach(() => {
  resetApp();
  loadState(fixtureState());
});

describe('Players page: per-agent table columns', () => {
  it('has no column menu: which stats show is set in Settings', () => {
    renderAt(<PlayersPage />, '/players?roster=r1&player=p1');
    expect(screen.queryByRole('button', { name: /columns/i })).not.toBeInTheDocument();
    for (const label of ['GP', 'ACS', 'KDR', 'BestMap', 'Abil']) expect(hasHeader(label)).toBe(true);
  });

  it('ignores the old column menu choices left in the browser', () => {
    localStorage.setItem('players-table-hidden-columns', JSON.stringify(['acs', 'selections', 'bestMap']));
    renderAt(<PlayersPage />, '/players?roster=r1&player=p1');
    expect(hasHeader('ACS')).toBe(true);
    expect(hasHeader('GP')).toBe(true);
    expect(hasHeader('BestMap')).toBe(true);
  });

  it('drops stats hidden in Settings, keeping GP, Best Map and abilities', () => {
    hydrateSettings({ hiddenStats: ['acs', 'kdr'] }, false);
    renderAt(<PlayersPage />, '/players?roster=r1&player=p1');
    expect(hasHeader('ACS')).toBe(false);
    expect(hasHeader('KDR')).toBe(false);
    expect(hasHeader('GP')).toBe(true);
    expect(hasHeader('BestMap')).toBe(true);
    expect(hasHeader('Abil')).toBe(true);
  });

  it('a link sorted by a hidden stat still opens, sorted by GP', () => {
    hydrateSettings({ hiddenStats: ['acs'] }, false);
    renderAt(<PlayersPage />, '/players?roster=r1&player=p1&sort=acs&dir=desc');
    expect(hasHeader('ACS')).toBe(false);
    // The active sort column shows the arrow.
    expect(headers().find((h) => h.includes('GP'))).toContain('▼');
  });
});
