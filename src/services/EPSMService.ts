/**
 * EPSMService
 * -----------
 * Thin client for the public EPSM materials/construction database.
 * Base URL: https://epsm.chalmers.se
 *
 * All read endpoints are publicly accessible — no authentication required.
 * The browser calls it through <base path>proxy/epsm (/proxy/epsm in dev, /heath/proxy/epsm when deployed),
 * which the Vite proxy in dev and the container's nginx in production forward, to avoid CORS issues.
 *
 * Embodied carbon calculation is done client-side:
 *   GWP (kg CO₂e) = construction.gwp_kgco2e_per_m2 × surface_area_m2
 * No EnergyPlus run needed — EPSM pre-computes gwp_kgco2e_per_m2 per construction.
 */

import { DEFAULT_FACADE_PARAMETERS } from './FacadeGeometry';
import type { BuildingModel, Construction, ConstructionElement, ThermalMass } from '../types/building';
import { calculateBuildingMetrics } from '../utils/buildingMetrics';
import { proxyUrl } from './proxyUrl';

const EPSM_BASE = (import.meta.env.VITE_EPSM_BASE_URL as string | undefined) || proxyUrl('epsm');

// ── Types ──────────────────────────────────────────────────────────────────

/** A single construction record from GET /api/constructions/ */
export interface EPSMConstruction {
  id: string;
  name: string;
  /** 'wall' | 'roof' | 'floor' | 'ceiling' | 'window' */
  element_type: string;
  u_value_w_m2k: number;
  gwp_kgco2e_per_m2: number;
  cost_sek_per_m2: number;
  /** Outside first; empty for constructions EPSM only has a name for. */
  layers?: { material_name: string; thickness_m: number; layer_order: number }[];
}

/** Shape expected by the <select> options in BuildingEditPanel */
export interface ConstructionOption {
  label: string;
  value: string;
  /** GWP of this construction (kg CO₂e/m²) — used for live embodied carbon display */
  gwp: number;
  uValue: number;
}

export interface EPSMConstructionOptions {
  wall: ConstructionOption[];
  floor: ConstructionOption[];
  roof: ConstructionOption[];
  window: ConstructionOption[];
  /** Raw list for lookup by name */
  byName: Map<string, EPSMConstruction>;
}

export type EPSMElementType = ConstructionElement;
export type ResolvedEnergyConstructions = Record<EPSMElementType, Construction>;

/** What a building has for each element until another construction is chosen; the engine gets the first EPSM construction for it. */
export const DEFAULT_CONSTRUCTIONS: Record<EPSMElementType, string> = {
  wall: 'Default Wall',
  floor: 'Default Floor',
  roof: 'Default Roof',
  window: 'Default Window',
};

export function resolveEnergyConstructions(
  options: EPSMConstructionOptions | null,
  selections: Partial<ResolvedEnergyConstructions>
): ResolvedEnergyConstructions {
  if (!options) throw new Error('Energy constructions are unavailable. EPSM could not be loaded.');

  const resolve = (type: EPSMElementType): Construction => {
    const selected = selections[type];
    if (typeof selected === 'object') return selected;
    if (!selected || selected === DEFAULT_CONSTRUCTIONS[type]) {
      const fallback = options[type][0]?.value;
      if (!fallback) throw new Error(`No EPSM ${type} constructions are available.`);
      return fallback;
    }
    if (!options[type].some(option => option.value === selected)) {
      throw new Error(`“${selected}” is not available in EPSM for ${type}. Choose another construction.`);
    }
    return selected;
  };

  return {
    wall: resolve('wall'),
    floor: resolve('floor'),
    roof: resolve('roof'),
    window: resolve('window'),
  };
}

/** Surface areas needed to calculate total embodied carbon */
export interface BuildingSurfaces {
  /** Total opaque wall area (m²) */
  wallArea: number;
  /** Total floor area (m²) — footprint × floors */
  floorArea: number;
  /** Roof area (m²) — same as footprint area */
  roofArea: number;
  /** Window area (m²) — wallArea × window_to_wall_ratio */
  windowArea: number;
}

/** Per-element GWP breakdown + total */
export interface EmbodiedCarbonResult {
  wall_gwp_kgco2e: number;
  floor_gwp_kgco2e: number;
  roof_gwp_kgco2e: number;
  window_gwp_kgco2e: number;
  total_gwp_kgco2e: number;
  /** Normalised by total floor area */
  gwp_kgco2e_per_m2_floor: number;
  /** Elements with area whose construction has no GWP data (or isn't in EPSM's list): counted as 0, so shown as "no data" (#110). */
  elementsWithoutData?: EmbodiedCarbonElement[];
}

export type EmbodiedCarbonElement = 'wall' | 'floor' | 'roof' | 'window';

// ── Module-level cache (survives re-renders, cleared on page reload) ───────

let _cache: EPSMConstructionOptions | null = null;

// ── Helpers ────────────────────────────────────────────────────────────────

