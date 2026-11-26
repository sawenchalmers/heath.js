import { describe, expect, it } from 'vitest';
import { openSession, writeSession } from '../SessionSnapshot';
import { readSession } from '../SessionFormat';
import type { BuildingModel } from '../../types/building';
import type { DesignExplorationGraph, DesignNode } from '../../types/designExploration';
import type { DaylightRunSummary } from '../../types/daylight';
import { cloneBuildingModel } from '../../utils/buildingModel';

/** A 10 × 8 m building (scene axes) at x0, with some settings. */
const building = (id: string, x0: number, floors = 3): BuildingModel => cloneBuildingModel({
  id, name: `Building ${id}`, floors, floorHeight: 3.5, createdAt: new Date('2026-12-01'),
  points: [{ x: x0, y: 0, z: 0 }, { x: x0 + 10, y: 0, z: 0 }, { x: x0 + 10, y: 0, z: 8 }, { x: x0, y: 0, z: 8 }],
  window_to_wall_ratio: 0.45, wall_construction: 'Wall A', color: 0x6e9c9a,
} as BuildingModel);

const baseline: DesignNode = { id: 'baseline', name: 'Baseline', timestamp: new Date('2026-12-08T13:00:00Z'), buildings: [building('a', 0)], metrics: { globalWarmingPotential: 0, spatialDaylightAutonomy: 0 } };
const run: DesignNode = {
  id: 'node_2', name: 'Taller', parentId: 'baseline', timestamp: new Date('2026-12-08T14:00:00Z'),
  buildings: [building('a', 0, 5), building('b', 10, 2)], metrics: { globalWarmingPotential: 0, spatialDaylightAutonomy: 40 },
  daylightRun: { status: 'complete', updatedAt: '2026-12-08T14:01:00Z' },
  energyRun: { status: 'complete', buildingId: 'a' },
  daylightResultsByBuildingId: { a: { quality: 'final', sensorGrid: { x_dim: 0.5, y_dim: 0.5, offset: 0.75 }, daLux: 300, sdaTargetPct: 50 } as DaylightRunSummary },
};
const graph: DesignExplorationGraph = { nodes: [baseline, run], edges: [{ from: 'baseline', to: 'node_2' }], currentNodeId: 'node_2' };
const view = { type: 'perspective' as const, position: [30, 25, 40] as [number, number, number], target: [5, 0, 4] as [number, number, number] };
const defaults = { color: 0xd9d9d9, window_to_wall_ratio: 0.4 };

describe('writeSession', () => {
  it('writes a snapshot heath.js can read back: options, runs without results, plan coordinates and a Z-up camera', () => {
    const session = readSession(writeSession({ graph, sceneBuildings: run.buildings, view, appVersion: '0.3.0', now: new Date('2026-12-08T15:00:00Z') }));
    expect(session.history.nodes.map(n => n.id)).toEqual(['baseline', 'node_2']);
    expect(session.history.currentNodeId).toBe('node_2');
    expect(session.history.nodes[1].run).toEqual({
      ranAt: '2026-12-08T14:01:00Z',
      daylight: { status: 'complete', quality: 'final', sensorGrid: { x_dim: 0.5, y_dim: 0.5, offset: 0.75 }, daLux: 300, sdaTargetPct: 50 },
      energy: { status: 'complete', buildingId: 'a' }, app: { version: '0.3.0' },
    });
    expect(session.history.nodes[0].run).toBeUndefined();
    expect(session.history.nodes[1].buildings[0].points[2]).toEqual({ x: 10, y: 8 }); // scene z 8 is plan y 8
    expect(session.history.nodes[1].buildings[0]).toMatchObject({ window_to_wall_ratio: 0.45, wall_construction: 'Wall A', color: 0x6e9c9a });
    expect(session.view?.camera?.position).toEqual([30, 40, 25]); // height last
    expect(JSON.stringify(session)).not.toMatch(/"z"/);
  });

  it('adds the current scene as a draft after the current option only when it differs from it', () => {
    const edited = [building('a', 0, 6), run.buildings[1]];
    const session = readSession(writeSession({ graph, sceneBuildings: edited, appVersion: '0.3.0' }));
    const draft = session.history.nodes.find(n => n.draft)!;
    expect(draft.parentId).toBe('node_2');
    expect(session.history.currentNodeId).toBe(draft.id);
    expect(draft.buildings[0].floors).toBe(6);
  });
});

describe('openSession', () => {
  it('round-trips: the history, the scene and the camera come back, with runs as records and settings kept', () => {
    const edited = [building('a', 0, 6), run.buildings[1]];
    const opened = openSession(readSession(writeSession({ graph, sceneBuildings: edited, view, appVersion: '0.3.0' })), defaults);
    expect(opened.graph.nodes.map(n => n.id)).toEqual(['baseline', 'node_2']);
    expect(opened.graph.currentNodeId).toBe('node_2'); // the draft's option
    expect(opened.graph.edges).toEqual([{ from: 'baseline', to: 'node_2' }]);
    expect(opened.sceneBuildings.map(b => [b.id, b.floors])).toEqual([['a', 6], ['b', 2]]);
    expect(opened.sceneBuildings[0].points).toEqual(edited[0].points);
    expect(opened.sceneBuildings[0]).toMatchObject({ window_to_wall_ratio: 0.45, wall_construction: 'Wall A', footprintArea: 80 });
    expect(opened.graph.nodes[1].previousRun?.daylight?.quality).toBe('final');
    expect(opened.graph.nodes[1].daylightRun).toBeUndefined();
    expect(opened.view).toEqual(view);
  });

  it('keeps an opened option\'s run record when it is saved again without a rerun', () => {
    const opened = openSession(readSession(writeSession({ graph, sceneBuildings: run.buildings, appVersion: '0.3.0' })), defaults);
    const again = readSession(writeSession({ graph: opened.graph, sceneBuildings: opened.sceneBuildings, appVersion: '0.3.1' }));
    expect(again.history.nodes[1].run?.app?.version).toBe('0.3.0');
    expect(again.history.nodes.some(n => n.draft)).toBe(false);
  });

  it('gives settings a snapshot leaves out the defaults, and starts from a baseline if there is only a draft', () => {
    const session = readSession({
      format: 'heath-session', version: 1, savedAt: '2026-12-08T15:00:00Z', app: { name: 'heath.js', version: '0.3.0' },
      history: { currentNodeId: 'd', nodes: [{ id: 'd', draft: true, parentId: null, buildings: [
        { id: 'x', points: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 }], floors: 1, floorHeight: 3 }] }] },
    });
    const opened = openSession(session, defaults);
    expect(opened.graph.nodes.map(n => n.id)).toEqual(['baseline']);
    expect(opened.graph.currentNodeId).toBe('baseline');
    expect(opened.sceneBuildings[0]).toMatchObject({ color: 0xd9d9d9, window_to_wall_ratio: 0.4 });
  });
});
