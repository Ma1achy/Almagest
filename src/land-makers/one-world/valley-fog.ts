/** The fog in the mountain valley behind the home coast (cloud/one-world-2, valley.rec), as a column of the cloud pages has it. Its level top is baked (tools/land/valley-fog.mts): it hangs on the lowest ground for kilometres round. */
import type { V3 } from '../planet-surfaces/core.ts';
import { flat } from './ground.ts';
import { fogIn, topAt, type Pool } from './pool.ts';
import baked from './valley-fog.json';

const POOL: Pool = { n: baked.n, step: baked.step, k: baked.k, top: Float32Array.from(baked.top) }, HALF = POOL.n * POOL.step / 2, NONE = { base: 0, top: 0, thick: 0 };
/** `d` on the engine's axes of the ground, whose longitudes run the other way (body/land/made.ts, onOld). Base and top over the sea, km; depth of cloud, 1/km. */
export function valleyFog(d: V3, radiusM: number): { base: number; top: number; thick: number } {
  const [x, y] = flat([d[0], -d[1], d[2]], radiusM); if (Math.max(Math.abs(x), Math.abs(y)) > HALF) return NONE;
  // Its top is a slope of 83 m in the old march, half as thick 13 m under the level; a column ends there.
  const f = fogIn(POOL, x, y), top = f.top - 13.5;
  return { base: Math.max(topAt(POOL, x, y) - baked.depth, 0) / 1e3 - 0.08, top: top / 1e3, thick: 1e3 * f.k };
}
