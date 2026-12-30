// heath.js's session format (shown to users as a "snapshot", `.heath.json`) and its one validating reader.
import type { Construction, ConstructionElement } from '../types/building';
import { CONSTRUCTION_ELEMENTS, readCustomConstruction, type CustomConstructionLists } from './CustomConstructions';
import { validateFootprint } from '../utils/buildingMetrics';
// Plan points and their conversion live in one place.
import { planToScene, type PlanXY } from '../utils/planCoordinates';

export type { PlanXY };

/**
 * The session format, version 2. A session is everything open in heath.js that's needed to carry on later: the design
 * history's options and the current scene (as a draft node), every building setting, and the camera. No results.
 *
 * COORDINATES, as in Rhino: outlines are in plan, X and Y, in metres (no height per point; a building's height
 * is its floors × floor height). The camera is in X, Y and Z, with Z up. heath.js converts to and from its scene's own
 * axes when it reads and writes a session, the same way it does for the engine (plan x, y = scene x, z).
 *
 * NOT IN IT YET, to be added by the issues that create them, each as a new format version with an upgrade:
 * - the sun's date and time (`view.sun`): heath.js #77
 * - the site, location and weather file (`site`, and the weather in each node's `run`): heath.js #78
 * - the engine's version (`run.engine.version`): heath-engine #5
 */
/*
 * VERSIONS. Any change to what a file holds bumps SESSION_VERSION by one. Each change then deliberately either keeps
 * the previous version openable (an upgrade in UPGRADES, a fixture of the previous version kept in
 * src/services/__tests__/fixtures, and a test that it still opens) or drops it (older files are refused with a clear
 * message). Before heath.js 1.0 there is no promise: old versions may be dropped. From 1.0, files keep opening at least
 * for the course they were made in and until the next major version. An upgrade keeps a file's meaning; where it can't,
 * it says what it dropped, or refuses.
 *
 * 1 (heath.js 0.2.17): the first version.
 * 2 (heath.js 0.4.0): a building's construction can be a custom one, with its properties, instead of a name,
 *   and the project has a list of them (#110).
 */
export const SESSION_FORMAT = 'heath-session';
export const SESSION_VERSION = 2;

/** Limits, so a malformed or huge file can't freeze the browser. */
// A limit on all points, and on coordinates, so a crafted file can't freeze the overlap checks.
export const SESSION_LIMITS = { nodes: 1000, buildingsPerNode: 500, pointsPerOutline: 1000, points: 100_000, constructionsPerElement: 1000, coordinate: 1_000_000 } as const;

/** One building: its shape, and any of the building panel's settings (the rest take heath.js's defaults). */
export interface SessionBuilding {
  id: string;
  name?: string;
  points: PlanXY[];
  floors: number;
  floorHeight: number;
  description?: string;
  color?: number;
  window_to_wall_ratio?: number;
  window_overhang?: boolean;
  window_overhang_depth?: number;
  wall_construction?: Construction;
  floor_construction?: Construction;
  roof_construction?: Construction;
  window_construction?: Construction;
  structural_system?: string;
  building_program?: string;
  hvac_system?: string;
  natural_ventilation?: boolean;
}

export type SessionRunStatus = 'idle' | 'queued' | 'running' | 'complete' | 'failed';

/** What a node's run had and how it ran (no results): enough to say it needs a rerun, and to rerun it the same way. */
export interface SessionRun {
  ranAt: string;
  daylight?: {
    status: SessionRunStatus;
    quality?: 'final' | 'preview';
    sensorGrid?: { x_dim: number; y_dim: number; offset: number };
    daLux?: number;
    sdaTargetPct?: number;
  };
  energy?: { status: SessionRunStatus; buildingId?: string };
  app?: { version: string };
}

/** A design option, or a draft: the current state of one branch, when it differs from the option at its tip. */
export interface SessionNode {
  id: string;
  /** A draft: a leaf (never a parent), no name and no run; at most one per option, any number in all. */
  draft?: true;
  name?: string;
  createdAt?: string;
  parentId: string | null;
  buildings: SessionBuilding[];
  /** Whether context buildings shade this option's daylight study; if this field is missing, they are included. */
  contextShade?: boolean;
  run?: SessionRun;
}

/** A whole session, as written to a `.heath.json` file. */
export interface HeathSession {
  format: typeof SESSION_FORMAT;
  version: typeof SESSION_VERSION;
  savedAt: string;
  app: { name: 'heath.js'; version: string };
  /** The project's custom constructions, whether used or not; without it, they come from the buildings. */
  constructions?: CustomConstructionLists;
  history: { currentNodeId: string; nodes: SessionNode[] };
  view?: {
    /** The camera's position and target in X, Y and Z, with Z up. */
    camera?: { type: 'perspective' | 'orthographic'; position: [number, number, number]; target: [number, number, number] };
    /** Whether the context buildings are hidden; shown if missing. */
    contextHidden?: boolean;
  };
}

