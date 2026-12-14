import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAPS } from '../../src/constants';
import SettingsPage from '../../src/pages/SettingsPage';
import StatsPage from '../../src/pages/StatsPage';
import { useSettingsStore } from '../../src/settingsStore';
import { useStore } from '../../src/store';
import { DEFAULT_SETTINGS } from '../../src/utils/settings';
import { fixtureState, requestBody, requests } from '../fixtures';
import { flushPromises, loadState, mockApi, renderAt, resetApp, signIn, withHosts } from '../helpers';

const settings = () => useSettingsStore.getState().settings;
const cssVar = (name: string) => document.documentElement.style.getPropertyValue(name);

let api: ReturnType<typeof mockApi>;

beforeEach(() => {
  resetApp();
  loadState(fixtureState());
  signIn();
  api = mockApi({ 'PATCH /me': (body) => body });
});

const openAppearance = () => renderAt(<SettingsPage />, '/settings?tab=appearance');

/** Get through the two-step wipe confirmation, typing `typed` in step two.
 * Returns the second dialog (still open if `typed` was wrong). */
async function confirmWipe(typed: string) {
  const warning = await screen.findByRole('dialog', { name: 'Permanently delete data?' });
  await userEvent.click(within(warning).getByRole('button', { name: 'Continue' }));
  const typeIt = await screen.findByRole('dialog', { name: 'Type DELETE to confirm' });
  await userEvent.type(within(typeIt).getByRole('textbox'), typed);
  await userEvent.click(within(typeIt).getByRole('button', { name: 'Delete' }));
  return typeIt;
}

