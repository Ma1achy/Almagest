/** The ground of a whole ball in one grid, from the same functions its pages are made of: heights, and which soils lie there. Takes about a second: for a worker. */
import { atOnce } from '../../../makers/galaxy/slices';
import { worldFor } from '../../../engine/fields/near';
import { CELLS, STORE, direction, nodeAt, texelM } from '../../../core/math/cube';
import { inWorker, painted } from '../land/made';
import { makePage, shareOf, steep } from '../land/page';
import { listOf, matter, sheet, type Land, type Matter } from '../land/ground/relief';
import type { Globe } from '../living/globe';

const LEVEL = 1;
/** Cells across a face. The nodes lie as globe.ts has them, so its `readAt` reads these too. */
export const FINE = CELLS * 2 ** LEVEL;
export interface Ground {
  /** m over the zero of the world's heights, by node. */ heights: Float32Array;
  /** Rows of soil, and the share of each by node, 0 to 1. Absent where the ground is colours only. */ soils?: { names: readonly string[]; shares: Float32Array[] };
}
/** Whether its heights can be had in about a second. Those of a geology or a landform of its own take up to minutes. */
export const canMap = (land: Land): boolean => !(land.made && inWorker({ made: land.made }));

export function groundOf(land: Land, radiusM: number): { ground: Ground; globe?: Globe } {
  return atOnce(groundSteps(land, radiusM));
}

export function* groundSteps(land: Land, radiusM: number): Generator<void, { ground: Ground; globe?: Globe }> {
  const w = worldFor(land, radiusM), W = FINE + 1, n = 6 * W * W, heights = new Float32Array(n), names = listOf(land), K = names.length;
  if (w.made && painted(w.made)) { for (let f = 0; f < 6; f++) { heights.set(sheet(w, f, LEVEL, 0, 0, W, W).h, f * W * W); yield; } return { ground: { heights } }; }
  const shares = names.map(() => new Float32Array(n));
  if (w.made) {
    // Its soils are made with its pages: read there.
    for (let f = 0; f < 6; f++) for (let j = 0; j < 2 ** LEVEL; j++) for (let i = 0; i < 2 ** LEVEL; i++) {
      yield;
      const p = makePage(w, f, LEVEL, i, j);
      for (let y = 0; y <= CELLS; y++) for (let x = 0; x <= CELLS; x++) { const k = (y + 1) * STORE + x + 1, o = (f * W + j * CELLS + y) * W + i * CELLS + x; heights[o] = p.height[2 * k]! + p.midM; p.names.forEach((q, c) => { if (q < K) shares[q]![o] = shareOf(p, k, c); }); }
    }
  } else {
    const one: Matter = { share: new Float64Array(K), loose: 0, cover: [0, 0, 0, 0] }, S = W + 2, texel = texelM(radiusM, LEVEL);
    for (let f = 0; f < 6; f++) {
      yield;
      const s = sheet(w, f, LEVEL, -1, -1, S, S);
      for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
        const k = (y + 1) * S + x + 1, o = (f * W + y) * W + x; heights[o] = s.h[k]!;
        matter(w, direction(f, nodeAt(LEVEL, x), nodeAt(LEVEL, y)), s, k, steep(w, f, LEVEL, s, x + 1, y + 1), texel, one);
        for (let q = 0; q < K; q++) shares[q]![o] = one.share[q]!;
      }
    }
  }
  return { ground: { heights, soils: { names, shares } }, ...w.living ? { globe: w.living.globe } : {} };
}
