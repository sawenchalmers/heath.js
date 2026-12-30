// Turning what's open into a session (a snapshot), and a session back into what heath.js opens.
import type { BuildingModel } from '../types/building';
import type { DesignDraft, DesignExplorationGraph, DesignNode } from '../types/designExploration';
import { asLoadedBuilding, cloneBuildingModel } from '../utils/buildingModel';
import type { Point3D } from '../types/building';
import { NO_CUSTOM_CONSTRUCTIONS, withConstructionsOf } from './CustomConstructions';
import { planToScene, sceneToPlan, sceneToZUp, zUpToScene } from '../utils/planCoordinates';
import {
  readBuilding, SESSION_BUILDING_SETTINGS, SESSION_FORMAT, SESSION_VERSION,
  type HeathSession, type SessionBuilding, type SessionNode, type SessionRun,
} from './SessionFormat';

/** Where the camera is, in the scene's axes, as heath.js keeps it. */
export interface SceneView { type: 'perspective' | 'orthographic'; position: [number, number, number]; target: [number, number, number] }

/** A building as a session stores it: its outline in plan, its floors and its settings. */
export const buildingToSession = (building: BuildingModel): SessionBuilding => {
  const out: SessionBuilding = { id: building.id, points: building.points.map(sceneToPlan), floors: building.floors, floorHeight: building.floorHeight };
  if (building.name) out.name = building.name;
  for (const key of SESSION_BUILDING_SETTINGS) {
    const value = building[key];
    if (value !== undefined && value !== null) (out as unknown as Record<string, unknown>)[key] = value;
  }
  return out;
};


/**
 * Whether two sets of buildings differ as a model: outlines, floors, heights, the building panel's settings and names.
 * Anything a snapshot doesn't store (meshes, the time it was created) doesn't count, nor what the scene fills in and
 * tidies when it loads a building (see asLoadedBuilding), so an option and the scene it was loaded into never differ.
 */
export const modelDiffers = (a: readonly BuildingModel[], b: readonly BuildingModel[]) =>
  JSON.stringify(a.map(asLoadedBuilding).map(buildingToSession)) !== JSON.stringify(b.map(asLoadedBuilding).map(buildingToSession));

/** A session's building as heath.js's model; settings it doesn't have take `defaults`. */
export const sessionToBuilding = (building: SessionBuilding, defaults: Partial<BuildingModel>): BuildingModel =>
  cloneBuildingModel({ ...defaults, ...building, points: building.points.map(planToScene), createdAt: new Date() } as BuildingModel);

/**
 * What a node's run had and how it ran. each study comes from this tab's run if it ran here, otherwise from the
 * earlier record of an option opened from a snapshot, so an energy-only rerun keeps the earlier daylight record;
 * the settings come from the run itself, never from results carried over from another run.
 */
const runOf = (node: DesignNode, appVersion: string): SessionRun | undefined => {
  const daylight = node.daylightRun && node.daylightRun.status !== 'idle' ? node.daylightRun : undefined;
  const energy = node.energyRun && node.energyRun.status !== 'idle' ? node.energyRun : undefined;
  const earlier = node.previousRun;
  if (!daylight && !energy) return earlier;
  const settings = daylight?.settings;
  const daylightPart: SessionRun['daylight'] = daylight ? {
    status: daylight.status,
    ...(settings?.quality ? { quality: settings.quality } : {}),
    ...(settings?.sensorGrid ? { sensorGrid: { x_dim: settings.sensorGrid.x_dim, y_dim: settings.sensorGrid.y_dim, offset: settings.sensorGrid.offset } } : {}),
    ...(settings?.daLux !== undefined ? { daLux: settings.daLux } : {}),
    ...(settings?.sdaTargetPct !== undefined ? { sdaTargetPct: settings.sdaTargetPct } : {}),
  } : earlier?.daylight;
  const energyPart: SessionRun['energy'] = energy
    ? { status: energy.status, ...(energy.buildingId ? { buildingId: energy.buildingId } : {}) }
    : earlier?.energy;
  return {
    ranAt: daylight?.updatedAt ?? earlier?.ranAt ?? new Date(node.timestamp).toISOString(),
    ...(daylightPart ? { daylight: daylightPart } : {}),
    ...(energyPart ? { energy: energyPart } : {}),
    // A run in this tab ran with the heath.js that's open now. When one study reran here and the other comes from the
    // earlier record, the record takes this version too: one version per run record.
    app: { version: daylight || energy ? appVersion : earlier?.app?.version ?? appVersion },
  };
};

/**
 * A design history with its unfinished runs settled, for when it's put aside (by opening a snapshot, or its undo or
 * redo): runs still on their way are stopped then, so a daylight study becomes failed ("Cancelled: the design history
 * was replaced") and an energy study idle again.
 */
