import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DateRangePicker from '../../src/components/DateRangePicker';

function Controlled({
  initial = [null, null],
  onChange,
}: {
  initial?: [string | null, string | null];
  onChange?: (s: string | null, e: string | null) => void;
}) {
  const [[start, end], setRange] = useState(initial);
  return (
    <DateRangePicker
      start={start}
      end={end}
      onChange={(s, e) => {
        setRange([s, e]);
        onChange?.(s, e);
      }}
    />
  );
}

const trigger = () => screen.getAllByRole('button')[0];
const day = (n: number) => screen.getByRole('button', { name: String(n) });

afterEach(() => {
  vi.useRealTimers();
});

describe('DateRangePicker', () => {
  it('reads "All dates" with no range', () => {
    render(<Controlled />);
    expect(trigger()).toHaveTextContent('All dates');
  });

  it('labels open-ended and full ranges', () => {
    const { rerender } = render(<DateRangePicker start="2026-03-05" end={null} onChange={() => {}} />);
    expect(trigger()).toHaveTextContent('From Mar 5, 2026');
    rerender(<DateRangePicker start={null} end="2026-03-05" onChange={() => {}} />);
    expect(trigger()).toHaveTextContent('Until Mar 5, 2026');
    rerender(<DateRangePicker start="2026-03-05" end="2026-04-01" onChange={() => {}} />);
    expect(trigger()).toHaveTextContent('Mar 5, 2026 – Apr 1, 2026');
  });

  it('opens on the start date’s month', async () => {
    render(<Controlled initial={['2026-03-05', null]} />);
    await userEvent.click(trigger());
    expect(screen.getByText('March 2026')).toBeInTheDocument();
    expect(screen.getByText('Pick an end date')).toBeInTheDocument();
  });

  it('picks a start, then an end', async () => {
    const onChange = vi.fn();
    render(<Controlled initial={['2026-03-05', null]} onChange={onChange} />);
    await userEvent.click(trigger());
    await userEvent.click(day(20));
    expect(onChange).toHaveBeenLastCalledWith('2026-03-05', '2026-03-20');
    // A complete range: the next click starts over.
    await userEvent.click(day(10));
    expect(onChange).toHaveBeenLastCalledWith('2026-03-10', null);
  });

  it('orders the endpoints when the second is earlier', async () => {
    const onChange = vi.fn();
    render(<Controlled initial={['2026-03-20', null]} onChange={onChange} />);
    await userEvent.click(trigger());
    await userEvent.click(day(2));
    expect(onChange).toHaveBeenLastCalledWith('2026-03-02', '2026-03-20');
  });

  it('moves between months', async () => {
    render(<Controlled initial={['2026-01-15', null]} />);
    await userEvent.click(trigger());
    await userEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(screen.getByText('December 2025')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next month' }));
    await userEvent.click(screen.getByRole('button', { name: 'Next month' }));
    expect(screen.getByText('February 2026')).toBeInTheDocument();
  });

  it('Clear resets, Done and Escape close', async () => {
    const onChange = vi.fn();
    render(<Controlled initial={['2026-03-05', '2026-03-09']} onChange={onChange} />);
    await userEvent.click(trigger());
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(onChange).toHaveBeenLastCalledWith(null, null);
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('button', { name: 'Clear' })).not.toBeInTheDocument();
    await userEvent.click(trigger());
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: 'Clear' })).not.toBeInTheDocument();
  });

  it('"This month" uses the local month, even late in the evening', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // 9pm Eastern on Nov 30 is already December in UTC.
    vi.setSystemTime(new Date(2026, 10, 30, 21, 0));
    const onChange = vi.fn();
    render(<Controlled onChange={onChange} />);
    await userEvent.click(trigger());
    expect(screen.getByText('November 2026')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'This month' }));
    expect(onChange).toHaveBeenLastCalledWith('2026-11-01', '2026-11-30');
    await userEvent.click(screen.getByRole('button', { name: 'This year' }));
    expect(onChange).toHaveBeenLastCalledWith('2026-01-01', '2026-12-31');
  });

  it('shows the selection under the calendar', async () => {
    render(<Controlled initial={['2026-03-05', '2026-03-09']} />);
    await userEvent.click(trigger());
    // Once on the trigger, once in the calendar's footer.
    expect(screen.getAllByText('Mar 5, 2026 – Mar 9, 2026')).toHaveLength(2);
  });
});
