import { describe, expect, it } from 'vitest';
import { buildPlanView, planFitScale, type PlanEntry } from '../planView';

/** Sensors on a 1 m grid, `columns` wide and `rows` deep. */
const grid = (columns: number, rows: number, value = 2): PlanEntry[] =>
  Array.from({ length: columns * rows }, (_, i) => ({
    point: { x: i % columns, y: 0, z: Math.floor(i / columns), value },
  }));

describe('planView', () => {
  it('has no plan or scale without sensors', () => {
    expect(planFitScale([], 0)).toBeNull();
    expect(buildPlanView([], 'df', 0)).toBeNull();
  });

  it('fits a larger plan at a smaller scale', () => {
    const small = planFitScale(grid(3, 3), 9)!;
    const large = planFitScale(grid(9, 9), 81)!;
    expect(large).toBeLessThan(small);
  });

  it('draws two plans at a shared scale with cells of the same size (#184)', () => {
    const small = grid(3, 3);
    const large = grid(9, 9);
    const shared = Math.min(planFitScale(small, 9)!, planFitScale(large, 81)!);
    const smallView = buildPlanView(small, 'df', 9, shared)!;
    const largeView = buildPlanView(large, 'df', 81, shared)!;
    expect(smallView.cellSizePx).toBeCloseTo(largeView.cellSizePx);
    // The smaller plan is centred, so it doesn't fill the view.
    const xs = smallView.cells.map(c => c.x);
    expect(Math.min(...xs)).toBeGreaterThan(14);
  });

  it('colours by absolute value, so the same DF has the same colour in both plans', () => {
    const a = buildPlanView(grid(2, 2, 3), 'df', 4)!;
    const b = buildPlanView([...grid(2, 2, 3), { point: { x: 5, y: 0, z: 5, value: 12 } }], 'df', 5)!;
    expect(a.cells[0].color).toBe(b.cells[0].color);
  });

  it('colours sDA sensors by pass or fail', () => {
    const view = buildPlanView(
      [{ point: { x: 0, y: 0, z: 0, value: 60 }, pass: true }, { point: { x: 1, y: 0, z: 0, value: 20 }, pass: false }],
      'sda',
      2,
    )!;
    expect(view.cells.map(c => c.color)).toEqual(['rgb(34, 197, 94)', 'rgb(239, 68, 68)']);
  });
});
