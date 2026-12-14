import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import HelpTip from '../../src/components/HelpTip';
import { renderAt, resetApp, signIn } from '../helpers';

beforeEach(() => {
  resetApp();
  signIn();
});

const tip = () => screen.getByRole('tooltip', { hidden: true });

describe('HelpTip on touch screens', () => {
  it('opens on tap and closes on a second tap', async () => {
    renderAt(<HelpTip>Explains the stat</HelpTip>);
    const button = screen.getByRole('button', { name: 'Help' });
    expect(tip()).toHaveClass('opacity-0');
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(tip()).toHaveClass('opacity-100');
    expect(button).toHaveAttribute('aria-describedby', tip().id);
    await userEvent.click(button);
    expect(tip()).toHaveClass('opacity-0');
  });

  it('closes on a tap elsewhere or Escape', async () => {
    renderAt(
      <div>
        <HelpTip>Explains the stat</HelpTip>
        <p>elsewhere</p>
      </div>
    );
    await userEvent.click(screen.getByRole('button', { name: 'Help' }));
    await userEvent.click(screen.getByText('elsewhere'));
    expect(tip()).toHaveClass('opacity-0');
    await userEvent.click(screen.getByRole('button', { name: 'Help' }));
    await userEvent.keyboard('{Escape}');
    expect(tip()).toHaveClass('opacity-0');
  });

  it("doesn't also trigger the label or row it sits in", async () => {
    const onRow = vi.fn();
    renderAt(
      <label onClick={onRow}>
        <input type="checkbox" aria-label="Pool only" />
        <HelpTip>Why</HelpTip>
      </label>
    );
    await userEvent.click(screen.getByRole('button', { name: 'Help' }));
    expect(screen.getByRole('checkbox', { name: 'Pool only' })).not.toBeChecked();
    expect(onRow).not.toHaveBeenCalled();
  });
});
