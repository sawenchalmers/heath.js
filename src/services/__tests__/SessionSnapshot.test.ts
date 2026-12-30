import { describe, expect, it } from 'vitest';
import { createHistorySwap, importedBuildings, modelDiffers, openSession, writeSession } from '../SessionSnapshot';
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
  daylightRun: { status: 'complete', updatedAt: '2026-12-08T14:01:00Z', settings: { quality: 'final', sensorGrid: { x_dim: 0.5, y_dim: 0.5, offset: 0.75 }, daLux: 300, sdaTargetPct: 50 } },
  energyRun: { status: 'complete', buildingId: 'a' },
  // Results carried over from an earlier run, as new nodes have: they must not be taken for this run's settings.
  daylightResultsByBuildingId: { gone: { quality: 'preview' } as DaylightRunSummary },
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
  it("keeps the project's custom constructions, used or not, and takes them from the buildings in a file without the list", () => {
    const straw = { name: 'Straw', uValue: 0.12, thicknessMm: 450, thermalMass: 'light' as const };
    const constructions = { wall: [{ ...straw, uValue: 0.2 }], floor: [], roof: [], window: [{ name: 'Glass', uValue: 0.7, gValue: 0.5 }] };
    const scene = [{ ...building('a', 0), wall_construction: straw }];
    const session = writeSession({ graph: { ...graph, constructions }, sceneBuildings: scene, appVersion: '0.4.0' });
    const opened = openSession(readSession(session), defaults);
    expect(opened.graph.constructions).toEqual(constructions);
    expect(opened.sceneBuildings[0].wall_construction).toEqual(straw);
    expect(openSession(readSession({ ...session, constructions: undefined }), defaults).graph.constructions).toEqual({ wall: [straw], floor: [], roof: [], window: [] });
  });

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
    expect(opened.contextHidden).toBe(false);
    const hidden = writeSession({ graph, sceneBuildings: edited, contextHidden: true, appVersion: '0.4.0' });
    expect(openSession(readSession(hidden), defaults).contextHidden).toBe(true);
    const withoutShade = { ...graph, nodes: [baseline, { ...run, contextShade: false }] };
    const reopened = openSession(readSession(writeSession({ graph: withoutShade, sceneBuildings: edited, appVersion: '0.4.0' })), defaults);
    expect(reopened.graph.nodes.map(n => n.contextShade)).toEqual([undefined, false]);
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

describe('drafts of other branches', () => {
  const kept = { optionId: 'baseline', buildings: [building('a', 0, 7)], updatedAt: new Date('2026-12-08T14:30:00Z') };

  it("writes and opens every branch's draft: the scene's on the current option, the kept ones on theirs", () => {
    const edited = [building('a', 0, 6), run.buildings[1]];
    const session = readSession(writeSession({ graph: { ...graph, drafts: [kept] }, sceneBuildings: edited, appVersion: '0.3.0' }));
    expect(session.history.nodes.filter(n => n.draft).map(n => [n.parentId, n.buildings[0].floors])).toEqual([['baseline', 7], ['node_2', 6]]);
    const opened = openSession(session, defaults);
    expect(opened.sceneBuildings[0].floors).toBe(6);
    expect(opened.graph.currentNodeId).toBe('node_2');
    expect(opened.graph.drafts?.map(d => [d.optionId, d.buildings[0].floors, d.updatedAt.toISOString()]))
      .toEqual([['baseline', 7, '2026-12-08T14:30:00.000Z']]);
  });

  it("writes the current option's kept draft only while the scene has no changes of its own", () => {
    const onBaseline = { ...graph, currentNodeId: 'baseline', drafts: [kept] };
    const unchanged = readSession(writeSession({ graph: onBaseline, sceneBuildings: baseline.buildings, appVersion: '0.3.0' }));
    expect(unchanged.history.nodes.filter(n => n.draft).map(n => n.buildings[0].floors)).toEqual([7]);
    expect(unchanged.history.currentNodeId).toBe('baseline');
    const changed = readSession(writeSession({ graph: onBaseline, sceneBuildings: [building('a', 0, 9)], appVersion: '0.3.0' }));
    expect(changed.history.nodes.filter(n => n.draft).map(n => n.buildings[0].floors)).toEqual([9]);
  });
});