function formatLabel(c: EPSMConstruction): string {
  const parts: string[] = [c.name];
  if (c.u_value_w_m2k > 0) parts.push(`U: ${c.u_value_w_m2k.toFixed(2)} W/m²K`);
  if (c.gwp_kgco2e_per_m2 > 0) parts.push(`GWP: ${c.gwp_kgco2e_per_m2.toFixed(1)} kg CO₂e/m²`);
  return parts.join(' – ');
}

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Fetch all constructions from GET /api/constructions/ and group by element_type.
 * Labels include U-value and GWP so users can compare at a glance.
 *
 * Results are cached in memory after the first successful call.
 * Throws if the network request fails so callers can fall back gracefully.
 */
export async function getEPSMConstructionOptions(
  signal?: AbortSignal
): Promise<EPSMConstructionOptions> {
  if (_cache) return _cache;

  const res = await fetch(`${EPSM_BASE}/api/constructions/`, { signal });
  if (!res.ok) throw new Error(`EPSM API responded with ${res.status}`);

  const constructions: EPSMConstruction[] = await res.json();

  const byType = (type: string): ConstructionOption[] =>
    constructions
      .filter(c => c.element_type === type)
      .map(c => ({
        label: formatLabel(c),
        value: c.name,
        gwp: c.gwp_kgco2e_per_m2 ?? 0,
        uValue: c.u_value_w_m2k ?? 0,
      }));

  const byName = new Map(constructions.map(c => [c.name, c]));

  _cache = {
    wall:   byType('wall'),
    floor:  byType('floor'),
    roof:   byType('roof'),
    window: byType('window'),
    byName,
  };

  return _cache;
}

/**
 * Calculate embodied carbon client-side from the selected constructions
 * and building surface areas.
 *
 * Uses the pre-computed gwp_kgco2e_per_m2 field on each EPSM Construction.
 * Returns null if EPSM data hasn't loaded yet.
 */
export function calculateEmbodiedCarbon(
  options: EPSMConstructionOptions,
  constructions: ResolvedEnergyConstructions,
  surfaces: BuildingSurfaces
): EmbodiedCarbonResult | null {
  const { byName } = options;

  const elementsWithoutData: EmbodiedCarbonElement[] = [];
  const gwp = (element: EmbodiedCarbonElement, area: number): number => {
    // A missing or zero value is missing data; a negative one (e.g. biogenic carbon in timber) is real.
    const construction = constructions[element];
    const perM2 = (typeof construction === 'object' ? construction.gwp : byName.get(construction)?.gwp_kgco2e_per_m2) ?? 0;
    // For a custom construction, 0 is a value the user entered.
    const hasData = typeof construction === 'object' ? construction.gwp !== undefined : perM2 !== 0;
    if (!hasData && area > 0) elementsWithoutData.push(element);
    return perM2 * area;
  };

  const wall_gwp   = gwp('wall',   surfaces.wallArea - surfaces.windowArea);
  const floor_gwp  = gwp('floor',  surfaces.floorArea);
  const roof_gwp   = gwp('roof',   surfaces.roofArea);
  const window_gwp = gwp('window', surfaces.windowArea);
  const total      = wall_gwp + floor_gwp + roof_gwp + window_gwp;

  return {
    wall_gwp_kgco2e:    wall_gwp,
    floor_gwp_kgco2e:   floor_gwp,
    roof_gwp_kgco2e:    roof_gwp,
    window_gwp_kgco2e:  window_gwp,
    total_gwp_kgco2e:   total,
    gwp_kgco2e_per_m2_floor:
      surfaces.floorArea > 0 ? total / surfaces.floorArea : 0,
    elementsWithoutData,
  };
}

/**
 * Embodied carbon of one building with the constructions its energy study used: the GWP per m² of floor
 * (for the design node's metrics) and the breakdown per element. Windows cover the building's
 * window-to-wall ratio, or the default when it has none.
 */
export function embodiedCarbonOfBuilding(
  options: EPSMConstructionOptions,
  building: BuildingModel,
  constructions: ResolvedEnergyConstructions
): { gwp: number | undefined; breakdown: EmbodiedCarbonResult | null } {
  const resolved = {
    ...building,
    wall_construction: constructions.wall,
    floor_construction: constructions.floor,
    roof_construction: constructions.roof,
    window_construction: constructions.window,
  };
  const wallArea = building.metrics.perimeter * building.metrics.totalHeight;
  const windowArea = wallArea * (building.window_to_wall_ratio ?? DEFAULT_FACADE_PARAMETERS.wwr);
  return {
    gwp: computePortfolioEmbodiedCarbon(options, [resolved]),
    breakdown: calculateEmbodiedCarbon(options, constructions, {
      wallArea, windowArea, floorArea: building.metrics.grossFloorArea, roofArea: building.metrics.footprintArea,
    }),
  };
}

/**
 * Compute total embodied carbon for a portfolio of buildings.
 * Sums GWP across all buildings and normalises by total floor area.
 *
 * Returns kg CO₂e/m² (floor area), which can be 0 or negative, or undefined when no construction has a GWP.
 */
