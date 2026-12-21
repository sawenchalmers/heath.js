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
 * since #113), so the gaps between them run along the grid (#224). `frameEntries` (default `entries`) give the axes.
 */
const cellCorners = (entries: readonly PlanEntry[], { dx, dz }: CellSize, frameEntries = entries): PlanPoint[][] => {
  const frame: GridFrame = gridFrameOf(frameEntries.map(({ point }) => point), dx, dz);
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

/**
 * Pixels per metre that fit the plan into the view; null without sensors. Pass all of a floor's sensors, so the scale
 * doesn't change when some are hidden.
 */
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

/** A cell's colour in DF or sDA mode, on the legends' absolute scales. */
export const metricColour = (mode: 'df' | 'sda') => ({ point, pass }: PlanEntry): string =>
  mode === 'df' ? dfColour(point.value) : sdaColour(pass, point.value);

/** The Δ map's colours (#184): purple below 0, grey at 0, orange above; chosen 2026-12-21 to clash with neither the DF scale nor sDA's pass and fail. */
export const DELTA_COLOURS = { negative: '#7b3294', zero: '#e5e7eb', positive: '#e66101' } as const;

/** A hex colour's red, green and blue. */
const rgbOf = (hex: string) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16));

/** A Δ's colour: from grey at 0 towards purple or orange, reached at `maxAbs` (the largest |Δ| on the map). */
export const deltaColour = (maxAbs: number) => ({ point }: PlanEntry): string => {
  const t = maxAbs > 0 ? Math.min(1, Math.abs(point.value) / maxAbs) : 0;
  const zero = rgbOf(DELTA_COLOURS.zero);
  const end = rgbOf(point.value < 0 ? DELTA_COLOURS.negative : DELTA_COLOURS.positive);
  const [r, g, b] = zero.map((channel, k) => Math.round(channel + (end[k] - channel) * t));
  return `rgb(${r}, ${g}, ${b})`;
};

/** Where a sensor sits, to the centimetre, for matching two options' sensors. */
const positionKey = ({ x, z }: { x: number; z: number }) => `${Math.round(x * 100)},${Math.round(z * 100)}`;

/**
 * Each sensor's Δ, the compared option's value minus the open option's (#184), at the open option's sensor; null
 * unless both options have their sensors in the same places on this floor.
 */
export const sensorDeltas = (
  current: readonly DaylightSensorPoint[],
  compared: readonly DaylightSensorPoint[],
): DaylightSensorPoint[] | null => {
  if (current.length === 0 || current.length !== compared.length) return null;
  const comparedByPosition = new Map(compared.map(point => [positionKey(point), point]));
  const deltas: DaylightSensorPoint[] = [];
  for (const point of current) {
    const other = comparedByPosition.get(positionKey(point));
    if (!other) return null;
    deltas.push({ ...point, value: other.value - point.value });
  }
  return deltas;
};

/**
 * A floor plan of the sensors' cells, centred in the view, with +z at the top, coloured by `colour`.
 * - `scale` (px per metre) defaults to fitting the plan; two plans compared side by side get the smaller of their fit
 *   scales, so a metre is as long in both (#184).
 * - `frame`, all of the floor's sensors, fixes the plan's extent and grid, so hiding some sensors (e.g. sDA's failing
 *   ones) doesn't move or rescale the rest; it defaults to `entries`.
 */
export const buildPlanView = (
  entries: readonly PlanEntry[],
  colour: (entry: PlanEntry) => string,
  cell: CellSize,
  { scale, frame = entries }: { scale?: number; frame?: readonly PlanEntry[] } = {},
): PlanView | null => {
  if (entries.length === 0) return null;
  const corners = cellCorners(entries, cell, frame);
  const extent = extentOf(frame === entries ? corners : cellCorners(frame, cell));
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
    cells: entries.map((entry, k) => ({ points: corners[k].map(toPx).join(' '), color: colour(entry) })),
  };
};
