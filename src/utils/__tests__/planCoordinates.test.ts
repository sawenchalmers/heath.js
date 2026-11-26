import { describe, expect, it } from 'vitest';
import { planToScene, sceneToPlan, sceneToZUp, zUpToScene } from '../planCoordinates';
import { daylightApiService } from '../../services/DaylightApiService';
import type { BuildingModel } from '../../types/building';

describe('plan coordinates', () => {
  it('round-trips points and positions between the scene and plan', () => {
    expect(sceneToPlan(planToScene({ x: 3, y: -7 }))).toEqual({ x: 3, y: -7 });
    expect(planToScene({ x: 3, y: -7 })).toEqual({ x: 3, y: 0, z: -7 });
    expect(zUpToScene(sceneToZUp([1, 2, 3]))).toEqual([1, 2, 3]);
    expect(sceneToZUp([1, 2, 3])).toEqual([1, 3, 2]); // the scene's height (y) becomes z
  });

  it('agrees with the engine requests, so a file and the engine call the same wall north', () => {
    // A building whose north side (largest plan y) is at scene z = 8.
    const points = [{ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, { x: 10, y: 0, z: 8 }, { x: 0, y: 0, z: 8 }];
    const building = { id: 'b', points, floors: 1, floorHeight: 3, createdAt: new Date(), footprintArea: 80,
      metrics: { footprintArea: 80, grossFloorArea: 80, perimeter: 36, totalHeight: 3 } } as BuildingModel;
    const engine = daylightApiService.buildRequestFromBuilding(building).room.footprint_coordinates;
    const plan = points.map(sceneToPlan);
    const northEngine = Math.max(...engine.map(([, y]) => y));
    const northPlan = Math.max(...plan.map(p => p.y));
    expect(northPlan).toBe(northEngine);
  });
});
