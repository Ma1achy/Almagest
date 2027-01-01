import * as det from '../../../../../../core/math/det';
import { BoundedMap } from '../../../../../../core/memory/cache';
import { relativeStarLuminosity } from '../../../scene/stellar/luminosity';
import { STREAM_OCTREE_BASE } from '../../volume-grid';
import { pcg4d } from '../../../../../../core/random/rng';
import { boxMullerF32 } from '../../disc/rotation';

export function u32ToF01(u: number): number {
  return ((u >>> 8) >>> 0) * (1.0 / 16777216.0);
}

let baseStarScratchCap = 0;
let baseStarF32 = new Float32Array(0);
export const hangsOnBirths = (i: number) => i % 100 < 44;
export const BASE_STAR_STRIDE = 7;

export const DRAW_STRIDE = 9;
const drawCache = new BoundedMap<number, Float64Array>(2);
export function baseDraws(seed: number, count: number) {
  const prior = drawCache.get(seed);
  const size = count * DRAW_STRIDE;
  if (prior && prior.length >= size) return prior;
  const data = new Float64Array(size);
  if (prior) data.set(prior);
  for (let i = (prior?.length ?? 0) / DRAW_STRIDE; i < count; i++) {
    const [h0, h1, h2, h3] = pcg4d(seed, STREAM_OCTREE_BASE, i, 0);
    const [h4, h5, h6, h7] = pcg4d(seed, STREAM_OCTREE_BASE, i, 1);
    const u0 = u32ToF01(h0);
    const u1 = Math.max(u32ToF01(h1), 1e-6);
    const u2 = Math.max(u32ToF01(h2), 1e-6);
    const u3 = u32ToF01(h3);
    const g1 = boxMullerF32(Math.max(u32ToF01(h4), 1e-6), u32ToF01(h5));
    const g2 = boxMullerF32(Math.max(u32ToF01(h6), 1e-6), u32ToF01(h7));

    const j = i * DRAW_STRIDE;
    data[j] = u0;
    data[j+1] = u1;
    data[j+2] = u2;
    data[j+3] = u3;
    data[j+4] = g1;
    data[j+5] = g2;
    data[j+6] = relativeStarLuminosity(u32ToF01(h2 ^ h6));
    data[j+7] = u32ToF01(h0 ^ h5);
    data[j+8] = -(det.log(u1) + det.log(u2));
  }
  drawCache.set(seed, data);
  return data;
}

export function ensureBaseStarScratch(n: number): Float32Array {
  if (n > baseStarScratchCap) {
    baseStarScratchCap = Math.max(n, 24576);
    baseStarF32 = new Float32Array(baseStarScratchCap * BASE_STAR_STRIDE);
  }
  return baseStarF32;
}
