import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import MatchVideosSection from '../../src/components/MatchVideosSection';
import VodReviewsSection from '../../src/components/VodReviewsSection';
import { useStore } from '../../src/store';
import type { Series } from '../../src/types';
import { fixtureState, requestBody, requests } from '../fixtures';
import { flushPromises, loadState, mockApi, renderAt, resetApp } from '../helpers';

const BAD = 'javascript:alert(document.cookie)';
const GOOD = 'https://www.twitch.tv/videos/123';

function seriesWith(id: 's1' | 's4', patch: Partial<Series>) {
  const f = fixtureState();
  loadState({ ...f, series: f.series.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  return useStore.getState().series.find((s) => s.id === id)!;
}

beforeEach(() => {
  resetApp();
});

describe('MatchVideosSection', () => {
  const videos = [
    { id: 'v1', name: 'Sneaky', url: BAD, gameIds: [] },
    { id: 'v2', name: 'Twitch', url: GOOD, gameIds: ['g1'] },
  ];

  it('never makes a javascript: URL clickable', () => {
    renderAt(<MatchVideosSection series={seriesWith('s1', { videos })} />);
    const sneaky = screen.getByText(new RegExp(`Sneaky — ${BAD.replace(/[().]/g, '\\$&')}`));
    expect(sneaky.closest('a')).not.toHaveAttribute('href');
  });

  it('links https URLs in a new tab', () => {
    renderAt(<MatchVideosSection series={seriesWith('s1', { videos })} />);
    const link = screen.getByRole('link', { name: /Twitch/ });
    expect(link).toHaveAttribute('href', GOOD);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
    // Only the safe one is a link at all.
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('tags maps covered from the series’ games', () => {
    renderAt(<MatchVideosSection series={seriesWith('s1', { videos })} />);
    const boxes = screen.getAllByRole('checkbox');
    // Two videos × two maps in s1; the Twitch video covers map 1.
    expect(boxes).toHaveLength(4);
    expect(boxes.map((b) => (b as HTMLInputElement).checked)).toEqual([false, false, true, false]);
  });

  it('adding a video saves it on the series', async () => {
    const api = mockApi({ 'PATCH /series/s1': () => ({}) });
    renderAt(<MatchVideosSection series={seriesWith('s1', {})} />);
    expect(screen.getByText(/No videos yet/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '+ Add video' }));
    await flushPromises();
    expect(requests(api)).toEqual(['PATCH /series/s1']);
    expect(requestBody(api)).toMatchObject({ videos: [{ name: '', url: '', gameIds: [] }] });
  });

  it('is read-only on a roster you only view', () => {
    renderAt(<MatchVideosSection series={seriesWith('s4', { videos })} />);
    expect(screen.getByRole('button', { name: '+ Add video' })).toBeDisabled();
    for (const box of screen.getAllByRole('textbox')) expect(box).toBeDisabled();
  });
});

describe('VodReviewsSection', () => {
  const vodReviews = [
    { id: 'r1', name: 'Coach notes', url: BAD, gameIds: ['g1'], takeaways: ['Trade faster'] },
    { id: 'r2', name: 'YouTube', url: GOOD, gameIds: ['g2'], takeaways: [] },
  ];

  it('never makes a javascript: URL clickable, but keeps https links', () => {
    renderAt(<VodReviewsSection series={seriesWith('s1', { vodReviews })} />);
    const bad = screen.getByText(/Coach notes — javascript:/);
    expect(bad.closest('a')).not.toHaveAttribute('href');
    expect(screen.getByRole('link', { name: /YouTube/ })).toHaveAttribute('href', GOOD);
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('adds a takeaway on Enter', async () => {
    const api = mockApi({ 'PATCH /series/s1': () => ({}) });
    renderAt(<VodReviewsSection series={seriesWith('s1', { vodReviews })} />);
    const [first] = screen.getAllByPlaceholderText('Add a takeaway and press Enter…');
    await userEvent.type(first, 'Use util first{Enter}');
    await flushPromises();
    const body = requestBody(api) as { vodReviews: { takeaways: string[] }[] };
    expect(body.vodReviews[0].takeaways).toEqual(['Trade faster', 'Use util first']);
  });

  it('keeps at least one map tagged', async () => {
    renderAt(<VodReviewsSection series={seriesWith('s1', { vodReviews })} />);
    const [onlyTagged] = screen.getAllByRole('checkbox', { checked: true });
    await userEvent.click(onlyTagged);
    // No request: unticking the last map is refused.
    expect(fetch).not.toHaveBeenCalled();
  });
});
