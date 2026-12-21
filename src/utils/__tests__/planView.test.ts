import { describe, expect, it } from 'vitest';
import { buildPlanView, deltaColour, DELTA_COLOURS, metricColour, planFitScale, sensorDeltas, type PlanEntry } from '../planView';

const DF = metricColour('df');
const SDA = metricColour('sda');

const METRE = { dx: 1, dz: 1 };

/** Sensors on a 1 m grid, `columns` wide and `rows` deep, turned by `angle` radians. */
const grid = (columns: number, rows: number, value = 2, angle = 0): PlanEntry[] =>
  Array.from({ length: columns * rows }, (_, k) => {
    const i = k % columns, j = Math.floor(k / columns);
    return { point: { x: i * Math.cos(angle) - j * Math.sin(angle), y: 0, z: i * Math.sin(angle) + j * Math.cos(angle), value } };
  });

/** A cell's corners in px, as [x, y] pairs. */
const cornersOf = (points: string) => points.split(' ').map(pair => pair.split(',').map(Number));

/** The length of a cell's first edge, in px. */
const edgeLength = (points: string) => {
  const [[x0, y0], [x1, y1]] = cornersOf(points);
  return Math.hypot(x1 - x0, y1 - y0);
};

describe('planView', () => {
  it('has no plan or scale without sensors', () => {
    expect(planFitScale([], METRE)).toBeNull();
    expect(buildPlanView([], DF, METRE)).toBeNull();
  });

  it('fits a larger plan at a smaller scale', () => {
    expect(planFitScale(grid(9, 9), METRE)!).toBeLessThan(planFitScale(grid(3, 3), METRE)!);
  });

  it('draws two plans at a shared scale with cells of the same size (#184)', () => {
    const small = grid(3, 3);
    const large = grid(9, 9);
    const shared = Math.min(planFitScale(small, METRE)!, planFitScale(large, METRE)!);
    const smallView = buildPlanView(small, DF, METRE, { scale: shared })!;
    const largeView = buildPlanView(large, DF, METRE, { scale: shared })!;
    expect(edgeLength(smallView.cells[0].points)).toBeCloseTo(edgeLength(largeView.cells[0].points), 1);
    // The smaller plan is centred, so it doesn't fill the view.
    expect(Math.min(...smallView.cells.flatMap(cell => cornersOf(cell.points).map(([x]) => x)))).toBeGreaterThan(14);
  });

  it('draws a slanted grid as cells along the grid, with thin even gaps between them (#224)', () => {
    const angle = Math.PI / 7;
    const view = buildPlanView(grid(4, 3, 2, angle), DF, METRE)!;
    const scale = planFitScale(grid(4, 3, 2, angle), METRE)!;
    // Each cell is 90 % of the grid spacing, not shrunk to a dot.
    expect(edgeLength(view.cells[0].points)).toBeCloseTo(0.9 * scale, 0);
    // The gap to the next cell along the grid is the other 10 %, the same at both ends of the shared side.
    const [, b, c] = cornersOf(view.cells[0].points);
    const [a1, , , d1] = cornersOf(view.cells[1].points);
    expect(Math.hypot(a1[0] - b[0], a1[1] - b[1])).toBeCloseTo(0.1 * scale, 0);
    expect(Math.hypot(d1[0] - c[0], d1[1] - c[1])).toBeCloseTo(0.1 * scale, 0);
  });

  it('colours by absolute value, so the same DF has the same colour in both plans', () => {
    const a = buildPlanView(grid(2, 2, 3), DF, METRE)!;
    const b = buildPlanView([...grid(2, 2, 3), { point: { x: 5, y: 0, z: 5, value: 12 } }], DF, METRE)!;
    expect(a.cells[0].color).toBe(b.cells[0].color);
  });

  it('colours sDA sensors by pass or fail', () => {
    const view = buildPlanView(
      [{ point: { x: 0, y: 0, z: 0, value: 60 }, pass: true }, { point: { x: 1, y: 0, z: 0, value: 20 }, pass: false }],
      SDA,
      METRE,
    )!;
    expect(view.cells.map(c => c.color)).toEqual(['rgb(34, 197, 94)', 'rgb(239, 68, 68)']);
  });

  it('keeps the plan where it is when some sensors are hidden, given all of them as the frame', () => {
    const all = grid(4, 4);
    const passing = all.filter((_, k) => k % 3 !== 0);
    const full = buildPlanView(all, DF, METRE)!;
    const shown = buildPlanView(passing, DF, METRE, { frame: all })!;
    const kept = all.map((entry, k) => [entry, k] as const).filter(([, k]) => k % 3 !== 0).map(([, k]) => full.cells[k].points);
    expect(shown.cells.map(cell => cell.points)).toEqual(kept);
  });

  it('gives each sensor the compared minus the open value when both options have the same sensors (#184)', () => {
    const open = grid(2, 2, 3).map(({ point }) => point);
    const compared = open.map((point, k) => ({ ...point, value: point.value + k })).reverse();
    expect(sensorDeltas(open, compared)!.map(point => point.value)).toEqual([0, 1, 2, 3]);
  });

  it('has no Δ when the sensors are not in the same places', () => {
    const open = grid(2, 2).map(({ point }) => point);
    expect(sensorDeltas(open, open.slice(1))).toBeNull();
    expect(sensorDeltas(open, open.map(point => ({ ...point, x: point.x + 0.5 })))).toBeNull();
  });

  it('colours Δ purple below 0, grey at 0 and orange above, at full strength at the largest |Δ|', () => {
    const colour = deltaColour(2);
    const at = (value: number) => colour({ point: { x: 0, y: 0, z: 0, value } });
    const rgb = (hex: string) => `rgb(${[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
    expect(at(-2)).toBe(rgb(DELTA_COLOURS.negative));
    expect(at(0)).toBe(rgb(DELTA_COLOURS.zero));
    expect(at(2)).toBe(rgb(DELTA_COLOURS.positive));
    expect(at(5)).toBe(rgb(DELTA_COLOURS.positive));
  });
});
