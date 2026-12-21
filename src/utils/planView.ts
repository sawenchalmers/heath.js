import type { DaylightSensorPoint } from '../types/daylight';
import { gridFrameOf, type GridFrame, type PlanPoint } from './daylightGrid';

/** A sensor and, for sDA, whether it passes. */
export interface PlanEntry { point: DaylightSensorPoint; pass?: boolean }

/** The size of one sensor cell in metres, along the grid's two axes (as `cellSizeOf` gives it). */
export interface CellSize { dx: number; dz: number }

/** A floor plan of sensor cells, drawn in a square SVG of `viewSize` px; each cell is a polygon's points in px. */
export interface PlanView {
  viewSize: number;
  minValue: number;
  maxValue: number;
  cells: { points: string; color: string }[];
}

const VIEW_SIZE = 320;
const MARGIN = 14;
const INNER_SIZE = VIEW_SIZE - MARGIN * 2;
/** How much of its sensor cell each drawn cell fills, leaving thin gaps that show the grid. */
const CELL_FILL = 0.9;

/**
 * Each sensor's cell as four corners in plan, shrunk to CELL_FILL around the sensor. The engine lays its grid along a
 * wall, so on a slanted building the grid is rotated: the cells follow the grid's own axes (as the 3D overlay's do
 * since #113), so the gaps between them run along the grid (#224).
 */
const cellCorners = (entries: readonly PlanEntry[], { dx, dz }: CellSize): PlanPoint[][] => {
  const frame: GridFrame = gridFrameOf(entries.map(({ point }) => point), dx, dz);
  const halfU = { x: frame.u.x * dx * CELL_FILL / 2, z: frame.u.z * dx * CELL_FILL / 2 };
  const halfV = { x: frame.v.x * dz * CELL_FILL / 2, z: frame.v.z * dz * CELL_FILL / 2 };
  return entries.map(({ point: p }) => [
    { x: p.x - halfU.x - halfV.x, z: p.z - halfU.z - halfV.z },
    { x: p.x + halfU.x - halfV.x, z: p.z + halfU.z - halfV.z },
    { x: p.x + halfU.x + halfV.x, z: p.z + halfU.z + halfV.z },
    { x: p.x - halfU.x + halfV.x, z: p.z - halfU.z + halfV.z },
  ]);
};

/** The plan's extent in metres, from its cells' corners. */
const extentOf = (corners: readonly PlanPoint[][]) => {
  // A plain loop: spreading a very large array into Math.min can overflow the stack.
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const cell of corners) for (const c of cell) {
    minX = Math.min(minX, c.x); maxX = Math.max(maxX, c.x); minZ = Math.min(minZ, c.z); maxZ = Math.max(maxZ, c.z);
  }
  return { minX, maxZ, width: maxX - minX, height: maxZ - minZ };
};

/** Pixels per metre at which a plan's extent fills the view. */
const fitScale = (extent: { width: number; height: number }) =>
  INNER_SIZE / Math.max(extent.width, extent.height, 1e-6);

/** Pixels per metre that fit the plan into the view; null without sensors. */
export const planFitScale = (entries: readonly PlanEntry[], cell: CellSize): number | null =>
  entries.length === 0 ? null : fitScale(extentOf(cellCorners(entries, cell)));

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
 * A floor plan of the sensors' cells, centred in the view, with +z at the top. `scale` (px per metre) defaults to fitting
 * this plan; two plans compared side by side get the smaller of their fit scales, so a metre is as long in both (#184).
 * The colours are absolute, so they mean the same in both plans.
 */
export const buildPlanView = (
  entries: readonly PlanEntry[],
  mode: 'df' | 'sda',
  cell: CellSize,
  scale?: number,
): PlanView | null => {
  if (entries.length === 0) return null;
  const corners = cellCorners(entries, cell);
  const extent = extentOf(corners);
  const pxPerMetre = scale ?? fitScale(extent);
  const offsetX = MARGIN + (INNER_SIZE - extent.width * pxPerMetre) / 2;
  const offsetY = MARGIN + (INNER_SIZE - extent.height * pxPerMetre) / 2;
  const toPx = (c: PlanPoint) =>
    `${(offsetX + (c.x - extent.minX) * pxPerMetre).toFixed(2)},${(offsetY + (extent.maxZ - c.z) * pxPerMetre).toFixed(2)}`;
  let minValue = Infinity, maxValue = -Infinity;
  for (const { point } of entries) { minValue = Math.min(minValue, point.value); maxValue = Math.max(maxValue, point.value); }
  return {
    viewSize: VIEW_SIZE,
    minValue,
    maxValue,
    cells: entries.map(({ point, pass }, k) => ({
      points: corners[k].map(toPx).join(' '),
      color: mode === 'df' ? dfColour(point.value) : sdaColour(pass, point.value),
    })),
  };
};
