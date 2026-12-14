import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { MAPS } from '../../src/constants';
import MapsPage from '../../src/pages/MapsPage';
import { hydrateSettings } from '../../src/settingsStore';
import { useStore } from '../../src/store';
import { latestMapPool } from '../../src/utils/pickBan';
import { loadGuestSample, renderAt, resetApp, seedRandom } from '../helpers';

/** Map names in table order (first cell of each body row). */
function mapRows() {
  const [, ...rows] = screen.getAllByRole('row');
  return rows.map((r) => within(r).getAllByRole('cell')[0].textContent?.trim());
}

function Where() {
  const loc = useLocation();
  return <output aria-label="location">{loc.pathname + loc.search}</output>;
}

beforeEach(() => {
  resetApp();
  seedRandom();
  loadGuestSample();
});

describe('Maps page', () => {
  it('lists every map by default', () => {
    renderAt(<MapsPage />, '/maps');
    expect([...mapRows()].sort()).toEqual([...MAPS].sort());
  });

  it('with "only maps in the pool" on, drops maps outside the latest pool', () => {
    hydrateSettings({ currentPoolOnly: true, poolSource: 'latest' }, false);
    renderAt(<MapsPage />, '/maps');
    const pool = latestMapPool(useStore.getState().series);
    expect(pool).toHaveLength(7);
    expect([...mapRows()].sort()).toEqual([...pool].sort());
  });

  it('with a custom pool, shows exactly those maps', () => {
    hydrateSettings(
      { currentPoolOnly: true, poolSource: 'custom', customPool: ['Abyss', 'Bind', 'Haven'] },
      false
    );
    renderAt(<MapsPage />, '/maps');
    expect([...mapRows()].sort()).toEqual(['Abyss', 'Bind', 'Haven']);
  });

  it('sorts by map name when its header is clicked', async () => {
    renderAt(<MapsPage />, '/maps');
    await userEvent.click(screen.getByRole('button', { name: 'Map' }));
    expect(mapRows()).toEqual([...MAPS].sort((a, b) => a.localeCompare(b)));
  });

  it('clicking a map opens it on the Stats page', async () => {
    renderAt(
      <>
        <MapsPage />
        <Where />
      </>,
      '/maps'
    );
    await userEvent.click(screen.getByRole('row', { name: /Haven/ }));
    expect(screen.getByRole('status', { name: 'location' }).textContent).toMatch(/^\/\?map=Haven/);
  });
});
