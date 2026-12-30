import { CELLS, STORE, direction, nodeAt } from '../../../core/math/geometry/cube';
import type { Page } from '../../../makers/land/planet-sites/land/pack';

export interface PageSlotName {
  readonly ball: number;
  readonly face: number;
  readonly level: number;
  readonly i: number;
  readonly j: number;
}
export const PAGE_TABLE_ENTRIES = 16384;
export const PAGE_TABLE_PROBES = 16;
export const pageNameWord = (name: PageSlotName): number => name.ball | (name.face << 8) | (name.level << 11);

export const BLOCK_SIDE = 8;
export const BLOCK_CELLS = CELLS / BLOCK_SIDE;
export const BLOCKS_PER_PAGE = BLOCK_SIDE * BLOCK_SIDE;
export const TEXELS_PER_PAGE = STORE * STORE;
export interface PageBounds {
  readonly lowM: number;
  readonly highM: number;
  readonly maxSteep: number;
  readonly blocks: Float32Array;
}

export function computePageBounds(
  heightM: Float32Array,
  midM: number,
  strideFloats: number,
  texelWidthM: number,
  rockAt?: (x: number, y: number) => number,
): PageBounds {
  const blocks = new Float32Array(BLOCKS_PER_PAGE * 4);
  let pageLow = Infinity;
  let pageHigh = -Infinity;
  let pageSteep = 0;

  for (let by = 0; by < BLOCK_SIDE; by++) {
    for (let bx = 0; bx < BLOCK_SIDE; bx++) {
      let low = Infinity;
      let high = -Infinity;
      let steep = 0;
      let maxRock = 0;
      const xStart = bx * BLOCK_CELLS;
      const yStart = by * BLOCK_CELLS;
      const xEnd = xStart + BLOCK_CELLS;
      const yEnd = yStart + BLOCK_CELLS;

      for (let y = yStart; y <= yEnd; y++) {
        for (let x = xStart; x <= xEnd; x++) {
          const sx = x + 1;
          const sy = y + 1;
          const idx = (sy * STORE + sx) * strideFloats;
          const h = midM + heightM[idx]!;
          if (h < low) low = h;
          if (h > high) high = h;
          if (x < xEnd) {
            const hx = midM + heightM[(sy * STORE + sx + 1) * strideFloats]!;
            const sxSlope = Math.abs(hx - h) / Math.max(texelWidthM, 1e-6);
            if (sxSlope > steep) steep = sxSlope;
          }
          if (y < yEnd) {
            const hy = midM + heightM[((sy + 1) * STORE + sx) * strideFloats]!;
            const sySlope = Math.abs(hy - h) / Math.max(texelWidthM, 1e-6);
            if (sySlope > steep) steep = sySlope;
          }
          if (rockAt) {
            const r = rockAt(sx, sy);
            if (r > maxRock) maxRock = r;
          }
        }
      }

      const diagonalSteep = steep * Math.SQRT2;
      const o = (by * BLOCK_SIDE + bx) * 4;
      blocks[o] = low;
      blocks[o + 1] = high;
      blocks[o + 2] = diagonalSteep;
      blocks[o + 3] = maxRock;
      if (low < pageLow) pageLow = low;
      if (high > pageHigh) pageHigh = high;
      if (diagonalSteep > pageSteep) pageSteep = diagonalSteep;
    }
  }
  return { lowM: pageLow, highM: pageHigh, maxSteep: pageSteep, blocks };
}

export function computeSpherePageBounds(
  page: Page,
  radiusM: number,
  face: number,
  level: number,
  i: number,
  j: number,
): PageBounds {
  const blocks = new Float32Array(BLOCKS_PER_PAGE * 4);
  let pageLow = Infinity;
  let pageHigh = -Infinity;
  let pageSteep = 0;
  const dirAt = (x: number, y: number) => direction(face, nodeAt(level, i * CELLS + x), nodeAt(level, j * CELLS + y));

  for (let by = 0; by < BLOCK_SIDE; by++) {
    for (let bx = 0; bx < BLOCK_SIDE; bx++) {
      let low = Infinity;
      let high = -Infinity;
      let steep = 0;
      const xStart = bx * BLOCK_CELLS;
      const yStart = by * BLOCK_CELLS;
      const xEnd = xStart + BLOCK_CELLS;
      const yEnd = yStart + BLOCK_CELLS;

      for (let y = yStart; y <= yEnd; y++) {
        for (let x = xStart; x <= xEnd; x++) {
          const h = page.midM + page.height[2 * ((y + 1) * STORE + (x + 1))]!;
          if (h < low) low = h;
          if (h > high) high = h;
          const p = dirAt(x, y);
          let sum2 = 0;
          if (x < xEnd) {
            const q = dirAt(x + 1, y);
            const dist = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) * radiusM;
            const hx = page.midM + page.height[2 * ((y + 1) * STORE + (x + 2))]!;
            const s = Math.abs(hx - h) / Math.max(dist, 1e-6);
            sum2 += s * s;
          }
          if (y < yEnd) {
            const q = dirAt(x, y + 1);
            const dist = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) * radiusM;
            const hy = page.midM + page.height[2 * ((y + 2) * STORE + (x + 1))]!;
            const s = Math.abs(hy - h) / Math.max(dist, 1e-6);
            sum2 += s * s;
          }
          const mag = Math.sqrt(2 * sum2);
          if (mag > steep) steep = mag;
        }
      }

      const o = (by * BLOCK_SIDE + bx) * 4;
      blocks[o] = low;
      blocks[o + 1] = high;
      blocks[o + 2] = steep;
      blocks[o + 3] = 0;
      if (low < pageLow) pageLow = low;
      if (high > pageHigh) pageHigh = high;
      if (steep > pageSteep) pageSteep = steep;
    }
  }
  return { lowM: pageLow, highM: pageHigh, maxSteep: pageSteep, blocks };
}

export function includeChildBounds(parent: Float32Array, blocks: Float32Array, child: Float32Array, finer: Float32Array, i: number, j: number) {
  parent[0] = Math.min(parent[0]!, child[0]!);
  parent[1] = Math.max(parent[1]!, child[1]!);
  parent[2] = Math.max(parent[2]!, child[2]!);
  const x = (i & 1) * BLOCK_SIDE / 2, y = (j & 1) * BLOCK_SIDE / 2;
  for (let by = 0; by < BLOCK_SIDE; by++) for (let bx = 0; bx < BLOCK_SIDE; bx++) {
    const at = ((y + (by >> 1)) * BLOCK_SIDE + x + (bx >> 1)) * 4;
    const from = (by * BLOCK_SIDE + bx) * 4;
    blocks[at] = Math.min(blocks[at]!, finer[from]!);
    for (let k = 1; k < 4; k++) blocks[at + k] = Math.max(blocks[at + k]!, finer[from + k]!);
  }
}
