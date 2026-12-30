import type { BuildingModel } from '../types/building';
import type { DaylightRunSummary } from '../types/daylight';
import type { EnergyRunMetadata } from '../types/designExploration';
import { ensureHoneybeeCounterClockwise, getBuildingFacadeParameters } from './FacadeGeometry';
import type { AdjacencyInput } from './BuildingAdjacency';
import { buildSimulationFootprint, sharedFloorsByEdge } from './SimulationFootprint';
import { CONTEXT_MODEL_FILE, CONTEXT_SHADE_RADIUS, MAX_CONTEXT_MESH_FACES, MAX_CONTEXT_MESH_VERTICES } from './ContextShade';

const stableSerialize = (value: unknown): string => {
  if (Array.isArray(value)) {
    return `[${value.map(stableSerialize).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${stableSerialize(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
};

const hash = (value: unknown): string => {
  const serialized = stableSerialize(value);
  let state = 0x811c9dc5;
  for (let index = 0; index < serialized.length; index += 1) {
    state ^= serialized.charCodeAt(index);
    state = Math.imul(state, 0x01000193);
  }
  return `v1-${(state >>> 0).toString(16).padStart(8, '0')}`;
};

const footprintInput = (building: BuildingModel) => ensureHoneybeeCounterClockwise(building.points)
  .map(point => [point.x, point.z]);

const massingInput = (building: BuildingModel) => ({
  footprint: footprintInput(building),
  floors: building.floors,
  floorHeight: building.floorHeight
});

/** The target building in a daylight study: its raw massing and window parameters. */
const daylightTargetInput = (building: BuildingModel) => ({
  ...massingInput(building),
  ...getBuildingFacadeParameters(building)
});

/** Fingerprint of everything a daylight study depends on; `contextShade` says whether the context buildings shade it (#180). */
export const createDaylightInputFingerprint = (
  target: BuildingModel,
  allBuildings: BuildingModel[],
  { contextShade = true }: { contextShade?: boolean } = {}
): string => hash({
  target: daylightTargetInput(target),
  context: allBuildings
    .filter(building => building.id !== target.id)
    .map(massingInput)
    .sort((left, right) => stableSerialize(left).localeCompare(stableSerialize(right))),
  // The surrounding buildings that shade the study (#3): results from before they did, or from another model, are out of date.
  contextShade: contextShade
    ? { model: CONTEXT_MODEL_FILE, radius: CONTEXT_SHADE_RADIUS, maxFaces: MAX_CONTEXT_MESH_FACES, maxVertices: MAX_CONTEXT_MESH_VERTICES }
    : null
});

/**
 * The walls as the energy request sends them: the simplified, split footprint and the shared floors
 * of each edge. Neighbours that touch no wall leave it unchanged, so moving them keeps cached results.
 */
const energyWallsInput = (building: BuildingModel, buildings: readonly AdjacencyInput[]) => {
  const simulationFootprint = buildSimulationFootprint(building, buildings);
  return {
    footprint: simulationFootprint.footprint.map(point => [point.x, point.z]),
    sharedFloorsByEdge: sharedFloorsByEdge(simulationFootprint) ?? null,
  };
};

/** Fingerprint of everything an energy study depends on, including walls shared with `buildings`. */
export const createEnergyInputFingerprint = (building: BuildingModel, buildings: readonly AdjacencyInput[]): string => hash({
  walls: energyWallsInput(building, buildings),
  massing: { floors: building.floors, floorHeight: building.floorHeight },
  facade: getBuildingFacadeParameters(building),
  wallConstruction: building.wall_construction ?? null,
  floorConstruction: building.floor_construction ?? null,
  roofConstruction: building.roof_construction ?? null,
  windowConstruction: building.window_construction ?? null,
  // The HVAC and structural system settings aren't sent to the engine, so they don't make an energy result out of date.
  buildingProgram: building.building_program ?? null,
  // The natural ventilation setting is hidden for now (#178) and always sent as off, so it counts as off here too.
  naturalVentilation: false
});

/**
 * Whether a saved energy result still matches the scene: the building it simulated still exists and
 * its fingerprint, with the current neighbours, is unchanged. Results saved without a building id count as out of date,
 * and so does any run that is not complete: a failed rerun keeps the previous run's fingerprint, because updates merge.
 */
export const isEnergyRunCurrent = (energyRun: EnergyRunMetadata | undefined, buildings: readonly BuildingModel[]): boolean => {
  const simulated = buildings.find(building => building.id === energyRun?.buildingId);
  return Boolean(simulated && energyRun?.status === 'complete' && energyRun.inputFingerprint
    && energyRun.inputFingerprint === createEnergyInputFingerprint(simulated, buildings));
};

/** The results that still match the buildings and their option's `contextShade` setting (#180). */
export const retainValidDaylightResults = (
  results: Record<string, DaylightRunSummary>,
  buildings: BuildingModel[],
  contextShade?: boolean
): Record<string, DaylightRunSummary> => Object.fromEntries(
  Object.entries(results).filter(([buildingId, result]) => {
    const target = buildings.find(building => building.id === buildingId);
    return target && result.inputFingerprint === createDaylightInputFingerprint(target, buildings, { contextShade });
  })
);
