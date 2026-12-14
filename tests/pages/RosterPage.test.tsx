import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RosterPage from '../../src/pages/RosterPage';
import { useStore } from '../../src/store';
import { fixtureState, requestBody, requests } from '../fixtures';
import { flushPromises, loadState, mockApi, renderAt, resetApp, withHosts } from '../helpers';

const BLANK_NAME_ERROR = 'Roster names must include at least one non-space character.';
const rosterNames = () => useStore.getState().rosters.map((r) => r.name);

let api: ReturnType<typeof mockApi>;

beforeEach(() => {
  resetApp();
  loadState(fixtureState());
  // The owner sees the sharing panel, which loads the member list.
  api = mockApi({
    'GET /rosters/r1/members': () => [],
    'GET /rosters/r2/members': () => [],
    'POST /rosters': (b) => b,
    'PATCH /rosters/r1': (b) => b,
    'POST /players': (b) => b,
  });
});

const renderPage = (url = '/roster') => renderAt(withHosts(<RosterPage />), url);

/** Open the roster-name dialog via `button` and submit `name` in it. */
async function submitName(button: string, name: string) {
  await userEvent.click(screen.getByRole('button', { name: button }));
  const dialog = await screen.findByRole('dialog');
  const input = within(dialog).getByRole('textbox', { name: 'Roster name' });
  await userEvent.clear(input);
  if (name) await userEvent.type(input, name);
  await userEvent.click(within(dialog).getByRole('button', { name: /Create|Rename/ }));
  return dialog;
}

describe('Roster page', () => {
  it('opens on the primary roster', async () => {
    renderPage();
    expect(screen.getByText('2 main · 1 sub · 2 series')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Alpha')).toBeInTheDocument();
    await flushPromises();
  });

  it('asks for a new roster name in an in-app dialog, not a browser prompt', async () => {
    const prompt = vi.spyOn(window, 'prompt');
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: '+ New roster' }));
    const dialog = await screen.findByRole('dialog', { name: 'New roster' });
    expect(within(dialog).getByRole('textbox', { name: 'Roster name' })).toHaveValue('Roster 4');
    expect(prompt).not.toHaveBeenCalled();
  });

  it.each(['   ', '\t', ''])('refuses a blank new roster name (%j) inside the dialog', async (input) => {
    renderPage();
    const dialog = await submitName('+ New roster', input);
    expect(within(dialog).getByText(BLANK_NAME_ERROR)).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument(); // still open
    expect(rosterNames()).toEqual(['Varsity', 'Academy', 'Friends']);
    await flushPromises();
    expect(requests(api)).not.toContain('POST /rosters');
  });

  it('cancelling the dialog does nothing', async () => {
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: '+ New roster' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(rosterNames()).toHaveLength(3);
  });

  it('Escape closes the dialog without creating anything', async () => {
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: '+ New roster' }));
    await screen.findByRole('dialog');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(rosterNames()).toHaveLength(3);
  });

  it('trims a new roster name and switches to it', async () => {
    renderPage();
    await submitName('+ New roster', '  JV  ');
    expect(rosterNames()).toContain('JV');
    expect(screen.getByText('0 main · 0 sub · 0 series')).toBeInTheDocument();
    await flushPromises();
    expect(requests(api)).toContain('POST /rosters');
  });

  it('refuses a blank rename and keeps the old name', async () => {
    renderPage();
    const dialog = await submitName('Rename', '    ');
    expect(within(dialog).getByText(BLANK_NAME_ERROR)).toBeInTheDocument();
    expect(rosterNames()[0]).toBe('Varsity');
    await flushPromises();
    expect(requests(api)).not.toContain('PATCH /rosters/r1');
  });

  it('renames with a trimmed name', async () => {
    renderPage();
    await submitName('Rename', ' Varsity A ');
    expect(rosterNames()[0]).toBe('Varsity A');
    await flushPromises();
    expect(requestBody(api, requests(api).indexOf('PATCH /rosters/r1'))).toEqual({
      name: 'Varsity A',
    });
  });

  it('adds a substitute', async () => {
    renderPage('/roster');
    await userEvent.type(screen.getByPlaceholderText('Name'), 'Echo');
    await userEvent.selectOptions(screen.getByDisplayValue('Main (starting 5)'), 'Substitute');
    await userEvent.click(screen.getByRole('button', { name: 'Add player' }));
    expect(useStore.getState().players.slice(-1)[0]).toMatchObject({
      name: 'Echo',
      rosterId: 'r1',
      isMainRoster: false,
    });
    await flushPromises();
  });

  it('is view-only on a roster you only view', async () => {
    renderPage('/roster?roster=r3');
    expect(screen.getByText(/You have view-only access to this roster/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add player' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Rename' })).toBeDisabled();
  });
});
