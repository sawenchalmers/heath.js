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
      <MonthlyHeatBalanceChart data={balance(10)} compareData={balance(6)} compareName="Option B" currentName="Option A" />,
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
});
