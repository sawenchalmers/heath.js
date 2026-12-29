import { describe, expect, it } from 'vitest';
import type { BuildingModel, CustomConstruction } from '../../types/building';
import { daylightApiService } from '../DaylightApiService';
import { EnergyApiService } from '../EnergyApiService';
import { embodiedCarbonOfBuilding, resolveEnergyConstructions, type EPSMConstructionOptions } from '../EPSMService';
import { importConstructions, NO_CUSTOM_CONSTRUCTIONS, replaceCustomConstruction, withConstructionsOf, withoutConstruction } from '../CustomConstructions';
import { createDaylightInputFingerprint, createEnergyInputFingerprint } from '../SimulationFingerprint';

const wall: CustomConstruction = { name: 'Straw', uValue: 0.12, thicknessMm: 450, thermalMass: 'light', gwp: 10 };
const window: CustomConstruction = { name: 'Glass', uValue: 0.7, gValue: 0.5 };
const building = {
  id: 'a', points: [{ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, { x: 10, y: 0, z: 10 }, { x: 0, y: 0, z: 10 }], floors: 1, floorHeight: 3,
  metrics: { footprintArea: 100, grossFloorArea: 100, perimeter: 40, totalHeight: 3 }, window_to_wall_ratio: 0.5,
  wall_construction: wall, window_construction: window,
} as unknown as BuildingModel;
const epsm = {
  wall: [], window: [], floor: [{ label: 'F', value: 'F', gwp: 0, uValue: 0 }], roof: [{ label: 'R', value: 'R', gwp: 0, uValue: 0 }], byName: new Map(),
} as EPSMConstructionOptions;
const constructions = resolveEnergyConstructions(epsm, { wall, window });

describe('custom constructions', () => {
  it('go to the engine as properties, next to EPSM names', () => {
    const request = new EnergyApiService('http://engine').buildEnergyRequest(building, { constructions });
    expect(request.energy.constructions).toEqual({
      wall: { u_value_w_m2k: 0.12, heat_capacity_kj_m2k: 20 }, floor: 'F', roof: 'R', window: { u_value_w_m2k: 0.7, g_value: 0.5 },
    });
  });

  it("give the wall's thickness to both studies, so changing it puts the daylight result out of date", () => {
    const thinner = { ...building, wall_construction: { ...wall, thicknessMm: 200 } };
    expect(new EnergyApiService('http://engine').buildEnergyRequest(building, { constructions }).room.wall_thickness).toBe(0.45);
    expect(daylightApiService.buildRequestFromBuilding(thinner).room.wall_thickness).toBe(0.2);
    expect(createDaylightInputFingerprint(thinner, [thinner])).not.toBe(createDaylightInputFingerprint(building, [building]));
  });

  it('count in the embodied carbon with their own GWP, or as missing data without one', () => {
    const { breakdown } = embodiedCarbonOfBuilding(epsm, building, constructions);
    expect(breakdown?.wall_gwp_kgco2e).toBe(60 * 10); // 120 m² of facade, half of it window
    expect(breakdown?.elementsWithoutData).toEqual(['floor', 'roof', 'window']);
    expect(embodiedCarbonOfBuilding(epsm, building, { ...constructions, wall: { ...wall, gwp: undefined } }).gwp).toBeUndefined();
  });

  it('are listed once per name, and an edit reaches the buildings with that version and makes their energy result out of date', () => {
    const edited = { ...wall, uValue: 0.2 };
    const other = { ...building, id: 'b', wall_construction: 'Brick' };
    const older = { ...building, id: 'c', wall_construction: { ...wall, uValue: 0.3 } };
    const [changed, same, stillOlder] = replaceCustomConstruction([building, other, older], 'wall', { ...wall }, edited);
    expect(changed.wall_construction).toEqual(edited);
    expect(same).toBe(other);
    expect(stillOlder).toBe(older);
    expect(replaceCustomConstruction([building, other, older], 'wall', wall, 'Default Wall').map(b => b.wall_construction)).toEqual(['Default Wall', 'Brick', older.wall_construction]);
    expect(createEnergyInputFingerprint(changed, [changed])).not.toBe(createEnergyInputFingerprint(building, [building]));
    const lists = withConstructionsOf(NO_CUSTOM_CONSTRUCTIONS, [building]);
    expect(withoutConstruction(lists, 'wall', wall)).toEqual({ ...lists, wall: [] });
    expect(withConstructionsOf(NO_CUSTOM_CONSTRUCTIONS, [changed, building])).toEqual({ wall: [edited], floor: [], roof: [], window: [window] });
  });

  it('get the next number on import when their name is taken by one with other values, also when imported again', () => {
    const project = withConstructionsOf(NO_CUSTOM_CONSTRUCTIONS, [building]);
    const thicker = { ...wall, thicknessMm: 600 };
    const file = [{ ...building, wall_construction: thicker }, { ...building, wall_construction: { ...thicker } }, building];
    const first = importConstructions(project, file);
    expect(first.buildings.map(b => b.wall_construction)).toEqual([{ ...thicker, name: 'Straw 2' }, { ...thicker, name: 'Straw 2' }, wall]);
    expect(first.lists).toEqual({ ...project, wall: [wall, { ...thicker, name: 'Straw 2' }] });
    const again = importConstructions(first.lists, file);
    expect(again.lists).toBe(first.lists);
    expect(again.buildings).toEqual(first.buildings);
  });
});
