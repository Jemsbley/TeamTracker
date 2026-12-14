import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DialogHost from '../../src/components/feedback/DialogHost';
import ToastHost from '../../src/components/feedback/ToastHost';
import { alertDialog, confirmDialog, promptDialog, useDialogStore } from '../../src/dialogStore';
import { dismissToast, toast, useToastStore } from '../../src/toastStore';

beforeEach(() => {
  useToastStore.setState({ toasts: [] });
  useDialogStore.setState({ queue: [] });
});

describe('toasts', () => {
  afterEach(() => vi.useRealTimers());

  it('shows a message and closes itself after a while', () => {
    vi.useFakeTimers();
    render(<ToastHost />);
    act(() => void toast({ message: 'Link copied' }));
    expect(screen.getByRole('status')).toHaveTextContent('Link copied');
    act(() => vi.advanceTimersByTime(3500));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('keeps errors up longer, as an alert', () => {
    vi.useFakeTimers();
    render(<ToastHost />);
    act(() => void toast({ kind: 'error', message: 'Nope' }));
    act(() => vi.advanceTimersByTime(5000));
    expect(screen.getByRole('alert')).toHaveTextContent('Nope');
    act(() => vi.advanceTimersByTime(3000));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('runs its action once and closes', async () => {
    const onClick = vi.fn();
    render(<ToastHost />);
    act(() => void toast({ message: 'Deleted', action: { label: 'Undo', onClick } }));
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Deleted')).not.toBeInTheDocument();
  });

  it('can be dismissed with ✕ or by id, and never stacks past three', async () => {
    render(<ToastHost />);
    let first = 0;
    act(() => {
      first = toast({ message: 'one', duration: null });
      toast({ message: 'two', duration: null });
      toast({ message: 'three', duration: null });
      toast({ message: 'four', duration: null });
    });
    expect(screen.getAllByRole('status').map((t) => t.textContent?.replace('✕', ''))).toEqual([
      'two',
      'three',
      'four',
    ]);
    act(() => dismissToast(first)); // already gone: harmless
    await userEvent.click(within(screen.getAllByRole('status')[0]).getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText('two')).not.toBeInTheDocument();
  });
});

describe('dialogs', () => {
  it('confirm resolves true for the main button and false for Cancel', async () => {
    render(<DialogHost />);
    let yes: Promise<boolean>;
    act(() => void (yes = confirmDialog({ title: 'Delete it?', confirmLabel: 'Delete', danger: true })));
    const dialog = screen.getByRole('dialog', { name: 'Delete it?' });
    expect(within(dialog).getByRole('button', { name: 'Delete' })).toHaveClass('btn-danger');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await expect(yes!).resolves.toBe(true);

    let no: Promise<boolean>;
    act(() => void (no = confirmDialog({ title: 'Again?' })));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await expect(no!).resolves.toBe(false);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('Escape and a click outside both cancel', async () => {
    render(<DialogHost />);
    let a: Promise<boolean>;
    act(() => void (a = confirmDialog({ title: 'Escape me' })));
    await userEvent.keyboard('{Escape}');
    await expect(a!).resolves.toBe(false);

    let b: Promise<string | null>;
    act(() => void (b = promptDialog({ title: 'Outside' })));
    await userEvent.click(screen.getByRole('dialog').parentElement!);
    await expect(b!).resolves.toBeNull();
  });

  it('prompt submits with Enter, starts from the default, and validates', async () => {
    render(<DialogHost />);
    let p: Promise<string | null>;
    act(
      () =>
        void (p = promptDialog({
          title: 'Name it',
          label: 'Name',
          defaultValue: 'Old',
          validate: (v) => (v.length < 3 ? 'Too short' : null),
        }))
    );
    const input = screen.getByRole('textbox', { name: 'Name' });
    expect(input).toHaveValue('Old');
    await userEvent.clear(input);
    await userEvent.type(input, 'ab{Enter}');
    expect(screen.getByText('Too short')).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    await userEvent.type(input, 'c{Enter}');
    await expect(p!).resolves.toBe('abc');
  });

  it('alert has a single button', async () => {
    render(<DialogHost />);
    let done: Promise<void>;
    act(() => void (done = alertDialog({ title: 'Heads up', message: 'Pick a map first' })));
    expect(screen.getAllByRole('button')).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'OK' }));
    await expect(done!).resolves.toBeUndefined();
  });

  it('queues dialogs and shows them one at a time', async () => {
    render(<DialogHost />);
    act(() => {
      void confirmDialog({ title: 'First' });
      void confirmDialog({ title: 'Second' });
    });
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.getByRole('dialog', { name: 'First' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(screen.getByRole('dialog', { name: 'Second' })).toBeInTheDocument();
  });
});
