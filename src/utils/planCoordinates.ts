// The one place heath.js converts between its scene's axes and plan coordinates.
/*
 * Two kinds of coordinates meet at heath.js's edges:
 * - the SCENE (three.js): the ground is X and Z, and Y is up;
 * - PLAN (as in Rhino, the engine and snapshot files): the ground is X and Y, and Z is up.
 * Plan x is the scene's x, and plan y is the scene's z (the same mapping the engine requests use), so plan Y points the
 * way the engine treats as north (see #23). Nothing else should convert by hand (#81); #140 would make the scene Z-up.
 */
import type { Point3D } from '../types/building';

/** A point in plan: X and Y in metres, as in Rhino. */
export interface PlanXY { x: number; y: number }

/** Three numbers in a Z-up frame, e.g. a camera position in plan coordinates plus height. */
export type ZUpXYZ = [number, number, number];

/** A scene point (on the ground) in plan coordinates. */
export const sceneToPlan = (point: Pick<Point3D, 'x' | 'z'>): PlanXY => ({ x: point.x, y: point.z });

/** A plan point as a scene point on the ground. */
export const planToScene = (point: PlanXY): Point3D => ({ x: point.x, y: 0, z: point.y });

/** A scene position (Y up) in a Z-up frame: x stays, plan y is the scene's z, height is the scene's y. */
export const sceneToZUp = ([x, y, z]: readonly [number, number, number]): ZUpXYZ => [x, z, y];

/** A Z-up position back in the scene's frame (Y up). */
export const zUpToScene = ([x, y, z]: readonly [number, number, number]): [number, number, number] => [x, z, y];
