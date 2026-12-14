import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import HelpTip from '../../src/components/HelpTip';
import Segmented from '../../src/components/Segmented';
import { useTableCrosshair } from '../../src/components/useTableCrosshair';
import { hydrateSettings, updateSettings } from '../../src/settingsStore';
import { resetApp } from '../helpers';

beforeEach(() => {
  resetApp();
});

describe('HelpTip', () => {
  it('shows a ? with its explanation', () => {
    render(<HelpTip>Counts only ranked games</HelpTip>);
    expect(screen.getByText('?')).toBeInTheDocument();
    expect(screen.getByText('Counts only ranked games')).toBeInTheDocument();
  });

  it('is gone when help tips are hidden in settings', () => {
    hydrateSettings({ hideHelpTips: true }, false);
    render(<HelpTip>Counts only ranked games</HelpTip>);
    expect(screen.queryByText('?')).not.toBeInTheDocument();
    expect(screen.queryByText('Counts only ranked games')).not.toBeInTheDocument();
  });

  it('reacts to the setting changing while shown', () => {
    render(<HelpTip>tip</HelpTip>);
    expect(screen.getByText('tip')).toBeInTheDocument();
    act(() => updateSettings({ hideHelpTips: true }));
    expect(screen.queryByText('tip')).not.toBeInTheDocument();
  });
});

describe('Segmented', () => {
  const options = [
    { key: 'a', label: 'Attack' },
    { key: 'd', label: 'Defense' },
  ] as const;

  it('renders a button per option and reports the clicked key', async () => {
    const onChange = vi.fn();
    render(<Segmented value="a" options={[...options]} onChange={onChange} />);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Attack', 'Defense']);
    await userEvent.click(screen.getByRole('button', { name: 'Defense' }));
    expect(onChange).toHaveBeenCalledWith('d');
  });

  it('highlights the selected option in the flair color', () => {
    render(<Segmented value="d" options={[...options]} onChange={() => {}} />);
    expect(screen.getByRole('button', { name: 'Defense' })).toHaveClass('bg-valorant-red');
    expect(screen.getByRole('button', { name: 'Attack' })).not.toHaveClass('bg-valorant-red');
  });
});

function CrosshairTable() {
  const { tableProps, style } = useTableCrosshair();
  return (
    <div data-testid="wrap">
      {style}
      <table {...tableProps}>
        <thead>
          <tr>
            <th>Name</th>
            <th>ACS</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Alpha</td>
            <td>275</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

describe('useTableCrosshair', () => {
  // The highlight is a generated <style> rule: its presence is the behavior.
  const highlight = () => screen.getByTestId('wrap').querySelector('style');

  it('highlights the hovered cell’s row and column', () => {
    render(<CrosshairTable />);
    expect(highlight()).toBeNull();
    fireEvent.mouseOver(screen.getByText('275'));
    expect(highlight()?.textContent).toContain('tbody > tr:nth-child(1)');
    expect(highlight()?.textContent).toContain(':nth-child(2)');
    fireEvent.mouseLeave(screen.getByRole('table'));
    expect(highlight()).toBeNull();
  });

  it('does nothing when the crosshair is off in settings', () => {
    hydrateSettings({ tableCrosshair: false }, false);
    render(<CrosshairTable />);
    fireEvent.mouseOver(screen.getByText('275'));
    expect(highlight()).toBeNull();
  });
});
