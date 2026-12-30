import { CELLS, STORE } from '../../../core/math/geometry/cube';
import type { GroundSamples } from '../matter/gives';
import type { Page } from '../../../makers/land/planet-sites/land/pack';
import { BLOCKS_PER_PAGE, computePageBounds, includeChildBounds, TEXELS_PER_PAGE } from './bounds';

export const BOUNDS_WORDS = 4 + 4 * BLOCKS_PER_PAGE;
export const RELIEF_WORDS = BOUNDS_WORDS + TEXELS_PER_PAGE;

// source: barycentric interpolation on the two triangles of gridFaces, retaining the maker's residual in metres.
export function pageRelief(page: Pick<Page, 'height'>, side: number, texelM: number) {
  const result = new Float32Array(RELIEF_WORDS);
  const offsets = result.subarray(BOUNDS_WORDS);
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
  return result;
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
    const child = bounds.get(slot)!;
    includeChildBounds(parent, parent.subarray(4), child, child.subarray(4), i, j);
  }
  return bounds;
}