/** Why a session couldn't be read; `message` says what's wrong and where, for the person opening the file. */
export class SessionFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SessionFormatError';
  }
}

/** Upgrades from each older version to the next. */
const UPGRADES: Record<number, (session: Record<string, unknown>) => Record<string, unknown>> = {
  // Version 2 only adds a choice, so a version 1 file is already valid.
  1: session => ({ ...session, version: 2 }),
};

const SETTING_TYPES: Record<string, 'string' | 'number' | 'boolean' | 'construction'> = {
  description: 'string', color: 'number', window_to_wall_ratio: 'number', window_overhang: 'boolean',
  window_overhang_depth: 'number', wall_construction: 'construction', floor_construction: 'construction', roof_construction: 'construction',
  window_construction: 'construction', structural_system: 'string', building_program: 'string', hvac_system: 'string',
  natural_ventilation: 'boolean',
};
const STATUSES = ['idle', 'queued', 'running', 'complete', 'failed'];

/** The building settings a session can hold, besides the shape. */
export const SESSION_BUILDING_SETTINGS = Object.keys(SETTING_TYPES) as Array<Exclude<keyof SessionBuilding, 'id' | 'name' | 'points' | 'floors' | 'floorHeight'>>;

/** Whether a value is a plain object. */
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
/** Whether a value is a finite number. */
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
/** Whether a value is an ISO date string a Date can read. */
// An ISO date and time, as the schema's date-time asks for, not anything Date.parse accepts.
const isDate = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(value) && !Number.isNaN(Date.parse(value));
/** Whether a number is within the coordinate limit. */
const inRange = (value: number) => Math.abs(value) <= SESSION_LIMITS.coordinate;

/** Throw a SessionFormatError saying `where` and `what`. */
const fail = (where: string, what: string): never => { throw new SessionFormatError(where ? `${where}: ${what}` : what); };

/** Check a building's construction: a name, or a custom one with its properties. */
const readConstruction = (key: string, value: unknown, where: string): Construction => {
  if (typeof value === 'string') return value;
  try {
    return readCustomConstruction(key.replace('_construction', '') as ConstructionElement, value);
  } catch (error) {
    return fail(where, `"${key}": ${(error as Error).message}`);
  }
};

/** Check the project's list of custom constructions and return a clean copy. */
const readConstructionLists = (raw: unknown): CustomConstructionLists => {
  const where = 'The project\'s constructions';
  if (!isObject(raw)) return fail(where, 'not a list per element.');
  const unknown = Object.keys(raw).find(key => !(CONSTRUCTION_ELEMENTS as readonly string[]).includes(key));
  if (unknown !== undefined) fail(where, `unknown element "${unknown}".`);
  const listOf = (element: ConstructionElement) => {
    const list = raw[element] ?? [];
    if (!Array.isArray(list) || list.length > SESSION_LIMITS.constructionsPerElement) return fail(where, `"${element}" must be a list of at most ${SESSION_LIMITS.constructionsPerElement}.`);
    const names = new Set<string>();
    return list.map((item, index) => {
      try {
        const construction = readCustomConstruction(element, item);
        if (names.has(construction.name)) throw new Error(`The name "${construction.name}" is used twice.`);
        names.add(construction.name);
        return construction;
      } catch (error) {
        return fail(where, `${element} ${index + 1}: ${(error as Error).message}`);
      }
    });
  };
  return { wall: listOf('wall'), floor: listOf('floor'), roof: listOf('roof'), window: listOf('window') };
};

/**
 * Check a building's fields and return a clean copy, with only known settings. exported, so imported geometry
 * passes the same checks and every building heath.js holds can be saved and opened again.
 */
