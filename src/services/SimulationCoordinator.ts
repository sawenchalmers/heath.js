import type { BuildingModel } from '../types/building';
import type { DaylightRunState, DaylightRunSummary } from '../types/daylight';
import type { EPSMConstructionOptions, ResolvedEnergyConstructions } from './EPSMService';
import { resolveEnergyConstructions } from './EPSMService';
import { daylightApiService } from './DaylightApiService';
import { energyApiService, type EnergyRunCallbacks, type EnergyStudyResult } from './EnergyApiService';
import { createDaylightInputFingerprint } from './SimulationFingerprint';
import { selectContextMeshesNear, type ContextShadeMesh } from './ContextShade';

interface DaylightStudySetOptions {
  buildings: BuildingModel[];
  signal: AbortSignal;
  /** The context buildings; those near each studied building shade its study. Null leaves their shade out (#180). */
  context?: readonly ContextShadeMesh[] | null;
  onStatus?: (building: BuildingModel, status: DaylightRunState) => void;
}

interface EnergyStudyOptions {
  building: BuildingModel;
  /** All buildings in the scene, used to find walls shared with `building`. */
  buildings: readonly BuildingModel[];
  epsm: EPSMConstructionOptions | null;
  signal: AbortSignal;
  callbacks?: EnergyRunCallbacks;
}

export interface CoordinatedEnergyResult {
  result: EnergyStudyResult;
  constructions: ResolvedEnergyConstructions;
}

/** Owns simulation submission/polling details so the workspace remains UI orchestration only. */
export class SimulationCoordinator {
  async runDaylightStudySet({ buildings, signal, context = [], onStatus }: DaylightStudySetOptions): Promise<Record<string, DaylightRunSummary>> {
    const results = await Promise.all(buildings.map(building => daylightApiService.runStudyForBuilding(
      building,
      {
        // v1 computes sDA with the engine's default weather; it no longer depends on a location.
        run_sda: true,
        selected_floor_number: Math.max(1, building.floors),
        simulate_all_floors: true,
        context_buildings: buildings
          .filter(other => other.id !== building.id)
          .map(other => daylightApiService.buildContextBuilding(other)),
        context_meshes: selectContextMeshesNear(context ?? [], building.points),
        neighbours: buildings,
      },
      { signal, onStatus: status => onStatus?.(building, status) },
    )));

    return Object.fromEntries(buildings.map((building, index) => [building.id, {
      ...results[index],
      inputFingerprint: createDaylightInputFingerprint(building, buildings, { contextShade: context !== null }),
    }]));
  }

  /** Run an energy study for one building, with shared walls taken from the other buildings. */
  async runEnergyStudy({ building, buildings, epsm, signal, callbacks }: EnergyStudyOptions): Promise<CoordinatedEnergyResult> {
    const constructions = resolveEnergyConstructions(epsm, {
      wall: building.wall_construction,
      floor: building.floor_construction,
      roof: building.roof_construction,
      window: building.window_construction,
    });
    const result = await energyApiService.runEnergyStudy(
      building,
      {
        constructions,
        building_program: building.building_program ?? 'Office',
        // The natural ventilation setting is hidden for now (#178): always send it as off, also for buildings saved with it on.
        natural_ventilation: false,
        neighbours: buildings,
      },
      callbacks,
      signal,
    );
    return { result, constructions };
  }
}

export const simulationCoordinator = new SimulationCoordinator();
