/**
 * Where the scene's frame meets the engine's. The scene is y-up; the engine is z-up with +Y as north.
 * Scene (x, z) goes to engine (x, y) unchanged, so the engine reads the scene's +Z as north, while the view
 * and the campus model have north at -Z (#23). Fixing that means changing these three functions together.
 */

/** A scene point in plan, as an engine [x, y] pair. */
export const toEnginePlanPoint = (point: { x: number; z: number }): [number, number] => [point.x, point.z];

/** A scene point (y up) as an engine [x, y, z] point (z up). */
export const toEnginePoint = (x: number, y: number, z: number): [number, number, number] => [x, z, y];

/** An engine [x, y, z] point (z up) back in the scene (y up). */
export const fromEnginePoint = ([x, y, z]: readonly number[]): { x: number; y: number; z: number } => ({ x, y: z, z: y });
