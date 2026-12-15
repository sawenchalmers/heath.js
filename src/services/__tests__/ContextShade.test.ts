import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { readContextShadeMeshes, selectContextMeshesNear, type ContextShadeMesh } from '../ContextShade';
import { fromEnginePoint, toEnginePlanPoint, toEnginePoint } from '../EngineCoordinates';

/** A context mesh as the loader leaves it: positions in the scene's frame, marked as context. */
const contextMesh = (geometry: THREE.BufferGeometry): THREE.Mesh => {
  const mesh = new THREE.Mesh(geometry);
  mesh.userData.isContextMesh = true;
  return mesh;
};

/** A context mesh of `faces` triangles spanning x0–x1 and z0–z1 in plan, for picking by distance. */
const shadeAt = (x0: number, x1: number, z0: number, z1: number, faces = 1): ContextShadeMesh => ({
  mesh: { vertices: [[x0, z0, 0], [x1, z0, 0], [x1, z1, 10]], faces: Array.from({ length: faces }, () => [0, 1, 2]) },
  bounds: { minX: x0, maxX: x1, minZ: z0, maxZ: z1 },
});

afterEach(() => vi.restoreAllMocks());

const square = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 10 }, { x: 0, z: 10 }];

describe('engine coordinates', () => {
  it('sends scene points to the engine with height as z, the same way as the building footprint', () => {
    expect(toEnginePoint(1, 2, 3)).toEqual([1, 3, 2]);
    expect(toEnginePlanPoint({ x: 1, z: 3 })).toEqual([1, 3]);
  });

  it('maps engine points back to where they came from in the scene', () => {
    expect(fromEnginePoint(toEnginePoint(1, 2, 3))).toEqual({ x: 1, y: 2, z: 3 });
  });
});

describe('reading the context model', () => {
  it('reads indexed meshes as triangles in the engine frame, including the object\'s placement', () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 5, 0, 0, 5, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const mesh = contextMesh(geometry);
    const root = new THREE.Group();
    root.position.set(100, 0, -20);
    root.add(mesh);

    const [shade] = readContextShadeMeshes(root);

    expect(shade.mesh.faces).toEqual([[0, 1, 2], [0, 2, 3]]);
    expect(shade.mesh.vertices[2]).toEqual([101, -20, 5]);
    expect(shade.bounds).toEqual({ minX: 100, maxX: 101, minZ: -20, maxZ: -20 });
  });

  it('places the mesh with its parent\'s rotation and scale', () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([1, 0, 0, 0, 0, 1, 0, 1, 0], 3));
    const root = new THREE.Group();
    root.rotation.y = Math.PI / 2; // a quarter turn about the vertical: scene x goes to -z
    root.scale.set(2, 2, 2);
    root.add(contextMesh(geometry));

    const [shade] = readContextShadeMeshes(root);

    // Scene (1, 0, 0) → (0, 0, -2) after the turn and scale → engine [0, -2, 0].
    shade.mesh.vertices[0].forEach((value, axis) => expect(value).toBeCloseTo([0, -2, 0][axis]));
    expect(shade.mesh.vertices[2][2]).toBeCloseTo(2);
  });

  it('reads unindexed meshes three corners at a time and skips meshes not marked as context', () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1], 3));
    const root = new THREE.Group();
    root.add(contextMesh(geometry));
    root.add(new THREE.Mesh(geometry.clone()));

    const shades = readContextShadeMeshes(root);

    expect(shades).toHaveLength(1);
    expect(shades[0].mesh.faces).toEqual([[0, 1, 2], [3, 4, 5]]);
  });

  it('leaves out meshes with coordinates that aren\'t numbers or faces pointing past their vertices', () => {
    const good = new THREE.BufferGeometry();
    good.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0], 3));
    const notANumber = good.clone();
    notANumber.getAttribute('position').setX(1, NaN);
    const pastTheEnd = good.clone();
    pastTheEnd.setIndex([0, 1, 7]);
    const root = new THREE.Group();
    root.add(contextMesh(good), contextMesh(notANumber), contextMesh(pastTheEnd));
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    expect(readContextShadeMeshes(root)).toHaveLength(1);
    expect(console.warn).toHaveBeenCalledOnce();
  });
});

describe('picking the context near a building', () => {
  it('sends only the meshes within the radius, nearest first', () => {
    const far = shadeAt(300, 310, 0, 10);
    const near = shadeAt(20, 30, 0, 10);
    const nearer = shadeAt(0, 10, -8, -5);

    const selected = selectContextMeshesNear([far, near, nearer], square, { radius: 200 });

    expect(selected).toEqual([nearer.mesh, near.mesh]);
  });

  it('measures from the edge of the building, not its centre', () => {
    const justInside = shadeAt(209, 220, 0, 10);
    expect(selectContextMeshesNear([justInside], square, { radius: 200 })).toEqual([justInside.mesh]);
  });

  it('keeps within the face limit, nearest meshes first', () => {
    const meshes = [shadeAt(20, 30, 0, 10, 40), shadeAt(40, 50, 0, 10, 40), shadeAt(60, 70, 0, 10, 40)];

    const selected = selectContextMeshesNear(meshes, square, { maxFaces: 100 });

    expect(selected).toEqual([meshes[0].mesh, meshes[1].mesh]);
  });

  it('keeps within the vertex limit', () => {
    const meshes = [shadeAt(20, 30, 0, 10), shadeAt(40, 50, 0, 10)];
    expect(selectContextMeshesNear(meshes, square, { maxVertices: 5 })).toEqual([meshes[0].mesh]);
  });

  it('leaves out a mesh over the vertex limit alone and still sends a later one that fits', () => {
    const manyVertices = { ...shadeAt(20, 30, 0, 10), mesh: { vertices: Array.from({ length: 9 }, () => [20, 0, 0] as [number, number, number]), faces: [[0, 1, 2]] } };
    const later = shadeAt(40, 50, 0, 10);
    expect(selectContextMeshesNear([manyVertices, later], square, { maxVertices: 5 })).toEqual([later.mesh]);
  });

  it('leaves out a mesh too large to fit and still sends the smaller ones behind it', () => {
    const huge = shadeAt(20, 30, 0, 10, 500);
    const small = shadeAt(40, 50, 0, 10, 10);
    expect(selectContextMeshesNear([huge, small], square, { maxFaces: 100 })).toEqual([small.mesh]);
  });
});
