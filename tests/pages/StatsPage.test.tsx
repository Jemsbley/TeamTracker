import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import StatsPage from '../../src/pages/StatsPage';
import { hydrateSettings } from '../../src/settingsStore';
import { fixtureState } from '../fixtures';
import { loadGuestSample, loadState, renderAt, resetApp, seedRandom } from '../helpers';

describe('Stats page', () => {
  beforeEach(() => {
    resetApp();
    seedRandom();
    loadGuestSample();
  });

  it('renders the overall tab with the player table', async () => {
    renderAt(<StatsPage />, '/');
    expect(await screen.findByText('Team avg')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /include substitutes/i })).toBeChecked();
  });

  it('switches tabs', async () => {
    renderAt(<StatsPage />, '/');
    await userEvent.click(screen.getByRole('button', { name: 'Round%' }));
    expect(screen.getByRole('button', { name: 'Round%' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText('Team avg')).not.toBeInTheDocument();
  });

  it('shows the getting-started screen with no data', () => {
    resetApp();
    renderAt(<StatsPage />, '/');
    expect(screen.queryByText('Team avg')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2, name: 'Stats' })).not.toBeInTheDocument();
  });
});

describe('Stats page: substitutes', () => {
  beforeEach(() => {
    resetApp();
    loadState(fixtureState());
  });

  const includeSubs = () => screen.getByRole('checkbox', { name: /include substitutes/i });

  it('includes substitutes by default', () => {
    renderAt(<StatsPage />, '/');
    expect(includeSubs()).toBeChecked();
    expect(screen.getByRole('row', { name: /Charlie/ })).toBeInTheDocument();
  });

  it('starts with substitutes excluded when that setting is on', () => {
    hydrateSettings({ excludeSubsByDefault: true }, false);
    renderAt(<StatsPage />, '/');
    expect(includeSubs()).not.toBeChecked();
    expect(screen.queryByRole('row', { name: /Charlie/ })).not.toBeInTheDocument();
    expect(screen.getByRole('row', { name: /Alpha/ })).toBeInTheDocument();
  });

  it('the checkbox still overrides the default', async () => {
    hydrateSettings({ excludeSubsByDefault: true }, false);
    renderAt(<StatsPage />, '/');
    await userEvent.click(includeSubs());
    expect(includeSubs()).toBeChecked();
    expect(screen.getByRole('row', { name: /Charlie/ })).toBeInTheDocument();
  });

  it('a URL value wins over the setting', () => {
    hydrateSettings({ excludeSubsByDefault: true }, false);
    renderAt(<StatsPage />, '/?includeSubs=true');
    expect(includeSubs()).toBeChecked();
  });

  it('hidden stats are not shown as columns', () => {
    hydrateSettings({ hiddenStats: ['kdr'] }, false);
    renderAt(<StatsPage />, '/');
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).not.toContain('KDR');
    expect(headers).toContain('ACS');
  });

  it('pool-only setting limits the map filter to the pool', async () => {
    hydrateSettings(
      { currentPoolOnly: true, poolSource: 'custom', customPool: ['Ascent', 'Bind'] },
      false
    );
    renderAt(<StatsPage />, '/');
    // Only the Ascent and Bind games (g1, g2) are counted.
    expect(screen.getByText(/2 of 2 maps match filters/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /All maps/ }));
    expect(screen.getByRole('button', { name: /^Ascent/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Haven/ })).not.toBeInTheDocument();
  });
});
