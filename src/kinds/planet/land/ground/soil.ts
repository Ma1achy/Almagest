/** What a world's ground is made of at a place, for whatever wants to know it off the graphics card: read from the same pages the picture is made of (page.ts). */
import type { Soil } from '../../../small/ground/bed';
import type { V3 } from '../../../../core/light/sunlight';
import { CELLS, STORE, faceOf, texelM } from '../../../../core/math/cube';
import { heldSoil, soilOf } from './held';
import { inWorker } from '../made/index';
import { makePage } from '../page/index';
import { listOf, world, type Land, type World } from './relief';

/** A page this fine tells one beach from the dune behind it, m. */
const TEXEL_M = 2;
const worlds = new WeakMap<Land, World>();
/** Null where it is not known yet: the ground is a worker's and none of its pages came. */
export function soilAt(land: Land, radiusM: number, d: V3): Soil | null {
  if (inWorker(land)) return heldSoil(land, radiusM, d);
  const w = worlds.get(land) ?? worlds.set(land, world(land, radiusM)).get(land)!, level = Math.max(0, Math.round(Math.log2(texelM(radiusM, 0) / TEXEL_M))), { face, u, v } = faceOf(d), n = 2 ** level;
  const X = (u + 1) / 2 * n, Y = (v + 1) / 2 * n, i = Math.min(n - 1, Math.floor(X)), j = Math.min(n - 1, Math.floor(Y)), p = makePage(w, face, level, i, j), k = Math.round((Y - j) * CELLS + 1) * STORE + Math.round((X - i) * CELLS + 1);
  return soilOf(p.names, p.share.subarray(4 * k, 4 * k + 4), p.state[4 * k + 3]!, p.state[4 * k + 2]!, listOf(land));
}
