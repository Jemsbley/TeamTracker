import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import AppHeader from '../../src/components/AppHeader';
import { MAX_VIEW_NAME } from '../../src/components/SavedViewsMenu';
import { useSettingsStore } from '../../src/settingsStore';
import type { SavedView } from '../../src/types';
import { MAX_SAVED_VIEWS, MAX_VIEW_SEARCH_LENGTH } from '../../src/utils/settings';
import { fixtureState } from '../fixtures';
import { TEST_USER, flushPromises, loadState, mockApi, renderAt, resetApp, signIn, withHosts } from '../helpers';

/** Where the router is, path and query. */
function Where() {
  const loc = useLocation();
  return <output aria-label="location">{loc.pathname + loc.search}</output>;
}

const views = () => useSettingsStore.getState().settings.savedViews;
const where = () => screen.getByRole('status', { name: 'location' });
const menuButton = () => screen.getByRole('button', { name: 'Saved views' });

function renderHeader(url: string, saved: SavedView[] = []) {
  signIn(TEST_USER, { savedViews: saved });
  return renderAt(
    withHosts(
      <>
        <AppHeader />
        <Where />
      </>
    ),
    url
  );
}

const A: SavedView = { id: 'v1', name: 'Varsity on Ascent', path: '/maps', search: '?roster=r1&map=Ascent' };
const B: SavedView = { id: 'v2', name: 'Academy players', path: '/players', search: '?roster=r2' };

let api: ReturnType<typeof mockApi>;
beforeEach(() => {
  resetApp();
  loadState(fixtureState());
  api = mockApi({ 'PATCH /me': (body) => ({ ...TEST_USER, ...(body as object) }) });
});

describe('Saved views menu', () => {
  it('shows on analytics pages only', () => {
    const { unmount } = renderHeader('/maps');
    expect(menuButton()).toBeInTheDocument();
    unmount();
    renderHeader('/series');
    expect(screen.queryByRole('button', { name: 'Saved views' })).not.toBeInTheDocument();
  });

  it('saves the current page and filters under a name', async () => {
    renderHeader('/maps?roster=r1&map=Bind');
    await userEvent.click(menuButton());
    expect(menuButton()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/No saved views yet/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save current view…' }));

    const dialog = await screen.findByRole('dialog', { name: 'Save current view' });
    const input = within(dialog).getByRole('textbox', { name: 'Name' });
    // Blank and over-long names are refused in the dialog.
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(within(dialog).getByText('Give the view a name.')).toBeInTheDocument();
    await userEvent.type(input, 'x'.repeat(MAX_VIEW_NAME + 1));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(within(dialog).getByText(/characters or fewer/)).toBeInTheDocument();

    await userEvent.clear(input);
    await userEvent.type(input, '  Bind check  ');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(views()).toEqual([
      { id: expect.any(String), name: 'Bind check', path: '/maps', search: '?roster=r1&map=Bind' },
    ]);
    expect(await screen.findByText('Saved view “Bind check”')).toBeInTheDocument();
    await flushPromises();
    expect(api).toHaveBeenCalledTimes(1);
  });

  it('cancelling the name saves nothing', async () => {
    renderHeader('/');
    await userEvent.click(menuButton());
    await userEvent.click(screen.getByRole('button', { name: 'Save current view…' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(views()).toEqual([]);
  });

  it('lists saved views from every analytics page, and opens one', async () => {
    renderHeader('/agents', [A, B]);
    await userEvent.click(menuButton());
    const list = screen.getByRole('list', { name: 'Saved views' });
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Varsity on AscentMaps✕',
      'Academy playersPlayers✕',
    ]);
    await userEvent.click(within(list).getByRole('button', { name: /^Academy players/ }));
    expect(where()).toHaveTextContent('/players?roster=r2');
    expect(screen.queryByRole('list', { name: 'Saved views' })).not.toBeInTheDocument();
  });

  it('marks the view you are on', async () => {
    renderHeader('/maps?roster=r1&map=Ascent', [A, B]);
    await userEvent.click(menuButton());
    expect(screen.getByRole('button', { name: /^Varsity on Ascent/ })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('button', { name: /^Academy players/ })).not.toHaveAttribute('aria-current');
  });

  it('deletes a view, and Undo puts it back in place', async () => {
    renderHeader('/', [A, B]);
    await userEvent.click(menuButton());
    await userEvent.click(screen.getByRole('button', { name: 'Delete view Varsity on Ascent' }));
    expect(views().map((v) => v.id)).toEqual(['v2']);
    expect(screen.queryByRole('button', { name: /^Varsity on Ascent/ })).not.toBeInTheDocument();

    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(views().map((v) => v.id)).toEqual(['v1', 'v2']);
  });

  it(`refuses politely past ${MAX_SAVED_VIEWS} views`, async () => {
    const full = Array.from({ length: MAX_SAVED_VIEWS }, (_, i) => ({ ...A, id: `v${i}`, name: `View ${i}` }));
    renderHeader('/', full);
    await userEvent.click(menuButton());
    await userEvent.click(screen.getByRole('button', { name: 'Save current view…' }));
    expect(await screen.findByText(/You can keep up to 20 saved views/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(views()).toHaveLength(MAX_SAVED_VIEWS);
  });

  it('refuses a view whose filters are too long to keep', async () => {
    renderHeader(`/?series=${'s'.repeat(MAX_VIEW_SEARCH_LENGTH)}`);
    await userEvent.click(menuButton());
    await userEvent.click(screen.getByRole('button', { name: 'Save current view…' }));
    expect(await screen.findByText(/too many filters to save/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(views()).toEqual([]);
  });

  it('closes on Escape (focus back on the button) and on an outside click', async () => {
    renderHeader('/', [A]);
    await userEvent.click(menuButton());
    expect(screen.getByRole('button', { name: 'Save current view…' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: 'Save current view…' })).not.toBeInTheDocument();
    expect(menuButton()).toHaveFocus();

    await userEvent.click(menuButton());
    await userEvent.click(where());
    expect(screen.queryByRole('button', { name: 'Save current view…' })).not.toBeInTheDocument();
  });

  it('works from the keyboard', async () => {
    renderHeader('/', [A]);
    menuButton().focus();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Save current view…' })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole('button', { name: /^Varsity on Ascent/ })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(where()).toHaveTextContent('/maps?roster=r1&map=Ascent');
  });
});