export const settleUnfinishedRuns = (graph: DesignExplorationGraph): DesignExplorationGraph => {
  const unfinished = (status?: string) => status === 'queued' || status === 'running';
  if (!graph.nodes.some(node => unfinished(node.daylightRun?.status) || unfinished(node.energyRun?.status))) return graph;
  return {
    ...graph,
    nodes: graph.nodes.map(node => !unfinished(node.daylightRun?.status) && !unfinished(node.energyRun?.status) ? node : {
      ...node,
      ...(node.daylightRun && unfinished(node.daylightRun.status)
        ? { daylightRun: { ...node.daylightRun, status: 'failed' as const, stage: undefined, error: 'Cancelled: the design history was replaced' } } : {}),
      ...(node.energyRun && unfinished(node.energyRun.status)
        ? { energyRun: { ...node.energyRun, status: 'idle' as const, stage: undefined } } : {}),
    }),
  };
};

/**
 * An undo-step side effect that swaps the open design history with `graph`: each call puts the
 * stored history in and keeps the one that was open, so work done between undo and redo isn't lost.
 * The history put aside has its unfinished runs settled; the caller stops those runs.
 */
export const createHistorySwap = (
  service: { getGraph: () => DesignExplorationGraph; setGraph: (graph: DesignExplorationGraph) => void },
  graph: DesignExplorationGraph,
) => {
  let stored = graph;
  return () => {
    const open = service.getGraph();
    service.setGraph(stored);
    stored = settleUnfinishedRuns(open);
  };
};

/**
 * What's open, as a session: every design option, the current scene as a draft after the current option when it
 * differs from it, and the other branches' drafts. No results; each option's run record says what it had.
 */
export const writeSession = ({ graph, sceneBuildings, view, contextHidden = false, appVersion, now = new Date() }: {
  graph: DesignExplorationGraph; sceneBuildings: readonly BuildingModel[]; view?: SceneView | null; contextHidden?: boolean; appVersion: string; now?: Date;
}): HeathSession => {
  const nodes: SessionNode[] = graph.nodes.map(node => {
    const run = runOf(node, appVersion);
    return {
      id: node.id, name: node.name, createdAt: new Date(node.timestamp).toISOString(), parentId: node.parentId ?? null,
      buildings: node.buildings.map(buildingToSession),
      contextShade: node.contextShade,
      run,
    };
  });
  let currentNodeId = graph.currentNodeId ?? nodes[nodes.length - 1]?.id;
  const current = graph.nodes.find(node => node.id === currentNodeId);
  const liveDraft = !current || modelDiffers(sceneBuildings, current.buildings);
  // The other branches' drafts (#125). The current option's kept draft is left out when the scene has changes of its
  // own: leaving the branch would replace it with them (one draft per option).
  for (const draft of graph.drafts ?? []) {
    if (liveDraft && draft.optionId === current?.id) continue;
    if (!graph.nodes.some(node => node.id === draft.optionId)) continue;
    nodes.push({ id: `draft-${draft.optionId}`, draft: true, parentId: draft.optionId, createdAt: draft.updatedAt.toISOString(),
      buildings: draft.buildings.map(buildingToSession) });
  }
  if (liveDraft) {
    const draft: SessionNode = { id: `draft-${currentNodeId ?? 'start'}`, draft: true, parentId: current ? current.id : null, buildings: sceneBuildings.map(buildingToSession) };
    nodes.push(draft);
    currentNodeId = draft.id;
  }
  return {
    format: SESSION_FORMAT, version: SESSION_VERSION, savedAt: now.toISOString(),
    app: { name: 'heath.js', version: appVersion },
    ...(graph.constructions ? { constructions: graph.constructions } : {}),
    history: { currentNodeId: currentNodeId!, nodes },
    ...(view || contextHidden ? { view: {
      ...(view ? { camera: { type: view.type, position: sceneToZUp(view.position), target: sceneToZUp(view.target) } } : {}),
      ...(contextHidden ? { contextHidden } : {}),
    } } : {}),
  };
};

/** What heath.js opens from a session. */
export interface OpenedSession { graph: DesignExplorationGraph; sceneBuildings: BuildingModel[]; view?: SceneView; contextHidden: boolean }

/**
 * A (read and checked) session as heath.js's design history and scene. The current draft's buildings become the scene,
 * with its option as the current one; the other drafts are kept on their options (#125). Options keep their run
 * records, not results.
 */
