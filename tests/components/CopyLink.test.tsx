import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AppHeader from '../../src/components/AppHeader';
import { fixtureState } from '../fixtures';
import { loadState, renderAt, resetApp, signIn, withHosts } from '../helpers';
import { setClipboard } from './clipboard';

beforeEach(() => {
  resetApp();
  loadState(fixtureState());
  signIn();
});

describe('Copy link', () => {
  it('copies the full URL, filters included, and says so', async () => {
    const writeText = vi.fn(async () => {});
    setClipboard({ writeText });
    renderAt(withHosts(<AppHeader />), '/maps?roster=r1&map=Ascent');
    await userEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/maps?roster=r1&map=Ascent`);
    expect(await screen.findByText('Link copied')).toBeInTheDocument();
  });

  it('is on non-analytics pages too', () => {
    renderAt(withHosts(<AppHeader />), '/series/s1');
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument();
  });

  it('shows the link to copy by hand when the clipboard is unavailable', async () => {
    setClipboard(undefined);
    renderAt(withHosts(<AppHeader />), '/series?roster=r2');
    await userEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    const dialog = await screen.findByRole('dialog', { name: 'Copy link' });
    const input = screen.getByRole('textbox', { name: 'Link to this view' }) as HTMLInputElement;
    expect(dialog).toContainElement(input);
    expect(input.value).toBe(`${window.location.origin}/series?roster=r2`);
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe(input.value.length);
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('falls back the same way when copying is refused', async () => {
    setClipboard({ writeText: vi.fn(async () => Promise.reject(new Error('denied'))) });
    renderAt(withHosts(<AppHeader />), '/');
    await userEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(await screen.findByRole('dialog', { name: 'Copy link' })).toBeInTheDocument();
    expect(screen.queryByText('Link copied')).not.toBeInTheDocument();
  });
});
