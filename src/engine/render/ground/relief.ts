import { CELLS, STORE } from '../../../core/math/geometry/cube';
import type { GroundSamples } from '../matter/gives';
import type { Page } from '../../../makers/land/planet-sites/land/pack';
import { BLOCK_CELLS, BLOCK_SIDE, BLOCKS_PER_PAGE, computePageBounds, includeChildBounds, TEXELS_PER_PAGE } from './bounds';

export const BOUNDS_WORDS = 4 + 4 * BLOCKS_PER_PAGE;
const COVER_AT = BOUNDS_WORDS + TEXELS_PER_PAGE;
export const RELIEF_WORDS = COVER_AT + TEXELS_PER_PAGE;
// source: eight shares of four bits in one word, fifteen parts in all
const PARTS = 15, SHARE_BITS = 4;

export function packCoverShares(shares: ArrayLike<number>): number {
  let total = 0, sum = 0, used = 0, word = 0;
  for (let i = 0; i < shares.length; i++) sum += shares[i]!;
  if (!(sum > 0)) return 0;
  for (let i = 0; i < shares.length; i++) {
    total += shares[i]!;
    const end = Math.round(PARTS * total / sum);
    word |= end - used << SHARE_BITS * i;
    used = end;
  }
  return word >>> 0;
}

export function coverOf(relief: Float32Array): Uint32Array {
  return new Uint32Array(relief.buffer, relief.byteOffset + 4 * COVER_AT, TEXELS_PER_PAGE);
}

export function soilsPresent(relief: Float32Array): number {
  let present = 0;
  for (const word of coverOf(relief)) for (let i = 0; i < 8; i++) if (word >>> SHARE_BITS * i & PARTS) present |= 1 << i;
  return present;
}

// source: barycentric interpolation on the two triangles of gridFaces, retaining the maker's residual in metres.
export function pageRelief(page: Pick<Page, 'height'>, side: number, texelM: number) {
  const result = new Float32Array(RELIEF_WORDS);
  const offsets = result.subarray(BOUNDS_WORDS, COVER_AT);
  const step = CELLS / side;
  let bendM = 0;
  const height = (x: number, y: number) => page.height[2 * ((y + 1) * STORE + x + 1)]!;
  for (let y = 0; y <= CELLS; y++) {
    for (let x = 0; x <= CELLS; x++) {
      const a = Math.min(x - x % step, CELLS - step), b = Math.min(y - y % step, CELLS - step);
      const u = (x - a) / step, v = (y - b) / step;
      const right = height(a + step, b), down = height(a, b + step);
      if (x === a && y === b) {
        const acrossDiagonal = height(a, b) + height(a + step, b + step) - right - down;
        bendM = Math.max(bendM, Math.abs(acrossDiagonal) / step);
      }
      const base = u + v <= 1
        ? (1 - u - v) * height(a, b) + u * right + v * down
        : (u + v - 1) * height(a + step, b + step) + (1 - v) * right + (1 - u) * down;
      offsets[(y + 1) * STORE + x + 1] = height(x, y) - base;
    }
  }
  const bounds = computePageBounds(offsets, 0, 1, texelM);
  // source: across a diagonal the bilinear interpolation of the coarse plane differs by bendM * u * v for u + v <= 1, at most bendM / 4.
  const marginM = bendM / 4, slope = Math.SQRT2 * bendM / texelM;
  result.set([bounds.lowM - marginM, bounds.highM + marginM, bounds.maxSteep + slope, texelM]);
  result.set(bounds.blocks, 4);
  for (let at = 4; at < BOUNDS_WORDS; at += 4) {
    result[at]! -= marginM;
    result[at + 1]! += marginM;
    result[at + 2]! += slope;
  }
  for (let k = 0; k < TEXELS_PER_PAGE; k++) offsets[k] = page.height[2 * k]!;
  // source: the highest corner of each block in the heights of its page, what a ray must clear to pass over it
  for (let b = 0; b < BLOCKS_PER_PAGE; b++) {
    const x0 = b % BLOCK_SIDE * BLOCK_CELLS, y0 = Math.floor(b / BLOCK_SIDE) * BLOCK_CELLS;
    let topM = -Infinity;
    for (let y = y0; y <= y0 + BLOCK_CELLS; y++) for (let x = x0; x <= x0 + BLOCK_CELLS; x++) topM = Math.max(topM, height(x, y));
    result[4 + 4 * b + 3] = topM;
  }
  return result;
}

// source: Clark 1976, the detail of a page seen through one of its quarters until the quarter has its own
export function quarterRelief(above: Float32Array, { i, j }: { readonly i: number; readonly j: number }, side: number, texelM: number) {
  const heights = above.subarray(BOUNDS_WORDS, COVER_AT), soils = coverOf(above);
  const height = new Float32Array(2 * TEXELS_PER_PAGE), cover = new Uint32Array(TEXELS_PER_PAGE);
  for (let y = 0; y < STORE; y++) for (let x = 0; x < STORE; x++) {
    const u = 1 + (i & 1) * CELLS / 2 + (x - 1) / 2, v = 1 + (j & 1) * CELLS / 2 + (y - 1) / 2;
    const a = Math.floor(u), b = Math.floor(v), s = u - a, t = v - b, at = b * STORE + a;
    height[2 * (y * STORE + x)] = (1 - t) * ((1 - s) * heights[at]! + s * heights[at + 1]!) + t * ((1 - s) * heights[at + STORE]! + s * heights[at + STORE + 1]!);
    cover[y * STORE + x] = soils[Math.round(v) * STORE + Math.round(u)]!;
  }
  const quarter = pageRelief({ height }, side, texelM);
  coverOf(quarter).set(cover);
  return quarter;
}

export function reliefBounds(pages: readonly { page: Pick<GroundSamples, 'tile' | 'relief'> }[]) {
  const bounds = new Map<number, Float32Array>();
  const slots = new Map<string, number>();
  const key = (face: number, level: number, i: number, j: number) => [face, level, i, j].join('/');
  for (const [slot, { page }] of pages.entries()) if (page.relief) {
    const { face, level, i, j } = page.tile;
    slots.set(key(face, level, i, j), slot);
    bounds.set(slot, page.relief.subarray(0, BOUNDS_WORDS));
  }
  const order = [...bounds.keys()].sort((a, b) => pages[b]!.page.tile.level - pages[a]!.page.tile.level);
  for (const slot of order) {
    const { face, level, i, j } = pages[slot]!.page.tile;
    const above = slots.get(key(face, level - 1, Math.floor(i / 2), Math.floor(j / 2)));
    if (above === undefined) continue;
    let parent = bounds.get(above)!;
    if (parent.buffer === pages[above]!.page.relief!.buffer) {
      parent = parent.slice();
      bounds.set(above, parent);
    }
    const child = bounds.get(slot)!, own = pages[above]!.page.relief!;
    includeChildBounds(parent, parent.subarray(4), child, child.subarray(4), i, j);
    // the highest corners are heights over the middle of one page and mean nothing in another
    for (let at = 7; at < BOUNDS_WORDS; at += 4) parent[at] = own[at]!;
  }
  return bounds;
}
