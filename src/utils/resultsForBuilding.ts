import type { EnergyResults } from '../types/energyResults';
import { isEnergyRunCurrent } from '../services/SimulationFingerprint';
import type { BuildingModel } from '../types/building';
import type { DesignNode } from '../types/designExploration';

/** A building's display name; `fallback` when no building has that id. */
export const buildingNameOf = (buildings: readonly BuildingModel[], id: string | undefined, fallback = 'another building'): string => {
  const building = buildings.find(each => each.id === id);
  return building ? building.name || 'Untitled building' : fallback;
};

/** The id of the building an option's studies simulated; an option opened from a snapshot has it in its earlier run. */
export const simulatedBuildingIdOf = (node: DesignNode): string | undefined =>
  node.energyRun?.buildingId ?? node.previousRun?.energy?.buildingId;

/** The building a run simulates, the others being its context: the selected one, or the first when none is (#126). */
export const studiedBuilding = <B extends { id: string }>(buildings: readonly B[], selectedId: string | undefined): B | undefined =>
  buildings.find(building => building.id === selectedId) ?? buildings[0];

/**
 * What the energy and embodied-carbon sections show for the building whose results are open (`buildingId`).
 * An energy study simulates one building, so another building's dialog names it instead of showing its figures.
 */
export const energyResultsForBuilding = (
  node: DesignNode | null | undefined,
  buildings: readonly BuildingModel[],
  buildingId: string,
): EnergyResults | undefined => {
  if (!node) return undefined;
  const run = node.energyRun;
  const status = run?.status;
  const forOtherBuilding = Boolean(run?.buildingId && run.buildingId !== buildingId);
  const simulatedName = buildingNameOf(buildings, run?.buildingId);

  // A run in progress shows its status, even before it has a fingerprint for the current scene.
  if (status === 'queued' || status === 'running') {
    return forOtherBuilding ? { status, emptyMessage: `Energy simulation ${status} for ${simulatedName}…` } : { status };
  }
 
  if (forOtherBuilding) {
    if (status === 'failed') return { status: 'idle', emptyMessage: `The energy simulation for ${simulatedName} failed. Energy is simulated for one building per run.` };
    if (status === 'complete') return { status: 'idle', emptyMessage: `Energy was simulated for ${simulatedName}, not for this building.` };
    return { status: 'idle', emptyMessage: `Energy is simulated for ${simulatedName} only.` };
  }
  if (status === 'failed') return { status };
  if (!isEnergyRunCurrent(run, buildings)) {
    return status === 'complete'
      ? { status: 'idle', emptyMessage: 'The design has changed since the energy simulation. Run studies again to update it.' }
      : { status: 'idle' };
  }
  return {
    heatingDemand: node.metrics.heatingDemand,
    coolingDemand: node.metrics.coolingDemand,
    totalEnergy: node.metrics.totalEnergy,
    globalWarmingPotential: node.metrics.globalWarmingPotential,
    embodiedCarbonBreakdown: node.metrics.embodiedCarbonBreakdown,
    monthlyHeatBalance: run?.monthlyHeatBalance,
    status: 'complete',
  };
};

/**
 * The name of the current run when it has daylight results for `buildingId` that no longer match the design,
 * so the building panel can say why its results are hidden (#83); otherwise undefined.
 */
export const resultsChangedSinceRun = (
  node: DesignNode | null | undefined,
  buildingId: string | null | undefined,
  currentResults: Record<string, unknown>,
): string | undefined =>
  node && buildingId && node.daylightResultsByBuildingId?.[buildingId] && !currentResults[buildingId] ? node.name : undefined;

// Options opened from a snapshot remember they ran, though their results aren't kept.
/**
 * The completed studies an option had before it was saved in a snapshot and hasn't run again since it was opened;
 * undefined if none. failed or unfinished studies don't count as having run, and each study is
 * checked on its own, so an energy-only rerun still leaves daylight needing one.
 */
export const runBeforeSnapshot = (node: DesignNode | null | undefined) => {
  const earlier = node?.previousRun;
  if (!earlier) return undefined;
  const ranSince = (status: string | undefined) => status !== undefined && status !== 'idle';
  const daylight = earlier.daylight?.status === 'complete' && !ranSince(node.daylightRun?.status) ? earlier.daylight : undefined;
  const energy = earlier.energy?.status === 'complete' && !ranSince(node.energyRun?.status) ? earlier.energy : undefined;
  if (!daylight && !energy) return undefined;
  return { ...earlier, daylight, energy };
};

/** What running an option again means, e.g. "Previously simulated on 8 Dec, 14:10. Run again to restore results."; saved work keeps no results. */
export const previouslySimulatedText = ({ at, beforeSnapshot }: { at: string; beforeSnapshot: boolean }) =>
  `Previously simulated on ${at}. Run again to ${beforeSnapshot ? 'restore' : 'replace'} results.`;

/**
 * When an option was last simulated, as people read it, and whether that was before the snapshot it was opened from
 * (whose results aren't kept); undefined if it never was. A run in this session counts once its daylight study started.
 */
export const lastSimulated = (node: DesignNode): { at: string; beforeSnapshot: boolean } | undefined => {
  if (node.daylightRun && node.daylightRun.status !== 'idle' && node.daylightRun.updatedAt) {
    return { at: formatRunTime(node.daylightRun.updatedAt), beforeSnapshot: false };
  }
  return node.previousRun ? { at: formatRunTime(node.previousRun.ranAt), beforeSnapshot: true } : undefined;
};

/** When a run happened, as people read it, e.g. "8 Dec, 14:10". */
export const formatRunTime = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
