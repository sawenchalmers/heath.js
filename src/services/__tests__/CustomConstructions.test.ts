import { describe, expect, it, vi } from 'vitest';
import type { BuildingModel, CustomConstruction } from '../../types/building';
import { daylightApiService } from '../DaylightApiService';
import { EnergyApiService } from '../EnergyApiService';
import { embodiedCarbonOfBuilding, resolveEnergyConstructions, type EPSMConstructionOptions } from '../EPSMService';
import { customConstructionsOf, replaceCustomConstruction } from '../CustomConstructions';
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

  it("say so when the engine doesn't support them yet", async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{"detail":"invalid"}', { status: 422 }))));
    await expect(new EnergyApiService('http://engine').runEnergyStudy(building, { constructions })).rejects.toThrow(/doesn't support custom constructions yet/);
    vi.unstubAllGlobals();
  });

  it('count in the embodied carbon with their own GWP, or as missing data without one', () => {
    const { breakdown } = embodiedCarbonOfBuilding(epsm, building, constructions);
    expect(breakdown?.wall_gwp_kgco2e).toBe(60 * 10); // 120 m² of facade, half of it window
    expect(breakdown?.elementsWithoutData).toEqual(['floor', 'roof', 'window']);
  });

  it('are listed once per name, and an edit reaches every building that uses it and makes its energy result out of date', () => {
    const edited = { ...wall, uValue: 0.2 };
    const other = { ...building, id: 'b', wall_construction: 'Brick' };
    const [changed, same] = replaceCustomConstruction([building, other], 'wall', 'Straw', edited);
    expect(changed.wall_construction).toEqual(edited);
    expect(same).toBe(other);
    expect(createEnergyInputFingerprint(changed, [changed])).not.toBe(createEnergyInputFingerprint(building, [building]));
    expect(customConstructionsOf([changed, building])).toEqual({ wall: [edited], floor: [], roof: [], window: [window] });
  });
});
