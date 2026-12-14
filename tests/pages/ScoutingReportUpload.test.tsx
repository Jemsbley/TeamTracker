import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ScoutingReportPage from '../../src/pages/ScoutingReportPage';
import { useStore } from '../../src/store';
import type { ScoutMatch } from '../../src/types';
import { ingestScoutFiles } from '../../src/utils/scouting';
import { fixtureState } from '../fixtures';
import { flushPromises, loadState, mockApi, renderAt, resetApp } from '../helpers';

// The upload panel's message is what's under test; building tracker.gg
// responses malformed in just the right way is the scouting util tests' job.
// So the ingest result is stubbed per test (the real one otherwise).
vi.mock('../../src/utils/scouting', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/utils/scouting')>();
  return { ...actual, ingestScoutFiles: vi.fn(actual.ingestScoutFiles) };
});

const TAGS = ['Ace#NA1', 'Bolt#NA1', 'Cinder#NA1', 'Dusk#NA1', 'Echo#NA1'];

const match = (id: string): ScoutMatch => ({
  id,
  map: 'Bind',
  date: '2026-11-01',
  rounds: [{ result: 'W' }],
  stats: [],
  names: {},
});

function renderReport(matches: ScoutMatch[] = [], url = '/scouting/rep') {
  const f = fixtureState();
  loadState({
    ...f,
    scoutingReports: [
      { id: 'rep', teamName: 'Rivals', rosterId: 'r1', tags: TAGS, matches, since: '2026-01-01' },
    ],
  });
  return renderAt(<ScoutingReportPage />, url, '/scouting/:reportId');
}

async function upload(...names: string[]) {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  const files = names.map((n) => new File(['{}'], n, { type: 'application/json' }));
  await userEvent.upload(input, files);
}

beforeEach(() => {
  resetApp();
  vi.mocked(ingestScoutFiles).mockClear();
});

describe('Scouting report upload', () => {
  const someUnreadable = {
    matches: [match('m0'), match('m1'), match('m2')],
    added: 2,
    updated: 0,
    duplicates: 1,
    skipped: 0,
    unreadable: 1,
    errors: [],
  };
  const SOME_UNREADABLE_MSG =
    'Added 2 new matches · 1 already uploaded · 1 couldn’t be read and was skipped';

  it('saves the readable matches and notes the unreadable one', async () => {
    const api = mockApi({ 'PATCH /scouting-reports/rep': (b) => b });
    vi.mocked(ingestScoutFiles).mockReturnValueOnce(someUnreadable);
    // Uploading more into a report that has matches, with setup open.
    renderReport([match('m0')], '/scouting/rep?setup=true');
    await upload('ace.json', 'bolt.json');

    expect(await screen.findByText(SOME_UNREADABLE_MSG)).toBeInTheDocument();
    expect(vi.mocked(ingestScoutFiles).mock.calls[0][0].map((f) => f.name)).toEqual([
      'ace.json',
      'bolt.json',
    ]);
    expect(useStore.getState().scoutingReports[0].matches).toHaveLength(3);
    await flushPromises();
    expect(api).toHaveBeenCalled();
  });

  // Regression: the first upload swaps the setup view for the results, which
  // used to unmount the panel and lose its summary (and the skipped note).
  it('shows the summary after the first upload into an empty report', async () => {
    mockApi({ 'PATCH /scouting-reports/rep': (b) => b });
    vi.mocked(ingestScoutFiles).mockReturnValueOnce(someUnreadable);
    renderReport();
    await upload('ace.json', 'bolt.json');
    // The upload went through: the report now has its matches.
    await vi.waitFor(() =>
      expect(useStore.getState().scoutingReports[0].matches).toHaveLength(3)
    );
    expect(screen.getByText(SOME_UNREADABLE_MSG)).toBeInTheDocument();
    // It sits above the results until dismissed.
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText(SOME_UNREADABLE_MSG)).not.toBeInTheDocument();
  });

  it('pluralizes several unreadable matches', async () => {
    vi.mocked(ingestScoutFiles).mockReturnValueOnce({
      matches: [],
      added: 0,
      updated: 0,
      duplicates: 0,
      skipped: 2,
      unreadable: 3,
      errors: ["notes.txt isn't valid JSON."],
    });
    renderReport();
    await upload('a.json');
    expect(
      await screen.findByText(
        'Added 0 new matches · 2 didn’t qualify · 3 couldn’t be read and were skipped'
      )
    ).toBeInTheDocument();
    expect(screen.getByText("notes.txt isn't valid JSON.")).toBeInTheDocument();
    // Nothing new: nothing saved.
    expect(fetch).not.toHaveBeenCalled();
  });

  it('a real file that isn’t a tracker download is reported, not thrown', async () => {
    renderReport();
    await upload('random.json');
    expect(
      await screen.findByText("random.json isn't a scouting script download or a tracker.gg match.")
    ).toBeInTheDocument();
    expect(screen.getByText('Added 0 new matches')).toBeInTheDocument();
  });
});