export const readBuilding = (raw: unknown, where: string): SessionBuilding => {
  if (!isObject(raw)) fail(where, 'not a building.');
  const b = raw as Record<string, unknown>;
  if (typeof b.id !== 'string' || !b.id) fail(where, 'missing its id.');
  if (b.name !== undefined && typeof b.name !== 'string') fail(where, 'its name must be text.');
  if (!Array.isArray(b.points) || b.points.length < 3) fail(where, 'its outline needs at least three points.');
  const points = b.points as unknown[];
  if (points.length > SESSION_LIMITS.pointsPerOutline) fail(where, `its outline has more than ${SESSION_LIMITS.pointsPerOutline} points.`);
  // Points are in plan (x, y); a z would mean a height per point, which heath.js doesn't have.
  const outline = points.map((p, k) => {
    if (!isObject(p) || !isFiniteNumber(p.x) || !isFiniteNumber(p.y)) fail(where, `point ${k + 1} needs numbers for x and y (in plan, in metres).`);
    if ((p as Record<string, unknown>).z !== undefined) fail(where, `point ${k + 1} has a z; outlines are in plan (x and y only), and a building's height comes from its floors.`);
    // Only x and y, as the schema says, and within the coordinate limit.
    const extra = Object.keys(p as object).find(key => key !== 'x' && key !== 'y');
    if (extra !== undefined) fail(where, `point ${k + 1} has an unknown field "${extra}"; a point has only x and y.`);
    if (!inRange((p as PlanXY).x) || !inRange((p as PlanXY).y)) fail(where, `point ${k + 1} is more than ${SESSION_LIMITS.coordinate / 1000} km from the origin.`);
    return { x: (p as PlanXY).x, y: (p as PlanXY).y };
  });
  if (!Number.isInteger(b.floors) || (b.floors as number) < 1 || (b.floors as number) > 200) fail(where, 'floors must be a whole number from 1 to 200.');
  if (!isFiniteNumber(b.floorHeight) || b.floorHeight <= 0 || b.floorHeight > 20) fail(where, 'the floor height must be more than 0 and at most 20 m.');
  const building: SessionBuilding = { id: b.id as string, points: outline, floors: b.floors as number, floorHeight: b.floorHeight as number };
  if (b.name !== undefined) building.name = b.name as string;
  for (const [key, value] of Object.entries(b)) {
    if (['id', 'name', 'points', 'floors', 'floorHeight'].includes(key)) continue;
    // Own keys only, so names like "constructor" are simply unknown settings.
    const type = Object.prototype.hasOwnProperty.call(SETTING_TYPES, key) ? SETTING_TYPES[key] : undefined;
    if (!type) fail(where, `unknown setting "${key}".`);
    if (type === 'construction') {
      (building as unknown as Record<string, unknown>)[key] = readConstruction(key, value, where);
      continue;
    }
    if (typeof value !== type || (type === 'number' && !Number.isFinite(value))) fail(where, `"${key}" must be a ${type}.`);
    (building as unknown as Record<string, unknown>)[key] = value;
  }
  if (building.window_to_wall_ratio !== undefined && (building.window_to_wall_ratio < 0 || building.window_to_wall_ratio > 1)) fail(where, 'the window-to-wall ratio must be between 0 and 1.');
  if (building.window_overhang_depth !== undefined && building.window_overhang_depth < 0) fail(where, 'the overhang depth can\'t be negative.');
  if (building.color !== undefined && (!Number.isInteger(building.color) || building.color < 0 || building.color > 0xffffff)) fail(where, 'the colour must be a whole number from 0 to 16777215.');
  return building;
};

/** Check a node's run record and return a clean copy. */
const readRun = (raw: unknown, where: string): SessionRun => {
  if (!isObject(raw) || !isDate(raw.ranAt)) fail(where, 'its run needs the time it ran.');
  const r = raw as Record<string, unknown>;
  const run: SessionRun = { ranAt: r.ranAt as string };
  if (r.daylight !== undefined) {
    const d = r.daylight;
    if (!isObject(d) || !STATUSES.includes(d.status as string)) fail(where, 'its daylight run needs a known status.');
    const day = d as Record<string, unknown>;
    if (day.quality !== undefined && day.quality !== 'final' && day.quality !== 'preview') fail(where, 'the daylight quality must be "final" or "preview".');
    const grid = day.sensorGrid;
    if (grid !== undefined && (!isObject(grid) || ![grid.x_dim, grid.y_dim, grid.offset].every(v => isFiniteNumber(v) && v > 0))) fail(where, 'the sensor grid needs positive sizes and offset.');
    for (const key of ['daLux', 'sdaTargetPct'] as const) if (day[key] !== undefined && !(isFiniteNumber(day[key]) && (day[key] as number) >= 0)) fail(where, `"${key}" must be a number of at least 0.`);
    run.daylight = { status: day.status as SessionRunStatus, ...(day.quality ? { quality: day.quality as 'final' | 'preview' } : {}),
      ...(grid ? { sensorGrid: { x_dim: (grid as { x_dim: number }).x_dim, y_dim: (grid as { y_dim: number }).y_dim, offset: (grid as { offset: number }).offset } } : {}),
      ...(day.daLux !== undefined ? { daLux: day.daLux as number } : {}), ...(day.sdaTargetPct !== undefined ? { sdaTargetPct: day.sdaTargetPct as number } : {}) };
  }
  if (r.energy !== undefined) {
    const e = r.energy;
    if (!isObject(e) || !STATUSES.includes(e.status as string)) fail(where, 'its energy run needs a known status.');
    const id = (e as Record<string, unknown>).buildingId;
    if (id !== undefined && (typeof id !== 'string' || !id)) fail(where, 'the energy run\'s building id must be text, and not empty.');
    run.energy = { status: (e as { status: SessionRunStatus }).status, ...((e as { buildingId?: string }).buildingId ? { buildingId: (e as { buildingId: string }).buildingId } : {}) };
  }
  if (r.app !== undefined) {
    if (!isObject(r.app) || typeof r.app.version !== 'string') fail(where, 'its run\'s app version must be text.');
    run.app = { version: (r.app as { version: string }).version };
  }
  return run;
};

