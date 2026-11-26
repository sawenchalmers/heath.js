// Turning what's open into a session (a snapshot), and a session back into what heath.js opens.
import type { BuildingModel } from '../types/building';
import type { DesignExplorationGraph, DesignNode } from '../types/designExploration';
import { cloneBuildingModel } from '../utils/buildingModel';
import { planToScene, sceneToPlan, sceneToZUp, zUpToScene } from '../utils/planCoordinates';
import {
  SESSION_BUILDING_SETTINGS, SESSION_FORMAT, SESSION_VERSION,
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

/** A session's building as heath.js's model; settings it doesn't have take `defaults`. */
export const sessionToBuilding = (building: SessionBuilding, defaults: Partial<BuildingModel>): BuildingModel =>
  cloneBuildingModel({ ...defaults, ...building, points: building.points.map(planToScene), createdAt: new Date() } as BuildingModel);

/** What a node's run had and how it ran, or its earlier record if it hasn't run since it was opened from a snapshot. */
const runOf = (node: DesignNode, appVersion: string): SessionRun | undefined => {
  const daylight = node.daylightRun && node.daylightRun.status !== 'idle' ? node.daylightRun : undefined;
  const energy = node.energyRun && node.energyRun.status !== 'idle' ? node.energyRun : undefined;
  if (!daylight && !energy) return node.previousRun;
  const result = Object.values(node.daylightResultsByBuildingId ?? {})[0];
  return {
    ranAt: daylight?.updatedAt ?? node.timestamp.toISOString(),
    ...(daylight ? { daylight: {
      status: daylight.status,
      ...(result?.quality ? { quality: result.quality } : {}),
      ...(result?.sensorGrid ? { sensorGrid: { x_dim: result.sensorGrid.x_dim, y_dim: result.sensorGrid.y_dim, offset: result.sensorGrid.offset } } : {}),
      ...(result?.daLux !== undefined ? { daLux: result.daLux } : {}),
      ...(result?.sdaTargetPct !== undefined ? { sdaTargetPct: result.sdaTargetPct } : {}),
    } } : {}),
    ...(energy ? { energy: { status: energy.status, ...(energy.buildingId ? { buildingId: energy.buildingId } : {}) } } : {}),
    // A run in this tab ran with the heath.js that's open now.
    app: { version: appVersion },
  };
};

/**
 * What's open, as a session: every design option, and the current scene as a draft after the current option when it
 * differs from it. No results; each option's run record says what it had.
 */
export const writeSession = ({ graph, sceneBuildings, view, appVersion, now = new Date() }: {
  graph: DesignExplorationGraph; sceneBuildings: readonly BuildingModel[]; view?: SceneView | null; appVersion: string; now?: Date;
}): HeathSession => {
  const nodes: SessionNode[] = graph.nodes.map(node => {
    const run = runOf(node, appVersion);
    return {
      id: node.id, name: node.name, createdAt: new Date(node.timestamp).toISOString(), parentId: node.parentId ?? null,
      buildings: node.buildings.map(buildingToSession), ...(run ? { run } : {}),
    };
  });
  let currentNodeId = graph.currentNodeId ?? nodes[nodes.length - 1]?.id;
  const current = nodes.find(node => node.id === currentNodeId);
  const scene = sceneBuildings.map(buildingToSession);
  if (!current || JSON.stringify(scene) !== JSON.stringify(current.buildings)) {
    const draft: SessionNode = { id: `draft-${currentNodeId ?? 'start'}`, draft: true, parentId: current ? current.id : null, buildings: scene };
    nodes.push(draft);
    currentNodeId = draft.id;
  }
  return {
    format: SESSION_FORMAT, version: SESSION_VERSION, savedAt: now.toISOString(),
    app: { name: 'heath.js', version: appVersion },
    history: { currentNodeId: currentNodeId!, nodes },
    ...(view ? { view: { camera: { type: view.type, position: sceneToZUp(view.position), target: sceneToZUp(view.target) } } } : {}),
  };
};

/** What heath.js opens from a session: the design history, the buildings to show, and where the camera was. */
export interface OpenedSession { graph: DesignExplorationGraph; sceneBuildings: BuildingModel[]; view?: SceneView }

/**
 * A (read and checked) session as heath.js's design history and scene. The current draft's buildings become the scene,
 * with its option as the current one; options keep their run records, not results. Until drafts can be shown (#125),
 * drafts other than the current one aren't opened.
 */
export const openSession = (session: HeathSession, defaults: Partial<BuildingModel>): OpenedSession => {
  const all = session.history.nodes;
  const current = all.find(node => node.id === session.history.currentNodeId)!;
  const options = all.filter(node => !node.draft);
  const toNode = (node: SessionNode): DesignNode => ({
    id: node.id, name: node.name ?? 'Design option', timestamp: new Date(node.createdAt ?? session.savedAt),
    buildings: node.buildings.map(b => sessionToBuilding(b, defaults)),
    metrics: { globalWarmingPotential: 0, spatialDaylightAutonomy: 0 },
    ...(node.parentId ? { parentId: node.parentId } : {}),
    ...(node.run ? { previousRun: node.run } : {}),
  });
  const nodes = options.map(toNode);
  let currentNodeId = current.draft ? current.parentId : current.id;
  if (!currentNodeId || !nodes.some(node => node.id === currentNodeId)) {
    // Only a draft with no option before it: start the history with an empty baseline, as heath.js does.
    nodes.unshift({ id: 'baseline', name: 'Baseline', timestamp: new Date(session.savedAt), buildings: [], metrics: { globalWarmingPotential: 0, spatialDaylightAutonomy: 0 } });
    currentNodeId = 'baseline';
  }
  const camera = session.view?.camera;
  return {
    graph: { nodes, edges: nodes.filter(n => n.parentId).map(n => ({ from: n.parentId!, to: n.id })), currentNodeId },
    sceneBuildings: current.buildings.map(b => sessionToBuilding(b, defaults)),
    ...(camera ? { view: { type: camera.type, position: zUpToScene(camera.position), target: zUpToScene(camera.target) } } : {}),
  };
};
