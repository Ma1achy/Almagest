/** The live renderer's own land (makers/land/planet-sites/land/ground/relief.ts) as something solid: heights by its full rules at cells of about 1 m. */
import { CELLS, faceOf, texelM } from '../../../src/core/math/geometry/cube';
import { BOTTOM_M, TOP_M, sheet, type World } from '../../../src/makers/land/planet-sites/land/ground/relief';
import type { Relief } from '../../../src/engine/simulate/solid/ground/triangles';
import type { Vector3 } from '../../../src/engine/simulate/solid/geometry/vec';

/**
 * How much higher than a reading at texels as wide as the reach any ground within that reach may be: RISE x reach + BUMP. Measured, not proven
 * (tools/objects/solid-ground/bounds.ts): 38,880 heights in 1,620 places on three worlds rose by at most 0.6 of the reach at 16 m, 0.48 at 64 m and less beyond; this is some twice that.
 */
export const RISE = 1, BUMP = 6;
const KEEP = 2048;

export function landRelief(w: World): Relief {
  const cells = new Map<string, Float64Array>(), R = w.radiusM;
  const coarse = (d: Vector3, reach: number): number => {
    // Every second level is enough, and is made half as often.
    let level = 0; while (level < 20 && texelM(R, level) > reach) level += 2;
    const { face, u, v } = faceOf(d); let n = CELLS / 2; for (let k = 0; k < level; k++) n *= 2;
    const x = (u + 1) * n, y = (v + 1) * n, i = Math.min(Math.floor(x), 2 * n - 1), j = Math.min(Math.floor(y), 2 * n - 1), a = i >> 4, b = j >> 4, key = `${level}/${face}/${a}/${b}`;
    let h = cells.get(key);
    if (!h) { h = sheet(w, face, level, 16 * a, 16 * b, 17, 17).h; if (cells.size >= KEEP) cells.delete(cells.keys().next().value!); cells.set(key, h); }
    const o = 17 * (j & 15) + (i & 15);
    return Math.max(h[o]!, h[o + 1]!, h[o + 17]!, h[o + 18]!);
  };
  return {
    radiusM: R, most: TOP_M, least: BOTTOM_M,
    heights: (face, level, x0, y0, n) => sheet(w, face, level, x0, y0, n + 1, n + 1).h,
    // Never asked finer than 16 m: under that the triangles themselves are as cheap.
    top: (d, reach) => { const r = Math.max(reach, 16); return Math.min(coarse(d, r) + RISE * r + BUMP, TOP_M); },
  };
}
