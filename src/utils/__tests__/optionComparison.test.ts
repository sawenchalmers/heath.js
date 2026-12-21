import { describe, expect, it } from 'vitest';
import { createDaylightInputFingerprint, createEnergyInputFingerprint } from '../../services/SimulationFingerprint';
import type { BuildingData } from '../../types/building';
import type { DaylightRunSummary } from '../../types/daylight';
import type { DesignNode } from '../../types/designExploration';
import { comparedResultsOf, comparisonOptions, formatDifference } from '../optionComparison';

const point = (x: number, z: number) => ({ x, y: 0, z });
/** A 10 × 8 m building with its corner at (x, 0). */
const building = (id: string, name: string, x: number, floors = 3): BuildingData => ({
  id,
  mesh: {} as BuildingData['mesh'],
  points: [point(x, 0), point(x + 10, 0), point(x + 10, 8), point(x, 8)],
  footprintArea: 80,
  metrics: { footprintArea: 80, grossFloorArea: 80 * floors, perimeter: 36, totalHeight: 3 * floors },
  floors,
  floorHeight: 3,
  createdAt: new Date(),
  name,
  color: 0x111111,
  window_to_wall_ratio: 0.4,
});

const house = building('house', 'House', 0);
const shed = building('shed', 'Shed', -40);

/** Daylight results that match `target` in `scene`. */
const daylightFor = (target: BuildingData, scene: BuildingData[]): DaylightRunSummary =>
  ({ meanDF: 2, sda: 50, points: [], inputFingerprint: createDaylightInputFingerprint(target, scene) }) as unknown as DaylightRunSummary;

/** An option with `scene`; with daylight and energy results for `house` unless told otherwise. */
const option = (id: string, scene: BuildingData[], results: { daylight?: boolean; energy?: boolean } = { daylight: true, energy: true }): DesignNode => ({
  id,
  name: `Option ${id}`,
  timestamp: new Date(),
  buildings: scene,
  metrics: { globalWarmingPotential: 120, spatialDaylightAutonomy: 50, heatingDemand: 40, coolingDemand: 5, totalEnergy: 45 },
  daylightResultsByBuildingId: results.daylight ? { house: daylightFor(house, scene) } : undefined,
  energyRun: results.energy
    ? { status: 'complete', buildingId: 'house', inputFingerprint: createEnergyInputFingerprint(house, scene) }
    : undefined,
});

describe('comparedResultsOf', () => {
  it("gives an option's daylight and energy results for a building", () => {
    const compared = comparedResultsOf(option('B', [house, shed]), 'house');
    expect(compared?.name).toBe('Option B');
    expect(compared?.daylight?.meanDF).toBe(2);
    expect(compared?.energy).toMatchObject({ status: 'complete', totalEnergy: 45 });
  });

  it('gives daylight alone when the energy study simulated another building', () => {
    const node = option('B', [house, shed]);
    node.energyRun = { status: 'complete', buildingId: 'shed', inputFingerprint: createEnergyInputFingerprint(shed, [house, shed]) };
    const compared = comparedResultsOf(node, 'house');
    expect(compared?.daylight).toBeDefined();
    expect(compared?.energy).toBeUndefined();
  });

  it('leaves out results that no longer match the option, e.g. after an edit during the run', () => {
    const node = option('B', [house]);
    node.buildings = [{ ...house, floors: 5 }];
    expect(comparedResultsOf(node, 'house')).toBeUndefined();
  });
});

describe('comparisonOptions', () => {
  it('lists every option but the current one, in order, with why it can or can\'t be compared', () => {
    const nodes = [
      option('A', [house]),
      option('B', [house]),
      option('C', [shed]),
      option('D', [house], {}),
    ];
    expect(comparisonOptions(nodes, 'B', 'house')).toEqual([
      { id: 'A', name: 'Option A', unavailableReason: undefined },
      { id: 'C', name: 'Option C', unavailableReason: "this building isn't in it" },
      { id: 'D', name: 'Option D', unavailableReason: 'no results yet' },
    ]);
  });

  it('says to run again an option opened from a snapshot, whose results weren\'t kept', () => {
    const fromSnapshot: DesignNode = {
      ...option('A', [house], {}),
      previousRun: { ranAt: '2026-12-01T10:00:00Z', daylight: { status: 'complete' } } as DesignNode['previousRun'],
    };
    expect(comparisonOptions([fromSnapshot], 'B', 'house')[0].unavailableReason).toBe('rerun to restore results');
  });
});

describe('formatDifference', () => {
  it('signs the difference of the compared value minus the current one', () => {
    expect(formatDifference(62.1, 57.8)).toBe('+4.3');
    expect(formatDifference(40, 41.25)).toBe('−1.3');
    expect(formatDifference(1200, 900, 0)).toBe('+300');
  });

  it('shows no sign when the rounded difference is zero', () => {
    expect(formatDifference(10.02, 10)).toBe('0.0');
    expect(formatDifference(9.98, 10)).toBe('0.0');
  });
});
