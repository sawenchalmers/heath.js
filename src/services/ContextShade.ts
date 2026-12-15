import * as THREE from 'three';
import { toEnginePoint } from './EngineCoordinates';
// Shared with scripts/prepare-context.py, so the app and the script agree on the model and the limits.
import contextShadeSettings from '../config/context-shade.json';

/** The context model's file in public/model/. Changing the model means changing this name, so earlier results count as out of date. */
export const CONTEXT_MODEL_FILE = contextShadeSettings.modelFile;
/** Context buildings closer than this to a studied building (in plan, metres) shade its daylight study. */
export const CONTEXT_SHADE_RADIUS = contextShadeSettings.radius;
/** The engine's face limit for one request's context meshes; matches MAX_CONTEXT_MESH_FACES in heath-engine's api/schemas.py. */
export const MAX_CONTEXT_MESH_FACES = contextShadeSettings.maxFaces;
/** The engine's vertex limit for one request's context meshes; matches MAX_CONTEXT_MESH_VERTICES there. */
export const MAX_CONTEXT_MESH_VERTICES = contextShadeSettings.maxVertices;

/** One context mesh as the engine takes it: [x, y, z] in metres, z up, and faces as vertex indices. */
export interface EngineContextMesh {
  vertices: [number, number, number][];
  faces: number[][];
}

/** A context mesh ready to send, with its extent in plan (scene x and z) to pick the ones near a building. */
export interface ContextShadeMesh {
  mesh: EngineContextMesh;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

const contextShadeMeshCache = new WeakMap<THREE.Object3D, ContextShadeMesh[]>();

/** Read every context mesh under `root` (meshes marked `isContextMesh`) in the engine's frame; cached per model. */
export function readContextShadeMeshes(root: THREE.Object3D): ContextShadeMesh[] {
  const cached = contextShadeMeshCache.get(root);
  if (cached) return cached;

  root.updateMatrixWorld(true);
  const meshes: ContextShadeMesh[] = [];
  const unusable: string[] = [];
  const point = new THREE.Vector3();
  root.traverse(child => {
    if (!(child instanceof THREE.Mesh) || !child.userData.isContextMesh) return;
    const geometry = child.geometry as THREE.BufferGeometry;
    const position = geometry.getAttribute('position');
    if (!position || position.count < 3) return;

    const vertices: [number, number, number][] = [];
    const bounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
    for (let i = 0; i < position.count; i += 1) {
      point.fromBufferAttribute(position, i).applyMatrix4(child.matrixWorld);
      vertices.push(toEnginePoint(point.x, point.y, point.z));
      bounds.minX = Math.min(bounds.minX, point.x);
      bounds.maxX = Math.max(bounds.maxX, point.x);
      bounds.minZ = Math.min(bounds.minZ, point.z);
      bounds.maxZ = Math.max(bounds.maxZ, point.z);
    }

    const index = geometry.getIndex();
    const corners = index ? Array.from(index.array) : vertices.map((_, i) => i);
    const faces: number[][] = [];
    for (let i = 0; i + 2 < corners.length; i += 3) {
      faces.push([corners[i], corners[i + 1], corners[i + 2]]);
    }
    // The engine rejects a whole request over one bad coordinate or index, so a broken mesh is left out instead.
    const finite = vertices.every(vertex => vertex.every(Number.isFinite));
    const indexed = corners.every(corner => Number.isInteger(corner) && corner >= 0 && corner < vertices.length);
    if (!finite || !indexed) {
      unusable.push(child.name || child.uuid);
      return;
    }
    if (faces.length > 0) meshes.push({ mesh: { vertices, faces }, bounds });
  });

  if (unusable.length > 0) {
    console.warn(`Context meshes left out of daylight studies (invalid coordinates or faces): ${unusable.join(', ')}`);
  }
  contextShadeMeshCache.set(root, meshes);
  return meshes;
}

/** Plan distance between a context mesh's extent and a footprint's extent; 0 when they overlap. */
const planGap = (bounds: ContextShadeMesh['bounds'], footprint: readonly { x: number; z: number }[]): number => {
  const xs = footprint.map(point => point.x);
  const zs = footprint.map(point => point.z);
  const dx = Math.max(0, bounds.minX - Math.max(...xs), Math.min(...xs) - bounds.maxX);
  const dz = Math.max(0, bounds.minZ - Math.max(...zs), Math.min(...zs) - bounds.maxZ);
  return Math.hypot(dx, dz);
};

/**
 * The context meshes within `radius` of a footprint, nearest first, within the engine's face and vertex limits:
 * a mesh that would go over is left out and the next ones are tried, so one dense building doesn't drop the rest.
 */
export function selectContextMeshesNear(
  meshes: readonly ContextShadeMesh[],
  footprint: readonly { x: number; z: number }[],
  { radius = CONTEXT_SHADE_RADIUS, maxFaces = MAX_CONTEXT_MESH_FACES, maxVertices = MAX_CONTEXT_MESH_VERTICES } = {}
): EngineContextMesh[] {
  if (footprint.length === 0) return [];
  const near = meshes
    .map(shade => ({ shade, gap: planGap(shade.bounds, footprint) }))
    .filter(({ gap }) => gap <= radius)
    .sort((left, right) => left.gap - right.gap);

  const selected: EngineContextMesh[] = [];
  let faces = 0;
  let vertices = 0;
  let leftOut = 0;
  for (const { shade } of near) {
    if (faces + shade.mesh.faces.length > maxFaces || vertices + shade.mesh.vertices.length > maxVertices) {
      leftOut += 1;
      continue;
    }
    faces += shade.mesh.faces.length;
    vertices += shade.mesh.vertices.length;
    selected.push(shade.mesh);
  }
  if (leftOut > 0) {
    console.warn(`${leftOut} context meshes within ${radius} m left out of a daylight study: over the engine's limit of ${maxFaces} faces or ${maxVertices} vertices.`);
  }
  return selected;
}
