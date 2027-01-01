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

interface Ground { heightM(x: number, y: number): number; steepAt(x: number, y: number, heightM: number, east: boolean, north: boolean): number; rockAt?(x: number, y: number): number }

function boundsOf({ heightM, steepAt, rockAt }: Ground): PageBounds {
  const blocks = new Float32Array(BLOCKS_PER_PAGE * 4);
  let lowM = Infinity, highM = -Infinity, maxSteep = 0;
  for (let by = 0; by < BLOCK_SIDE; by++) for (let bx = 0; bx < BLOCK_SIDE; bx++) {
    let low = Infinity, high = -Infinity, steep = 0, rock = 0;
    const xEnd = (bx + 1) * BLOCK_CELLS, yEnd = (by + 1) * BLOCK_CELLS;
    for (let y = by * BLOCK_CELLS; y <= yEnd; y++) for (let x = bx * BLOCK_CELLS; x <= xEnd; x++) {
      const h = heightM(x, y);
      if (h < low) low = h;
      if (h > high) high = h;
      const slope = steepAt(x, y, h, x < xEnd, y < yEnd);
      if (slope > steep) steep = slope;
      if (rockAt) rock = Math.max(rock, rockAt(x + 1, y + 1));
    }
    blocks.set([low, high, steep, rock], (by * BLOCK_SIDE + bx) * 4);
    lowM = Math.min(lowM, low); highM = Math.max(highM, high); maxSteep = Math.max(maxSteep, steep);
  }
  return { lowM, highM, maxSteep, blocks };
}

const LEAST_M = 1e-6;
export function computePageBounds(heightM: Float32Array, midM: number, strideFloats: number, texelWidthM: number, rockAt?: (x: number, y: number) => number): PageBounds {
  const wideM = Math.max(texelWidthM, LEAST_M), blocks = new Float32Array(BLOCKS_PER_PAGE * 4), down = STORE * strideFloats;
  let lowM = Infinity, highM = -Infinity, maxSteep = 0;
  for (let b = 0; b < BLOCKS_PER_PAGE; b++) {
    const x0 = b % BLOCK_SIDE * BLOCK_CELLS, y0 = Math.floor(b / BLOCK_SIDE) * BLOCK_CELLS;
    let low = Infinity, high = -Infinity, most = 0, rock = 0;
    for (let y = y0; y <= y0 + BLOCK_CELLS; y++) for (let x = x0, at = ((y + 1) * STORE + x0 + 1) * strideFloats; x <= x0 + BLOCK_CELLS; x++, at += strideFloats) {
      const h = midM + heightM[at]!;
      if (h < low) low = h;
      if (h > high) high = h;
      const east = x < x0 + BLOCK_CELLS ? Math.abs(midM + heightM[at + strideFloats]! - h) : 0, north = y < y0 + BLOCK_CELLS ? Math.abs(midM + heightM[at + down]! - h) : 0;
      if (east > most) most = east;
      if (north > most) most = north;
      if (rockAt) rock = Math.max(rock, rockAt(x + 1, y + 1));
    }
    const steep = Math.SQRT2 * (most / wideM);
    blocks.set([low, high, steep, rock], 4 * b);
    lowM = Math.min(lowM, low); highM = Math.max(highM, high); maxSteep = Math.max(maxSteep, steep);
  }
  return { lowM, highM, maxSteep, blocks };
}

export function computeSpherePageBounds(page: Page, radiusM: number, face: number, level: number, i: number, j: number): PageBounds {
  const dirAt = (x: number, y: number) => direction(face, nodeAt(level, i * CELLS + x), nodeAt(level, j * CELLS + y));
  const at = (x: number, y: number) => page.midM + page.height[2 * ((y + 1) * STORE + x + 1)]!;
  const slope = (x: number, y: number, h: number, from: readonly number[]) => {
    const to = dirAt(x, y);
    return Math.abs(at(x, y) - h) / Math.max(Math.hypot(to[0] - from[0]!, to[1] - from[1]!, to[2] - from[2]!) * radiusM, LEAST_M);
  };
  return boundsOf({ heightM: at, steepAt: (x, y, h, east, north) => {
    if (!east && !north) return 0;
    const from = dirAt(x, y), a = east ? slope(x + 1, y, h, from) : 0, b = north ? slope(x, y + 1, h, from) : 0;
    return Math.sqrt(2 * (a * a + b * b));
  } });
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
