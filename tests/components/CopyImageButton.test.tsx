import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toBlob } from 'html-to-image';
import CopyImageButton, { PANEL_BG } from '../../src/components/CopyImageButton';
import PlayerStatsTable from '../../src/components/PlayerStatsTable';
import { fixtureState } from '../fixtures';
import { resetApp, withHosts } from '../helpers';
import { setClipboard } from './clipboard';

vi.mock('html-to-image', () => ({ toBlob: vi.fn() }));

const png = new Blob(['png'], { type: 'image/png' });

/** Minimal ClipboardItem, keeping what it was given. */
class FakeClipboardItem {
  constructor(public items: Record<string, Blob | Promise<Blob>>) {}
}

function Card() {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div ref={ref} data-testid="card">
      <p>Scoreboard</p>
      <CopyImageButton target={ref} filename="my board" />
    </div>
  );
}

beforeEach(() => {
  resetApp();
  vi.mocked(toBlob).mockReset();
  vi.mocked(toBlob).mockResolvedValue(png);
});

describe('CopyImageButton', () => {
  it('renders the node to a PNG on the panel background and copies it', async () => {
    vi.stubGlobal('ClipboardItem', FakeClipboardItem);
    const write = vi.fn(async (items: FakeClipboardItem[]) => {
      // A real browser waits for the pending blob.
      expect(await items[0].items['image/png']).toBe(png);
    });
    setClipboard({ write } as unknown as Clipboard);
    render(withHosts(<Card />));

    await userEvent.click(screen.getByRole('button', { name: 'Copy as image' }));

    expect(toBlob).toHaveBeenCalledWith(
      screen.getByTestId('card'),
      expect.objectContaining({ backgroundColor: PANEL_BG })
    );
    expect(await screen.findByText(/Image copied/)).toBeInTheDocument();
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('leaves itself out of the image', async () => {
    vi.stubGlobal('ClipboardItem', FakeClipboardItem);
    setClipboard({ write: vi.fn(async () => {}) } as unknown as Clipboard);
    render(withHosts(<Card />));
    const button = screen.getByRole('button', { name: 'Copy as image' });
    await userEvent.click(button);
    await screen.findByText(/Image copied/);
    const { filter } = vi.mocked(toBlob).mock.calls[0][1]!;
    expect(filter!(button)).toBe(false);
    expect(filter!(screen.getByText('Scoreboard'))).toBe(true);
  });

  it('downloads the PNG where images can’t be copied (no ClipboardItem)', async () => {
    setClipboard({ writeText: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    render(withHosts(<Card />));

    await userEvent.click(screen.getByRole('button', { name: 'Copy as image' }));

    expect(await screen.findByText(/Image downloaded/)).toBeInTheDocument();
    expect(click).toHaveBeenCalledTimes(1);
    const anchor = click.mock.instances[0] as unknown as HTMLAnchorElement;
    expect(anchor.download).toBe('my board.png');
    expect(anchor.href).toMatch(/^blob:/);
  });

  it('downloads instead when the clipboard refuses the image', async () => {
    vi.stubGlobal('ClipboardItem', FakeClipboardItem);
    setClipboard({ write: vi.fn(async () => Promise.reject(new Error('NotAllowed'))) } as unknown as Clipboard);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    render(withHosts(<Card />));
    await userEvent.click(screen.getByRole('button', { name: 'Copy as image' }));
    expect(await screen.findByText(/Image downloaded/)).toBeInTheDocument();
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('reports a failed render', async () => {
    vi.mocked(toBlob).mockResolvedValue(null);
    setClipboard(undefined);
    render(withHosts(<Card />));
    await userEvent.click(screen.getByRole('button', { name: 'Copy as image' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't create the image");
  });
});

describe('PlayerStatsTable copy as image', () => {
  it('captures the table, without changing the header labels', async () => {
    vi.stubGlobal('ClipboardItem', FakeClipboardItem);
    setClipboard({ write: vi.fn(async () => {}) } as unknown as Clipboard);
    const f = fixtureState();
    render(
      withHosts(
        <PlayerStatsTable games={f.games.filter((g) => g.seriesId === 's1')} players={f.players} filters={{}} includeSubs />
      )
    );
    const headers = screen.getAllByRole('columnheader');
    const button = within(headers[headers.length - 1]).getByRole('button', { name: 'Copy as image' });
    expect(headers[headers.length - 1].textContent).not.toBe('');
    await userEvent.click(button);
    await waitFor(() => expect(toBlob).toHaveBeenCalledWith(screen.getByRole('table'), expect.anything()));
    expect(await screen.findByText(/Image copied/)).toBeInTheDocument();
  });
});
