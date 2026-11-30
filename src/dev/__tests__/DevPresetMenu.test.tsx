import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DevPresetMenu } from '../DevPresetMenu';
import { DEV_PRESETS } from '../presets';
import { getDesignTreeSettings } from '../../components/model/designTreeSettings';

describe('DevPresetMenu', () => {
  it('lists every preset, passes the picked one on, and shows an error when given one', () => {
    const onPick = vi.fn();
    const { rerender } = render(<DevPresetMenu onPick={onPick} onClose={vi.fn()} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(DEV_PRESETS.length);
    fireEvent.click(screen.getByText(DEV_PRESETS[0].name));
    expect(onPick).toHaveBeenCalledWith(DEV_PRESETS[0]);
    expect(screen.queryByRole('alert')).toBeNull();
    rerender(<DevPresetMenu onPick={onPick} onClose={vi.fn()} error={'Couldn\'t load "X": Missing footprint.'} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Missing footprint.');
  });

  it('closes on a click outside it, but not on a click inside it or on its own toolbar button', () => {
    const onClose = vi.fn();
    render(<>
      <button type="button" aria-label="Draw building" />
      <button type="button" aria-label="Dev presets" />
      <DevPresetMenu onPick={vi.fn()} onClose={onClose} />
    </>);
    fireEvent.pointerDown(screen.getByText(DEV_PRESETS[0].name));
    fireEvent.pointerDown(screen.getAllByRole('button', { name: 'Dev presets' })[0]);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Draw building' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('switches how the design history draws its tree, showing the chosen option as pressed', () => {
    render(<DevPresetMenu onPick={vi.fn()} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Elbow' }));
    fireEvent.click(screen.getByRole('button', { name: 'Balanced' }));
    expect(getDesignTreeSettings()).toEqual({ connectors: 'elbow', branches: 'balanced' });
    expect(screen.getByRole('button', { name: 'Elbow' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Curve' })).toHaveAttribute('aria-pressed', 'false');
  });
});