describe('run records and undo of opening', () => {
  it("keeps an opened option's daylight record after an energy-only rerun", () => {
    const opened = openSession(readSession(writeSession({ graph, sceneBuildings: run.buildings, appVersion: '0.3.0' })), defaults);
    const node = { ...opened.graph.nodes[1], energyRun: { status: 'complete' as const, buildingId: 'b' } };
    const session = readSession(writeSession({ graph: { ...opened.graph, nodes: [opened.graph.nodes[0], node] }, sceneBuildings: opened.sceneBuildings, appVersion: '0.3.1' }));
    expect(session.history.nodes[1].run).toMatchObject({ ranAt: '2026-12-08T14:01:00Z', daylight: { status: 'complete', quality: 'final' }, energy: { status: 'complete', buildingId: 'b' }, app: { version: '0.3.1' } });
  });

  it('swaps the open history with the stored one, so work done between undo and redo is kept', () => {
    let open: DesignExplorationGraph = { nodes: [baseline], edges: [], currentNodeId: 'baseline' };
    const service = { getGraph: () => open, setGraph: (g: DesignExplorationGraph) => { open = g; } };
    const fromFile: DesignExplorationGraph = { nodes: [run], edges: [], currentNodeId: 'node_2' };
    const swapHistory = createHistorySwap(service, fromFile);
    swapHistory(); // open the snapshot
    expect(open).toBe(fromFile);
    const withNewRun = { ...fromFile, nodes: [...fromFile.nodes, { ...run, id: 'node_3' }] };
    open = withNewRun; // a run after opening
    swapHistory(); // undo
    expect(open.currentNodeId).toBe('baseline');
    swapHistory(); // redo
    expect(open).toBe(withNewRun);
  });

  it('settles runs still on their way in the history it puts aside', () => {
    const running: DesignNode = { ...run, id: 'node_3', daylightRun: { status: 'running', stage: 'Simulating' }, energyRun: { status: 'queued', buildingId: 'a', stage: 'Sending…' } };
    let open: DesignExplorationGraph = { nodes: [baseline, run, running], edges: [], currentNodeId: 'node_3' };
    const service = { getGraph: () => open, setGraph: (g: DesignExplorationGraph) => { open = g; } };
    const swapHistory = createHistorySwap(service, { nodes: [baseline], edges: [], currentNodeId: 'baseline' });
    swapHistory(); // open the snapshot
    swapHistory(); // undo
    const [, finished, settled] = open.nodes;
    expect(finished).toBe(run); // finished runs are left as they are
    expect(settled.daylightRun).toMatchObject({ status: 'failed', error: 'Cancelled: the design history was replaced', stage: undefined });
    expect(settled.energyRun).toEqual({ status: 'idle', buildingId: 'a', stage: undefined });
  });
});

describe('importedBuildings', () => {
  const exported = { version: '2.1', buildings: [{ id: 'a', name: 'A', points: [{ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, { x: 10, y: 0, z: 8 }], floors: 3, floorHeight: 3.5,
    footprintArea: 40, totalHeight: 10.5, color: 0x6e9c9a, window_to_wall_ratio: 0.4, wall_construction: 'Default Wall', createdAt: '2026-12-01T00:00:00Z' }] };

  it('reads geometry as Export writes it, keeping known settings and dropping the rest', () => {
    const [building] = importedBuildings(exported, defaults);
    expect(building).toMatchObject({ id: 'a', name: 'A', floors: 3, color: 0x6e9c9a, wall_construction: 'Default Wall', footprintArea: 40 });
    expect(building.points[2]).toEqual({ x: 10, y: 0, z: 8 });
    expect('totalHeight' in building).toBe(false);
  });

  it('refuses what a snapshot would refuse, so everything imported can be saved and opened again', () => {
    const withChange = (change: Record<string, unknown>) => ({ buildings: [{ ...exported.buildings[0], ...change }] });
    expect(() => importedBuildings(withChange({ color: '#ff0000' }), defaults)).toThrow(/Building 1 \("A"\): "color" must be a number/);
    expect(() => importedBuildings(withChange({ floors: 250 }), defaults)).toThrow(/floors must be a whole number from 1 to 200/);
    expect(() => importedBuildings(withChange({ natural_ventilation: 'true' }), defaults)).toThrow(/"natural_ventilation" must be a boolean/);
    expect(importedBuildings(withChange({ id: 7 }), defaults)[0].id).toBe('7');
    expect(() => importedBuildings({ buildings: [] }, defaults)).toThrow(/No buildings found/);
    expect(() => importedBuildings(withChange({ points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 8 }] }), defaults))
      .toThrow(/Building 1: point 1 has no z\. Import geometry reads x, y and z/);
  });
});

describe('nameless buildings', () => {
  it('get the same name in an option and in the scene opened from it, so no draft appears', () => {
    const nameless = { ...building('a', 0), name: '' } as BuildingModel;
    const onlyOption: DesignExplorationGraph = { nodes: [{ ...baseline, buildings: [nameless] }], edges: [], currentNodeId: 'baseline' };
    const opened = openSession(readSession(writeSession({ graph: onlyOption, sceneBuildings: [nameless], appVersion: '0.3.0' })), defaults);
    expect(opened.sceneBuildings[0].name).toBe('Building 1');
    expect(opened.graph.nodes[0].buildings[0].name).toBe('Building 1');
    expect(modelDiffers(opened.sceneBuildings, opened.graph.nodes[0].buildings)).toBe(false);
  });

  it('name each nameless building once, by id, across options and drafts, skipping names already used', () => {
    const named = (id: string, x0: number, name?: string) => ({ ...building(id, x0), name } as BuildingModel);
    const option: DesignNode = { ...baseline, buildings: [named('a', 0, ''), named('b', 10, ''), named('c', 20, 'Building 1')] };
    // The scene (a draft) deleted building a: b must keep its name, not move up to a's.
    const opened = openSession(readSession(writeSession({ graph: { nodes: [option], edges: [], currentNodeId: 'baseline' },
      sceneBuildings: [option.buildings[1], option.buildings[2]], appVersion: '0.3.0' })), defaults);
    expect(opened.graph.nodes[0].buildings.map(b => b.name)).toEqual(['Building 2', 'Building 3', 'Building 1']);
    expect(opened.sceneBuildings.map(b => b.name)).toEqual(['Building 3', 'Building 1']);
  });
});