describe('Settings tabs', () => {
  it('starts on Account and switches to Appearance and Layout', async () => {
    renderAt(<SettingsPage />, '/settings');
    expect(screen.getByRole('tab', { name: 'Account' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: 'Save username' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Appearance and Layout' }));
    expect(screen.getByText('Flair color')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save username' })).not.toBeInTheDocument();
  });

  it('shows the signed-in email', () => {
    renderAt(<SettingsPage />, '/settings');
    expect(screen.getByText(/Signed in with Google as player@example.com/)).toBeInTheDocument();
  });
});

describe('Settings → Appearance and Layout', () => {
  it('a flair swatch recolors the site and saves to the account', async () => {
    openAppearance();
    const mint = screen.getByRole('button', { name: 'Mint' });
    expect(mint).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(mint);
    expect(mint).toHaveAttribute('aria-pressed', 'true');
    expect(cssVar('--flair')).toBe('142 227 192');
    await flushPromises();
    expect(requests(api)).toEqual(['PATCH /me']);
    expect(requestBody(api)).toMatchObject({ settings: { flair: 'mint' } });
  });

  it('a best-stat swatch sets the highlight color', async () => {
    openAppearance();
    await userEvent.click(screen.getByRole('button', { name: 'Sapphire' }));
    expect(cssVar('--best')).toBe('77 168 255');
  });

  it('layout toggles apply at once', async () => {
    openAppearance();
    await userEvent.click(screen.getByRole('checkbox', { name: /Compact tables/ }));
    expect(document.documentElement).toHaveClass('compact-tables');
    await userEvent.click(screen.getByRole('checkbox', { name: /Hide help tips/ }));
    expect(settings().hideHelpTips).toBe(true);
    await userEvent.click(screen.getByRole('checkbox', { name: /Table hover crosshair/ }));
    expect(settings().tableCrosshair).toBe(false);
  });

  it('unchecking a stat hides that column on the Stats page', async () => {
    const { unmount } = openAppearance();
    const acs = screen.getByRole('checkbox', { name: /^ACS/ });
    expect(acs).toBeChecked();
    await userEvent.click(acs);
    expect(acs).not.toBeChecked();
    expect(settings().hiddenStats).toEqual(['acs']);
    unmount();

    renderAt(<StatsPage />, '/');
    const headers = (await screen.findAllByRole('columnheader')).map((h) => h.textContent);
    expect(headers).not.toContain('ACS');
    expect(headers).toContain('KDR');
  });

  it('"Show all" brings hidden stats back', async () => {
    signIn(undefined, { hiddenStats: ['acs', 'adr'] });
    openAppearance();
    await userEvent.click(screen.getByRole('button', { name: 'Show all' }));
    expect(settings().hiddenStats).toEqual([]);
    expect(screen.getByRole('checkbox', { name: /^ADR/ })).toBeChecked();
  });

  it('"Select map pool" allows at most 7 maps', async () => {
    openAppearance();
    await userEvent.click(screen.getByRole('checkbox', { name: /Only show maps in the most recent pool/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Select map pool' }));
    expect(screen.getByText(/0\/7 selected/)).toBeInTheDocument();

    const mapButton = (m: string) => screen.getByRole('button', { name: new RegExp(`^${m}\\b`) });
    const picked = MAPS.slice(0, 7);
    for (const m of picked) await userEvent.click(mapButton(m));
    expect(screen.getByText('7/7 selected')).toBeInTheDocument();
    for (const m of picked) expect(mapButton(m)).toHaveAttribute('aria-pressed', 'true');
    for (const m of MAPS.slice(7)) expect(mapButton(m)).toBeDisabled();

    await userEvent.click(mapButton(MAPS[8]));
    expect(settings().customPool).toEqual(picked);

    // Unpicking one frees a slot.
    await userEvent.click(mapButton(picked[0]));
    expect(screen.getByText('6/7 selected')).toBeInTheDocument();
    expect(mapButton(MAPS[8])).toBeEnabled();
  });

  it('shows the latest series pool when using "Most recent series"', () => {
    const f = fixtureState();
    loadState({
      ...f,
      series: f.series.map((s) =>
        s.id === 's2'
          ? {
              ...s,
              pickBan: {
                pool: ['Ascent', 'Bind', 'Haven', 'Lotus', 'Pearl', 'Split', 'Sunset'],
                team1: 'us',
                moves: [],
              },
            }
          : s
      ),
    });
    openAppearance();
    expect(screen.getByText('Current pool:')).toBeInTheDocument();
    expect(screen.getByText('Pearl')).toBeInTheDocument();
  });

  it('says every map is shown when no series has a full pool', () => {
    openAppearance();
    expect(screen.getByText(/No series has a full 7-map pool yet/)).toBeInTheDocument();
  });

  it('default series format and date range save', async () => {
    openAppearance();
    await userEvent.click(screen.getByRole('button', { name: 'BO5' }));
    expect(settings().defaultSeriesFormat).toBe('BO5');
    await userEvent.selectOptions(screen.getByRole('combobox'), 'Since a date');
    expect(settings().defaultDateRange).toBe('since');
    // A date field appears for "since".
    expect(document.querySelector('input[type="date"]')).not.toBeNull();
  });

  it('Reset to defaults restores everything at once, with Undo', async () => {
    signIn(undefined, { flair: 'mint', hiddenStats: ['acs'], compactTables: true });
    const before = settings();
    renderAt(withHosts(<SettingsPage />), '/settings?tab=appearance');

    await userEvent.click(screen.getByRole('button', { name: 'Reset to defaults' }));
    expect(settings()).toEqual(DEFAULT_SETTINGS);
    const toast = screen.getByRole('status');
    await userEvent.click(within(toast).getByRole('button', { name: 'Undo' }));
    expect(settings()).toEqual(before);
    expect(document.documentElement).toHaveClass('compact-tables');

    await userEvent.click(screen.getByRole('button', { name: 'Reset to defaults' }));
    expect(settings()).toEqual(DEFAULT_SETTINGS);
    expect(document.documentElement).not.toHaveClass('compact-tables');
    expect(screen.getByRole('button', { name: 'Default Red' })).toHaveAttribute('aria-pressed', 'true');
    await flushPromises();
    expect(requestBody(api, requests(api).length - 1)).toEqual({ settings: DEFAULT_SETTINGS });
  });
});

describe('Settings → Accessibility', () => {
  it('the colorblind checkbox swaps the page to orange/blue and saves it', async () => {
    openAppearance();
    const box = screen.getByRole('checkbox', { name: /Colorblind-friendly colors/ });
    expect(box).not.toBeChecked();
    await userEvent.click(box);
    expect(settings().colorblind).toBe(true);
    expect(document.documentElement).toHaveClass('colorblind');
    await flushPromises();
    expect(requestBody(api, requests(api).length - 1)).toMatchObject({ settings: { colorblind: true } });
  });
});

describe('Settings → Account', () => {
  it('filtered clear deletes the chosen roster’s series and reports', async () => {
    api = mockApi({
      'DELETE /series/s3': () => undefined,
      'DELETE /scouting-reports/sr2': () => undefined,
    });
    renderAt(withHosts(<SettingsPage />), '/settings');
    await userEvent.click(screen.getByRole('button', { name: 'Filtered' }));
    await userEvent.selectOptions(screen.getByRole('combobox'), 'Academy');
    await userEvent.click(screen.getByRole('button', { name: 'Clear data' }));
    await confirmWipe('DELETE');
    expect(await screen.findByText('Deleted 1 series and 1 scouting report(s).')).toBeInTheDocument();
    expect(useStore.getState().series.map((s) => s.id)).toEqual(['s1', 's2', 's4']);
    await flushPromises();
    expect(requests(api).sort()).toEqual(['DELETE /scouting-reports/sr2', 'DELETE /series/s3']);
  });

  it('clearing needs DELETE typed exactly', async () => {
    renderAt(withHosts(<SettingsPage />), '/settings');
    await userEvent.click(screen.getByRole('button', { name: 'Clear data' }));
    const dialog = await confirmWipe('delete');
    // Still open, explaining why; nothing deleted.
    expect(within(dialog).getByText('Type DELETE in all caps to confirm.')).toBeInTheDocument();
    expect(useStore.getState().rosters).toHaveLength(3);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(useStore.getState().rosters).toHaveLength(3);
  });

  it('cancelling the first warning deletes nothing', async () => {
    renderAt(withHosts(<SettingsPage />), '/settings');
    await userEvent.click(screen.getByRole('button', { name: 'Clear data' }));
    const warning = await screen.findByRole('dialog', { name: 'Permanently delete data?' });
    await userEvent.click(within(warning).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(useStore.getState().rosters).toHaveLength(3);
  });

  it('saves a new username', async () => {
    api = mockApi({ 'PATCH /me': (body) => ({ ...(body as object), id: 'user-1', email: 'player@example.com', accountType: 'user' }) });
    renderAt(<SettingsPage />, '/settings');
    const input = screen.getByDisplayValue('Player One');
    await userEvent.clear(input);
    await userEvent.type(input, '  Sova Main  ');
    await userEvent.click(screen.getByRole('button', { name: 'Save username' }));
    expect(await screen.findByText('Username updated.')).toBeInTheDocument();
    expect(requestBody(api)).toEqual({ username: 'Sova Main' });
  });

  it('cannot save a blank username', async () => {
    renderAt(<SettingsPage />, '/settings');
    await userEvent.clear(screen.getByDisplayValue('Player One'));
    expect(screen.getByRole('button', { name: 'Save username' })).toBeDisabled();
  });
});