export function computePortfolioEmbodiedCarbon(
  options: EPSMConstructionOptions,
  buildings: Array<{
    footprintArea?: number;
    area?: number;
    floors?: number;
    floorHeight?: number;
    points?: Array<{ x: number; z: number }>;
    window_to_wall_ratio?: number;
    wall_construction?: Construction;
    floor_construction?: Construction;
    roof_construction?: Construction;
    window_construction?: Construction;
  }>
): number | undefined {
  let totalGwp = 0;
  let totalFloorArea = 0;
  let hasData = false;

  for (const b of buildings) {
    const floors        = b.floors ?? 1;
    const floorHeight   = b.floorHeight ?? 3.2;
    const derivedMetrics = b.points && b.points.length >= 3
      ? calculateBuildingMetrics(b.points.map(point => ({ ...point, y: 0 })), floors, floorHeight)
      : null;
    const footprintArea = derivedMetrics?.footprintArea ?? b.footprintArea ?? b.area ?? 0;
    const wwr           = b.window_to_wall_ratio ?? DEFAULT_FACADE_PARAMETERS.wwr;

    const perimeter = derivedMetrics?.perimeter ?? Math.sqrt(footprintArea) * 4;

    const wallArea   = perimeter * floors * floorHeight;
    const windowArea = wallArea * wwr;
    const floorArea  = footprintArea * floors;
    const roofArea   = footprintArea;

    const result = calculateEmbodiedCarbon(
      options,
      {
        wall:   constructionOrDefault(options, 'wall',   b.wall_construction),
        floor:  constructionOrDefault(options, 'floor',  b.floor_construction),
        roof:   constructionOrDefault(options, 'roof',   b.roof_construction),
        window: constructionOrDefault(options, 'window', b.window_construction),
      },
      { wallArea, floorArea, roofArea, windowArea }
    );

    if (result) {
      totalGwp       += result.total_gwp_kgco2e;
      totalFloorArea += floorArea;
      const elementsWithArea = [wallArea - windowArea, floorArea, roofArea, windowArea].filter(area => area > 0);
      if ((result.elementsWithoutData?.length ?? 0) < elementsWithArea.length) hasData = true;
    }
  }

  return hasData && totalFloorArea > 0 ? totalGwp / totalFloorArea : undefined;
}

/** The building's construction, or the name of the first EPSM construction of that kind when it is missing or a "Default …" placeholder. */
function constructionOrDefault(options: EPSMConstructionOptions, type: EPSMElementType, chosen: Construction | undefined): Construction {
  return !chosen || chosen === DEFAULT_CONSTRUCTIONS[type] ? (options[type][0]?.value ?? '') : chosen;
}

/** The g-value heath-engine gives every EPSM window (SHGC in its idf_builder.py); EPSM has none per window. */
export const ENGINE_WINDOW_G_VALUE = 0.4;

/** What is known about a chosen construction (#201), from EPSM or custom. Values EPSM doesn't have are undefined. */
export interface ConstructionProperties {
  /** The construction the studies use: the chosen one, or the one a "Default …" placeholder stands for. */
  name: string;
  isDefault: boolean;
  /** A custom construction (#110), not one of EPSM's. */
  isCustom: boolean;
  uValue?: number;
  gwp?: number;
  gValue?: number;
  thicknessMm?: number;
  thermalMass?: ThermalMass;
  /** Outside first. Empty when EPSM has no build-up; the engine then simulates a generic layer. */
  layers: { material: string; thicknessMm: number }[];
}

/** The properties of an element's chosen construction, or null if it isn't in EPSM's list. */
export function constructionProperties(options: EPSMConstructionOptions, type: EPSMElementType, chosen: Construction | undefined): ConstructionProperties | null {
  const resolved = constructionOrDefault(options, type, chosen);
  if (typeof resolved === 'object') return { ...resolved, isDefault: false, isCustom: true, layers: [] };
  const name = resolved;
  const construction = options.byName.get(name);
  if (!construction) return null;
  const layers = [...(construction.layers ?? [])]
    .sort((a, b) => a.layer_order - b.layer_order)
    .map(layer => ({ material: layer.material_name, thicknessMm: Math.round(layer.thickness_m * 1000) }));
  return {
    name,
    isDefault: name !== chosen,
    isCustom: false,
    // EPSM stores missing values as 0.
    uValue: construction.u_value_w_m2k || undefined,
    gwp: construction.gwp_kgco2e_per_m2 || undefined,
    gValue: type === 'window' ? ENGINE_WINDOW_G_VALUE : undefined,
    thicknessMm: type !== 'window' && layers.length > 0 ? layers.reduce((total, layer) => total + layer.thicknessMm, 0) : undefined,
    layers,
  };
}

/** Return the cached options synchronously (null if not yet loaded). */
export function getCachedEPSMOptions(): EPSMConstructionOptions | null {
  return _cache;
}
