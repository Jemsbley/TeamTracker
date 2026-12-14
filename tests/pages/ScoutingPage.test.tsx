import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ScoutingPage from '../../src/pages/ScoutingPage';
import { flushPendingDeletes, useStore } from '../../src/store';
import type { ScoutingReport } from '../../src/types';
import { fixtureState, requestBody } from '../fixtures';
import { flushPromises, loadState, mockApi, renderAt, resetApp, withHosts } from '../helpers';

function Where() {
  const loc = useLocation();
  return <output aria-label="location">{loc.pathname}</output>;
}

const reportNames = () =>
  screen
    .getAllByRole('link')
    .map((a) => within(a).getByText(/^Opp |^Same day/).textContent);

beforeEach(() => {
  resetApp();
  loadState(fixtureState());
});

describe('Scouting list', () => {
  it('lists reports newest first, undated ones last', () => {
    renderAt(<ScoutingPage />, '/scouting');
    // sr2 Nov 25, sr3 Nov 1, sr1 Oct 5, sr4 no date.
    expect(reportNames()).toEqual(['Opp Two', 'Opp Three', 'Opp One', 'Opp Four']);
  });

  it('breaks same-day ties by the most recently added', () => {
    const f = fixtureState();
    const sameDay = (id: string, teamName: string): ScoutingReport => ({
      id,
      teamName,
      createdAt: '2026-12-01',
      tags: [],
    });
    loadState({
      ...f,
      scoutingReports: [
        sameDay('a', 'Same day first'),
        ...f.scoutingReports,
        sameDay('b', 'Same day second'),
      ],
    });
    renderAt(<ScoutingPage />, '/scouting');
    expect(reportNames().slice(0, 3)).toEqual(['Same day second', 'Same day first', 'Opp Two']);
  });

  it('creating a report opens it', async () => {
    const api = mockApi({ 'POST /scouting-reports': (b) => b });
    renderAt(
      <>
        <ScoutingPage />
        <Where />
      </>,
      '/scouting'
    );
    const create = screen.getByRole('button', { name: 'New report' });
    expect(create).toBeDisabled();
    await userEvent.type(screen.getByPlaceholderText('Opponent team'), ' Harvard ');
    await userEvent.type(screen.getByPlaceholderText('Note'), 'Week 4');
    await userEvent.click(create);
    const added = useStore.getState().scoutingReports.slice(-1)[0];
    expect(added).toMatchObject({ teamName: 'Harvard', note: 'Week 4', rosterId: 'r1', tags: [] });
    expect(screen.getByRole('status', { name: 'location' })).toHaveTextContent(`/scouting/${added.id}`);
    await flushPromises();
    expect(requestBody(api)).toMatchObject({ id: added.id, teamName: 'Harvard' });
  });

  it('deleting is immediate with an Undo toast, and Undo brings it back', async () => {
    const api = mockApi({ 'DELETE /scouting-reports/sr2': () => undefined });
    const confirm = vi.spyOn(window, 'confirm');
    renderAt(withHosts(<ScoutingPage />), '/scouting');
    await userEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]);
    expect(confirm).not.toHaveBeenCalled();
    expect(useStore.getState().scoutingReports.map((r) => r.id)).not.toContain('sr2');
    expect(screen.queryByText('Opp Two')).not.toBeInTheDocument();
    const toast = screen.getByRole('status');
    expect(toast).toHaveTextContent('Scouting report for Opp Two deleted');
    await userEvent.click(within(toast).getByRole('button', { name: 'Undo' }));
    expect(reportNames()).toEqual(['Opp Two', 'Opp Three', 'Opp One', 'Opp Four']);
    flushPendingDeletes();
    await flushPromises();
    expect(api).not.toHaveBeenCalled();
  });

  it('a delete that is not undone reaches the server', async () => {
    const api = mockApi({ 'DELETE /scouting-reports/sr2': () => undefined });
    renderAt(withHosts(<ScoutingPage />), '/scouting');
    await userEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]);
    flushPendingDeletes();
    await flushPromises();
    expect(api).toHaveBeenCalledTimes(1);
    expect(useStore.getState().scoutingReports.map((r) => r.id)).not.toContain('sr2');
  });
});
