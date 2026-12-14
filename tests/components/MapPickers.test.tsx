import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import MapPicker from '../../src/components/MapPicker';
import MultiMapPicker from '../../src/components/MultiMapPicker';
import { MAPS } from '../../src/constants';
import type { ValorantMap } from '../../src/types';

/** Map options currently listed in the open dropdown. */
const options = () =>
  MAPS.filter((m) => screen.queryByRole('button', { name: new RegExp(`^${m}`) }));

function Single(props: Partial<Parameters<typeof MapPicker>[0]> & { onPick?: (m: string) => void }) {
  const [value, setValue] = useState<ValorantMap | ''>('');
  return (
    <div>
      <MapPicker
        value={value}
        onChange={(m) => {
          setValue(m);
          props.onPick?.(m);
        }}
        includeEmpty
        emptyLabel="All maps"
        {...props}
      />
      <p>outside</p>
    </div>
  );
}

describe('MapPicker', () => {
  const open = () => userEvent.click(screen.getByRole('button', { name: /All maps|— Map —/ }));

  it('lists every map by default', async () => {
    render(<Single />);
    await open();
    expect(options()).toEqual(MAPS);
  });

  it('lists only the given maps (e.g. the pool)', async () => {
    render(<Single maps={['Bind', 'Haven']} />);
    await open();
    expect(options()).toEqual(['Bind', 'Haven']);
  });

  it('selecting a map shows it and closes the list', async () => {
    const onPick = vi.fn();
    render(<Single onPick={onPick} />);
    await open();
    await userEvent.click(screen.getByRole('button', { name: /^Lotus/ }));
    expect(onPick).toHaveBeenCalledWith('Lotus');
    expect(screen.queryByRole('button', { name: /^Bind/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Lotus/ })).toBeInTheDocument();
  });

  it('the empty option clears the selection', async () => {
    const onPick = vi.fn();
    render(<Single onPick={onPick} />);
    await open();
    await userEvent.click(screen.getByRole('button', { name: /^Split/ }));
    await userEvent.click(screen.getByRole('button', { name: /Split/ }));
    await userEvent.click(screen.getByRole('button', { name: 'All maps' }));
    expect(onPick).toHaveBeenLastCalledWith('');
  });

  it('disabled maps cannot be picked and say why', async () => {
    const onPick = vi.fn();
    render(<Single onPick={onPick} disabledMaps={new Set<ValorantMap>(['Pearl'])} />);
    await open();
    const pearl = screen.getByRole('button', { name: /^Pearl/ });
    expect(pearl).toBeDisabled();
    expect(pearl).toHaveTextContent('No data');
    await userEvent.click(pearl);
    expect(onPick).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /^Ascent/ })).toBeEnabled();
  });

  it('closes on a click outside', async () => {
    render(<Single />);
    await open();
    expect(screen.getByRole('button', { name: /^Bind/ })).toBeInTheDocument();
    await userEvent.click(screen.getByText('outside'));
    expect(screen.queryByRole('button', { name: /^Bind/ })).not.toBeInTheDocument();
  });

  it('closes on Escape', async () => {
    render(<Single />);
    await open();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: /^Bind/ })).not.toBeInTheDocument();
  });

  it('shows the placeholder without an empty option', () => {
    render(<MapPicker value="" onChange={() => {}} />);
    expect(screen.getByRole('button', { name: /— Map —/ })).toBeInTheDocument();
  });
});

function Multi({ maps }: { maps?: ValorantMap[] }) {
  const [values, setValues] = useState<ValorantMap[]>([]);
  return (
    <div>
      <MultiMapPicker values={values} onChange={setValues} maps={maps} />
      <p>outside</p>
    </div>
  );
}

describe('MultiMapPicker', () => {
  const trigger = () => screen.getAllByRole('button')[0];

  it('toggles maps on and off and summarizes the choice', async () => {
    render(<Multi />);
    expect(trigger()).toHaveTextContent('All maps');
    await userEvent.click(trigger());
    await userEvent.click(screen.getByRole('button', { name: /^Ascent/ }));
    expect(trigger()).toHaveTextContent('Ascent');
    // Stays open for more picks.
    await userEvent.click(screen.getByRole('button', { name: /^Bind/ }));
    expect(trigger()).toHaveTextContent('2 maps');
    await userEvent.click(screen.getByRole('button', { name: /^Ascent/ }));
    expect(trigger()).toHaveTextContent('Bind');
  });

  it('Clear empties the selection', async () => {
    render(<Multi />);
    await userEvent.click(trigger());
    await userEvent.click(screen.getByRole('button', { name: /^Ascent/ }));
    await userEvent.click(screen.getByRole('button', { name: /^Bind/ }));
    await userEvent.click(screen.getByRole('button', { name: /Clear/ }));
    expect(trigger()).toHaveTextContent('All maps');
  });

  it('lists only the given maps', async () => {
    render(<Multi maps={['Abyss', 'Sunset', 'Corrode']} />);
    await userEvent.click(trigger());
    expect(options()).toEqual(['Abyss', 'Corrode', 'Sunset']);
  });

  it('closes on outside click and on Escape', async () => {
    render(<Multi />);
    await userEvent.click(trigger());
    await userEvent.click(screen.getByText('outside'));
    expect(screen.queryByRole('button', { name: /Clear/ })).not.toBeInTheDocument();
    await userEvent.click(trigger());
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: /Clear/ })).not.toBeInTheDocument();
  });
});