/**
 * How a node is named in messages: its name, or a draft by the name of the option it follows.
 * names, not internal ids, so people can find it.
 */
const nodeLabel = (raw: Record<string, unknown>, index: number, nameOf: (id: unknown) => string | undefined) => {
  if (raw.draft === true) {
    const parent = nameOf(raw.parentId);
    return parent ? `The draft after "${parent}"` : 'The draft';
  }
  return typeof raw.name === 'string' && raw.name ? `Design option "${raw.name}"` : `Design option ${index + 1}`;
};

/** Check one node and its buildings, and return a clean copy. */
const readNode = (raw: unknown, index: number, nameOf: (id: unknown) => string | undefined): SessionNode => {
  if (!isObject(raw)) fail(`Design option ${index + 1}`, 'not a design option.');
  const n = raw as Record<string, unknown>;
  const where = nodeLabel(n, index, nameOf);
  if (typeof n.id !== 'string' || !n.id) fail(where, 'missing its id.');
  if (n.draft !== undefined && n.draft !== true) fail(where, '"draft" can only be true.');
  if (n.name !== undefined && typeof n.name !== 'string') fail(where, 'its name must be text.');
  if (n.createdAt !== undefined && !isDate(n.createdAt)) fail(where, 'its creation time isn\'t a valid date.');
  if (n.parentId !== null && typeof n.parentId !== 'string') fail(where, 'its parent must be another option\'s id, or null.');
  if (!Array.isArray(n.buildings)) fail(where, 'missing its buildings.');
  if (n.contextShade !== undefined && typeof n.contextShade !== 'boolean') fail(where, 'contextShade must be true or false.');
  const list = n.buildings as unknown[];
  if (list.length > SESSION_LIMITS.buildingsPerNode) fail(where, `more than ${SESSION_LIMITS.buildingsPerNode} buildings.`);
  if (n.draft === true && (n.name !== undefined || n.run !== undefined)) fail(where, 'a draft has no name and no run.');
  const buildings = list.map((b, k) => readBuilding(b, `${where}, building ${k + 1}`));
  const ids = new Set<string>();
  buildings.forEach((b, k) => {
    if (ids.has(b.id)) fail(`${where}, building ${k + 1}`, `its id "${b.id}" is used twice.`);
    ids.add(b.id);
    // The footprint rules work on the scene's axes.
    const error = validateFootprint(b.points.map(planToScene), buildings.slice(0, k).map(other => other.points.map(planToScene)));
    if (error) fail(`${where}, building ${k + 1}${b.name ? ` ("${b.name}")` : ''}`, error);
  });
  const node: SessionNode = { id: n.id as string, parentId: n.parentId as string | null, buildings };
  if (n.draft === true) node.draft = true;
  if (n.name !== undefined) node.name = n.name as string;
  if (n.createdAt !== undefined) node.createdAt = n.createdAt as string;
  if (n.contextShade !== undefined) node.contextShade = n.contextShade as boolean;
  if (n.run !== undefined) node.run = readRun(n.run, where);
  return node;
};

/** Check the camera, if any, and return a clean copy. */
const readView = (raw: unknown): HeathSession['view'] => {
  if (raw === undefined) return undefined;
  if (!isObject(raw)) fail('The view', 'not a view.');
  const { camera, contextHidden } = raw as Record<string, unknown>;
  if (contextHidden !== undefined && typeof contextHidden !== 'boolean') fail('The view', 'contextHidden must be true or false.');
  const hidden = contextHidden ? { contextHidden: true } : {};
  if (camera === undefined) return hidden;
  const triple = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every(n => isFiniteNumber(n) && inRange(n));
  if (!isObject(camera) || (camera.type !== 'perspective' && camera.type !== 'orthographic') || !triple(camera.position) || !triple(camera.target)) {
    fail('The camera', 'needs a type ("perspective" or "orthographic"), and a position and a target of three numbers each.');
  }
  const c = camera as { type: 'perspective' | 'orthographic'; position: [number, number, number]; target: [number, number, number] };
  return { camera: { type: c.type, position: [...c.position], target: [...c.target] }, ...hidden };
};

