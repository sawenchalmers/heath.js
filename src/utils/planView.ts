import type { DaylightSensorPoint } from '../types/daylight';

/** A sensor and, for sDA, whether it passes. */
export interface PlanEntry { point: DaylightSensorPoint; pass?: boolean }

/** A floor plan of sensor cells, drawn in a square SVG of `viewSize` px. */
export interface PlanView {
  viewSize: number;
  cellSizePx: number;
  minValue: number;
  maxValue: number;
  cells: { x: number; y: number; color: string }[];
}

const VIEW_SIZE = 320;
const MARGIN = 14;
const INNER_SIZE = VIEW_SIZE - MARGIN * 2;
const EPSILON = 1e-6;

/** The plan's extent in metres and the size of one sensor cell; null without sensors. */
const planExtent = (entries: readonly PlanEntry[], sensorCount: number) => {
  if (entries.length === 0) return null;
  const points = entries.map(({ point }) => point);
  const minX = Math.min(...points.map(p => p.x));
  const maxX = Math.max(...points.map(p => p.x));
  const minZ = Math.min(...points.map(p => p.z));
  const maxZ = Math.max(...points.map(p => p.z));
  const minDelta = (values: number[]): number => {
    let best = Number.POSITIVE_INFINITY;
    for (let i = 1; i < values.length; i += 1) {
      const delta = values[i] - values[i - 1];
      if (delta > EPSILON && delta < best) best = delta;
    }
    return best;
  };
  const sorted = (values: number[]) => [...new Set(values)].sort((a, b) => a - b);
  const spacing = Math.min(minDelta(sorted(points.map(p => p.x))), minDelta(sorted(points.map(p => p.z))));
  const fallbackSpacing = Math.max(
    (maxX - minX) / Math.max(1, Math.sqrt(sensorCount)),
    (maxZ - minZ) / Math.max(1, Math.sqrt(sensorCount)),
    0.4,
  );
  const worldCell = Number.isFinite(spacing) ? Math.max(0.1, spacing * 0.9) : fallbackSpacing;
  return { minX, maxZ, worldCell, width: Math.max(maxX - minX, worldCell), height: Math.max(maxZ - minZ, worldCell) };
};

/** Pixels per metre that fit the plan into the view; null without sensors. */
export const planFitScale = (entries: readonly PlanEntry[], sensorCount: number): number | null => {
  const extent = planExtent(entries, sensorCount);
  return extent ? Math.min(INNER_SIZE / extent.width, INNER_SIZE / extent.height) : null;
};

/** A DF value's colour on the absolute scale of the DF legend (0, 1, 2, 5, 10 % and over). */
const dfColour = (dfPercent: number): string => {
  const mix = (a: number, b: number, t: number) => Math.round(a + (b - a) * Math.max(0, Math.min(1, t)));
  const lerp = (from: [number, number, number], to: [number, number, number], t: number) =>
    `rgb(${mix(from[0], to[0], t)}, ${mix(from[1], to[1], t)}, ${mix(from[2], to[2], t)})`;
  const v = Math.max(0, dfPercent);
  if (v < 1) return lerp([30, 58, 138], [29, 78, 216], v);
  if (v < 2) return lerp([29, 78, 216], [6, 182, 212], v - 1);
  if (v < 5) return lerp([6, 182, 212], [34, 197, 94], (v - 2) / 3);
  if (v < 10) return lerp([34, 197, 94], [245, 158, 11], (v - 5) / 5);
  return lerp([245, 158, 11], [239, 68, 68], Math.min(1, (v - 10) / 5));
};

/** An sDA sensor's colour: pass or fail, or its value on the LEED scale (55 %, 75 %) when it has no pass flag. */
const sdaColour = (pass: boolean | undefined, value: number): string => {
  if (pass === true) return 'rgb(34, 197, 94)';
  if (pass === false) return 'rgb(239, 68, 68)';
  const mix = (a: number, b: number, t: number) => Math.round(a + (b - a) * Math.max(0, Math.min(1, t)));
  const v = Math.max(0, Math.min(100, value));
  if (v < 55) return `rgb(${mix(239, 249, v / 55)}, ${mix(68, 115, v / 55)}, 22)`;
  if (v < 75) return `rgb(${mix(249, 34, (v - 55) / 20)}, ${mix(115, 197, (v - 55) / 20)}, ${mix(22, 94, (v - 55) / 20)})`;
  return `rgb(${mix(34, 21, (v - 75) / 25)}, ${mix(197, 128, (v - 75) / 25)}, ${mix(94, 61, (v - 75) / 25)})`;
};

/**
 * A floor plan of the sensors, centred in the view. `scale` (px per metre) defaults to fitting this plan; two plans
 * compared side by side get the smaller of their fit scales, so a metre is as long in both (#184). The colours are
 * absolute, so they mean the same in both plans.
 */
export const buildPlanView = (
  entries: readonly PlanEntry[],
  mode: 'df' | 'sda',
  sensorCount: number,
  scale?: number,
): PlanView | null => {
  const extent = planExtent(entries, sensorCount);
  if (!extent) return null;
  const pxPerMetre = scale ?? Math.min(INNER_SIZE / extent.width, INNER_SIZE / extent.height);
  const offsetX = MARGIN + (INNER_SIZE - extent.width * pxPerMetre) / 2;
  const offsetY = MARGIN + (INNER_SIZE - extent.height * pxPerMetre) / 2;
  const cellSizePx = Math.max(2, extent.worldCell * pxPerMetre);
  const values = entries.map(({ point }) => point.value);
  return {
    viewSize: VIEW_SIZE,
    cellSizePx,
    minValue: Math.min(...values),
    maxValue: Math.max(...values),
    cells: entries.map(({ point, pass }) => ({
      x: offsetX + (point.x - extent.minX) * pxPerMetre - cellSizePx / 2,
      y: offsetY + (extent.maxZ - point.z) * pxPerMetre - cellSizePx / 2,
      color: mode === 'df' ? dfColour(point.value) : sdaColour(pass, point.value),
    })),
  };
};
