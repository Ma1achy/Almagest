import type { Params } from '../lines/params';
import { KNOT_POOL } from './galaxy';
import { dotSprite, penWeights, type DrawingsMeta, type Variation } from '../lines/variation';

export interface HandArrays {
  pool: Uint32Array<ArrayBuffer>;
  dotBase: Float32Array<ArrayBuffer>;
}

export function handArrays(P: Params, variation: Variation, meta: DrawingsMeta): HandArrays {
  const pool = new Uint32Array(KNOT_POOL + variation.dotPool.length);
  pool.set(variation.knotPool.slice(0, KNOT_POOL), 0);
  pool.set(variation.dotPool, KNOT_POOL);
  const penDot = penWeights(P.pen).dot;
  const dotBase = new Float32Array(meta.dots.size.map((s) => dotSprite(s, penDot, 1)));
  return { pool, dotBase };
}