/**
 * Read a session, from a file now and the database later: the one place every snapshot passes through. Checks the
 * format and version (upgrading older versions), every field's type and range, the history's links, and the scene's
 * own rules (valid outlines that don't overlap). Returns a clean copy; throws a SessionFormatError saying what's wrong
 * and where, and nothing is changed.
 */
export const readSession = (raw: unknown): HeathSession => {
  if (!isObject(raw) || raw.format !== SESSION_FORMAT) fail('', 'This isn\'t a heath.js snapshot.');
  let data = raw as Record<string, unknown>;
  if (!Number.isInteger(data.version) || (data.version as number) < 1) fail('', 'The snapshot\'s format version is missing or invalid.');
  if ((data.version as number) > SESSION_VERSION) fail('', 'This snapshot was made by a newer heath.js. Update heath.js (reload the page) and try again.');
  while ((data.version as number) < SESSION_VERSION) data = UPGRADES[data.version as number](data);
  if (!isDate(data.savedAt)) fail('', 'The snapshot\'s save time is missing or invalid.');
  if (!isObject(data.app) || data.app.name !== 'heath.js' || typeof data.app.version !== 'string') fail('', 'The snapshot doesn\'t say which heath.js made it.');
  if (!isObject(data.history) || !Array.isArray(data.history.nodes)) fail('', 'The snapshot has no design history.');
  const rawNodes = (data.history as { nodes: unknown[] }).nodes;
  if (rawNodes.length === 0) fail('', 'The snapshot has no design options.');
  if (rawNodes.length > SESSION_LIMITS.nodes) fail('', `The snapshot has more than ${SESSION_LIMITS.nodes} design options.`);
  const names = new Map<string, string>();
  for (const raw of rawNodes) if (isObject(raw) && typeof raw.id === 'string' && typeof raw.name === 'string' && raw.name) names.set(raw.id, raw.name);
  const totalPoints = rawNodes.reduce<number>((sum, raw) => sum + (isObject(raw) && Array.isArray(raw.buildings)
    ? (raw.buildings as unknown[]).reduce<number>((n, b) => n + (isObject(b) && Array.isArray(b.points) ? b.points.length : 0), 0) : 0), 0);
  if (totalPoints > SESSION_LIMITS.points) fail('', `The snapshot has more than ${SESSION_LIMITS.points} outline points in all.`);
  const nodes = rawNodes.map((raw, index) => readNode(raw, index, id => (typeof id === 'string' ? names.get(id) : undefined)));

  const byId = new Map<string, SessionNode>();
  for (const node of nodes) {
    if (byId.has(node.id)) fail('', `Two design options share the id "${node.id}".`);
    byId.set(node.id, node);
  }
  // Drafts sit at the tips of branches: any number in all, but at most one per option.
  const draftParents = new Set<string | null>();
  for (const node of nodes.filter(n => n.draft)) {
    if (draftParents.has(node.parentId)) fail('', 'A design option has more than one draft.');
    draftParents.add(node.parentId);
  }
  for (const node of nodes) {
    if (node.parentId !== null && !byId.has(node.parentId)) fail('', `A design option's parent "${node.parentId}" is missing.`);
    if (node.parentId !== null && byId.get(node.parentId)?.draft) fail('', 'A draft can\'t be another option\'s parent.');
    const seen = new Set<string>();
    for (let at: SessionNode | undefined = node; at; at = at.parentId === null ? undefined : byId.get(at.parentId)) {
      if (seen.has(at.id)) fail('', 'The design history loops back on itself.');
      seen.add(at.id);
    }
  }
  const currentNodeId = (data.history as Record<string, unknown>).currentNodeId;
  if (typeof currentNodeId !== 'string' || !byId.has(currentNodeId)) fail('', 'The snapshot\'s current design option is missing.');

  return {
    format: SESSION_FORMAT, version: SESSION_VERSION, savedAt: data.savedAt as string,
    app: { name: 'heath.js', version: (data.app as { version: string }).version },
    ...(data.constructions !== undefined ? { constructions: readConstructionLists(data.constructions) } : {}),
    history: { currentNodeId: currentNodeId as string, nodes },
    ...(data.view !== undefined ? { view: readView(data.view) } : {}),
  };
};