export const openSession = (session: HeathSession, defaults: Partial<BuildingModel>): OpenedSession => {
  const all = session.history.nodes;
  const current = all.find(node => node.id === session.history.currentNodeId)!;
  const options = all.filter(node => !node.draft);
  /**
   * A name for each building without one ("Building 1", ...), the same for its id in every option and draft, so an
   * option and the scene opened from it name it the same (the scene would otherwise make up a name of its own). Numbered
   * in order of first appearance, skipping names other buildings already have.
   */
  const namesForNameless = new Map<string, string>();
  const usedNames = new Set(all.flatMap(node => node.buildings.map(b => b.name).filter((name): name is string => Boolean(name))));
  let nextNumber = 1;
  for (const b of all.flatMap(node => node.buildings)) {
    if (b.name || namesForNameless.has(b.id)) continue;
    while (usedNames.has(`Building ${nextNumber}`)) nextNumber += 1;
    namesForNameless.set(b.id, `Building ${nextNumber}`);
    usedNames.add(`Building ${nextNumber}`);
  }
  /** A node's buildings as heath.js's models, nameless ones named as above. */
  const toBuildings = (buildings: SessionBuilding[]) =>
    buildings.map(b => sessionToBuilding(b.name ? b : { ...b, name: namesForNameless.get(b.id) }, defaults));
  const toNode = (node: SessionNode): DesignNode => ({
    id: node.id, name: node.name ?? 'Design option', timestamp: new Date(node.createdAt ?? session.savedAt),
    buildings: toBuildings(node.buildings),
    metrics: { spatialDaylightAutonomy: 0 },
    ...(node.parentId ? { parentId: node.parentId } : {}),
    contextShade: node.contextShade,
    ...(node.run ? { previousRun: node.run } : {}),
  });
  const nodes = options.map(toNode);
  let currentNodeId = current.draft ? current.parentId : current.id;
  if (!currentNodeId || !nodes.some(node => node.id === currentNodeId)) {
    // Only a draft with no option before it: start the history with an empty baseline, as heath.js does.
    // Under an id no option uses.
    let id = 'baseline';
    for (let k = 2; nodes.some(node => node.id === id); k++) id = `baseline-${k}`;
    nodes.unshift({ id, name: 'Baseline', timestamp: new Date(session.savedAt), buildings: [], metrics: { spatialDaylightAutonomy: 0 } });
    currentNodeId = id;
  }
  const drafts: DesignDraft[] = all
    .filter(node => node.draft && node !== current && node.parentId && nodes.some(option => option.id === node.parentId))
    .map(node => ({ optionId: node.parentId!, buildings: toBuildings(node.buildings), updatedAt: new Date(node.createdAt ?? session.savedAt) }));
  const camera = session.view?.camera;
  const sceneBuildings = toBuildings(current.buildings);
  // A file from before the list has its custom constructions only on its buildings; the scene's versions come first.
  const constructions = session.constructions
    ?? withConstructionsOf(NO_CUSTOM_CONSTRUCTIONS, [...sceneBuildings, ...[...nodes, ...drafts].reverse().flatMap(node => node.buildings)]);
  return {
    graph: { nodes, edges: nodes.filter(n => n.parentId).map(n => ({ from: n.parentId!, to: n.id })), currentNodeId, drafts, constructions },
    sceneBuildings,
    contextHidden: session.view?.contextHidden ?? false,
    ...(camera ? { view: { type: camera.type, position: zUpToScene(camera.position), target: zUpToScene(camera.target) } } : {}),
  };
};

/**
 * The buildings of a geometry file or a dev preset (scene coordinates, Import's format), checked like a snapshot's, so
 * everything heath.js holds can be saved and opened again. Throws with the building and the reason if one is invalid.
 * Missing ids get one, missing floors and heights the old defaults (3 floors, 3.5 m).
 */
export const importedBuildings = (config: unknown, defaults: Partial<BuildingModel>): BuildingModel[] => {
  const data: unknown[] = Array.isArray(config) ? config
    : config && typeof config === 'object' && Array.isArray((config as { buildings?: unknown }).buildings) ? (config as { buildings: unknown[] }).buildings : [];
  if (!data.length) throw new Error('No buildings found in this file.');
  return data.map((raw, index) => {
    if (!raw || typeof raw !== 'object') throw new Error(`Building ${index + 1}: not a building.`);
    const item = raw as Record<string, unknown>;
    if (!Array.isArray(item.points)) throw new Error(`Building ${index + 1}: missing its outline.`);
    const flat = (item.points as unknown[]).findIndex(p => p && typeof p === 'object' && !('z' in p));
    if (flat >= 0) {
      throw new Error(`Building ${index + 1}: point ${flat + 1} has no z. Import geometry reads x, y and z as Export geometry writes them, `
        + 'with y as height; an outline in plan (x and y only) belongs in a snapshot.');
    }
    const settings = Object.fromEntries(SESSION_BUILDING_SETTINGS.filter(key => item[key] !== undefined && item[key] !== null).map(key => [key, item[key]]));
    const candidate = {
      id: item.id === undefined || item.id === null || item.id === '' ? `imported_${Date.now()}_${index}` : String(item.id),
      name: item.name ?? `Imported Building ${index + 1}`,
      points: (item.points as unknown[]).map(p => (p && typeof p === 'object' ? sceneToPlan(p as Point3D) : p)),
      floors: item.floors ?? 3, floorHeight: item.floorHeight ?? 3.5, ...settings,
    };
    const where = `Building ${index + 1}${typeof item.name === 'string' && item.name ? ` ("${item.name}")` : ''}`;
    return sessionToBuilding(readBuilding(candidate, where), defaults);
  });
};

