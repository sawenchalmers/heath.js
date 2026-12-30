import type { DaylightRunSummary } from '../types/daylight';
import type { DesignNode } from '../types/designExploration';
import type { EnergyResults } from '../types/energyResults';
import { retainValidDaylightResults } from '../services/SimulationFingerprint';
import { energyResultsForBuilding, runBeforeSnapshot } from './resultsForBuilding';

/** A design option the Results Explorer can compare against (#184); greyed out with the reason when it can't. */
export interface ComparisonOption {
  id: string;
  name: string;
  /** Why it can't be compared for this building, e.g. "no results yet"; undefined if it can. */
  unavailableReason?: string;
}

/** Another option's results for one building: the daylight results and the energy figures, when it has them. */
export interface ComparedResults {
  name: string;
  daylight?: DaylightRunSummary;
  energy?: EnergyResults;
}

/** An option's results for `buildingId` that still match its own model, or undefined if it has none. */
export const comparedResultsOf = (node: DesignNode, buildingId: string): ComparedResults | undefined => {
  const daylight = retainValidDaylightResults(node.daylightResultsByBuildingId ?? {}, node.buildings, node.contextShade)[buildingId];
  const energyResults = energyResultsForBuilding(node, node.buildings, buildingId);
  const energy = energyResults?.status === 'complete' ? energyResults : undefined;
  return daylight || energy ? { name: node.name, daylight, energy } : undefined;
};

/** The options other than the current one, in the design history's order, each with why it can't be compared, if so. */
export const comparisonOptions = (
  nodes: readonly DesignNode[],
  currentNodeId: string | undefined,
  buildingId: string,
): ComparisonOption[] =>
  nodes
    .filter(node => node.id !== currentNodeId)
    .map(node => ({ id: node.id, name: node.name, unavailableReason: unavailableReason(node, buildingId) }));

/** Why `node` has nothing to compare for `buildingId`, as people read it; undefined if it has results. */
const unavailableReason = (node: DesignNode, buildingId: string): string | undefined => {
  if (!node.buildings.some(building => building.id === buildingId)) return "this building isn't in it";
  if (comparedResultsOf(node, buildingId)) return undefined;
  return runBeforeSnapshot(node) ? 'rerun to restore results' : 'no results yet';
};

/**
 * How much the compared option's value differs from the open option's, signed, e.g. "+4.3" or "−1.2" (a minus sign, not a
 * hyphen): it's shown beside the compared value, so it describes that value (this 3, compared 4 → "+1.0"). "0.0" when
 * the rounded difference is zero, so no sign suggests a change that isn't there.
 */
export const formatDifference = (compared: number, current: number, decimals = 1): string => {
  const rounded = Number((compared - current).toFixed(decimals));
  if (rounded === 0) return (0).toFixed(decimals);
  return `${rounded > 0 ? '+' : '−'}${Math.abs(rounded).toFixed(decimals)}`;
};
