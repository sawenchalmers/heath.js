import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MonthlyHeatBalanceChart } from '../MonthlyHeatBalanceChart';
import type { MonthlyHeatBalance } from '../../services/EnergyApiService';

const balance = (heating: number): MonthlyHeatBalance => ({
  months: ['Jan', 'Feb'],
  heating: [heating, heating / 2],
  cooling: [0, 1],
});

describe('MonthlyHeatBalanceChart', () => {
  it('draws one bar per month without a comparison', () => {
    const { container } = render(<MonthlyHeatBalanceChart data={balance(10)} />);
    expect(container.querySelectorAll('rect[opacity="0.4"]')).toHaveLength(0);
    expect(screen.queryByText('Option B')).toBeNull();
  });

  it('draws the compared option as paler bars beside each month, and its values on hover (#184)', () => {
    const { container } = render(
      <MonthlyHeatBalanceChart data={balance(10)} comparedData={balance(6)} comparedName="Option B" currentName="Option A" />,
    );
    // Jan: heating; Feb: heating and cooling.
    expect(container.querySelectorAll('rect[opacity="0.4"]')).toHaveLength(3);
    // Labels name the two bars on the first month that has both.
    expect(screen.getByText('Option A')).toBeTruthy();
    expect(screen.getAllByText('Option B')).toHaveLength(1);

    const hoverTargets = container.querySelectorAll('rect[fill="transparent"]');
    fireEvent.mouseEnter(hoverTargets[0]);
    // The hover card's column header, besides the bar label.
    expect(screen.getAllByText('Option B')).toHaveLength(2);
    expect(screen.getByText('10.0')).toBeTruthy();
    expect(screen.getByText('6.0')).toBeTruthy();
    expect(screen.getByText('−4.0')).toBeTruthy();
  });

  it('draws one Δ bar per month in Δ mode, the compared option minus the open one (#184)', () => {
    const { container } = render(
      <MonthlyHeatBalanceChart data={balance(10)} comparedData={balance(6)} comparedName="Option B" currentName="Option A" deltaMode />,
    );
    // No paired bars and no labels naming them.
    expect(container.querySelectorAll('rect[opacity="0.4"]')).toHaveLength(0);
    expect(screen.queryByText('Option A')).toBeNull();
    expect(screen.getAllByText('Δ kWh/m²').length).toBeGreaterThan(0);

    // January: heating 10 here, 6 there; cooling is the same in both, so it has no segment.
    fireEvent.mouseEnter(container.querySelectorAll('rect[fill="transparent"]')[0]);
    expect(screen.getByText('−4.0')).toBeTruthy();
    expect(screen.queryByText('10.0')).toBeNull();
  });

  it('stacks a loss that grew upwards in Δ mode, like a gain that grew', () => {
    const open = { months: ['Jan'], solar: [2], cooling: [1] };
    const more = { months: ['Jan'], solar: [3], cooling: [4] };
    const { container } = render(<MonthlyHeatBalanceChart data={open} comparedData={more} deltaMode />);
    // Both segments sit above the zero line (the 0 tick's y).
    const zeroLine = Number(container.querySelector('line[stroke="#4b5563"]')?.getAttribute('y1'));
    const bottoms = Array.from(container.querySelectorAll('rect'))
      .filter(rect => rect.getAttribute('fill') === '#fde047' || rect.getAttribute('fill') === '#1d4ed8')
      .filter(rect => rect.getAttribute('opacity') !== null)
      .map(rect => Number(rect.getAttribute('y')) + Number(rect.getAttribute('height')));
    expect(bottoms).toHaveLength(2);
    for (const bottom of bottoms) expect(bottom).toBeLessThanOrEqual(zeroLine + 0.01);
  });
});
