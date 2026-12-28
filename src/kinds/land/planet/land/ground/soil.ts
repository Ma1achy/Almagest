import type { Soil } from '../../../../../core/physics/matter/substances/land-light';
import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import { CELLS, STORE, faceOf, texelM } from '../../../../../core/math/geometry/cube';
import { heldSoil, soilOf } from '../../../../../makers/land/planet-sites/land/ground/held';
import { inWorker } from '../../../../../makers/land/planet-sites/made/index';
import { makePage } from '../page/index';
import { listOf, world, type Land, type World } from '../../../../../makers/land/planet-sites/land/ground/relief';

const TEXEL_M = 2;
const worlds = new WeakMap<Land, World>();
export function soilAt(land: Land, radiusM: number, d: Vector3): Soil | null {
  if (inWorker(land)) return heldSoil(land, radiusM, d);
  const w = worlds.get(land) ?? worlds.set(land, world(land, radiusM)).get(land)!, level = Math.max(0, Math.round(Math.log2(texelM(radiusM, 0) / TEXEL_M))), { face, u, v } = faceOf(d), n = 2 ** level;
  const X = (u + 1) / 2 * n, Y = (v + 1) / 2 * n, i = Math.min(n - 1, Math.floor(X)), j = Math.min(n - 1, Math.floor(Y)), p = makePage(w, face, level, i, j), k = Math.round((Y - j) * CELLS + 1) * STORE + Math.round((X - i) * CELLS + 1);
  return soilOf(p.names, p.share.subarray(4 * k, 4 * k + 4), p.state[4 * k + 3]!, p.state[4 * k + 2]!, listOf(land));
}
