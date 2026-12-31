import { BoundedMap } from '../../../../core/memory/cache';
import { sheet, type World } from '../land/ground/relief';

const SIDE = 16;
// source: OURS, 4 MB of heights
const KEPT = 2048;
const kept = new WeakMap<World, BoundedMap<string, Float64Array>>();

export interface Surroundings { x0: number; y0: number; nx: number; ny: number; h: Float64Array; reach(x: number, y: number): void }

// source: OURS, the tiles lie on one grid of the whole face, so that a height is the same whichever page asks for it first
export function surroundings(world: World, face: number, level: number, x0: number, y0: number, nx: number, ny: number): Surroundings {
  const tiles = kept.get(world) ?? new BoundedMap<string, Float64Array>(KEPT), h = new Float64Array(nx * ny).fill(NaN);
  kept.set(world, tiles);
  const reach = (x: number, y: number) => {
    if (!Number.isNaN(h[y * nx + x]!)) return;
    const X = Math.floor((x0 + x) / SIDE), Y = Math.floor((y0 + y) / SIDE), left = X * SIDE - x0, top = Y * SIDE - y0;
    const tile = tiles.getOrMake(`${face}/${level}/${X}/${Y}`, () => sheet(world, face, level, X * SIDE, Y * SIDE, SIDE, SIDE, true).h);
    const from = Math.max(0, -left), to = Math.min(SIDE, nx - left);
    for (let row = Math.max(0, -top); row < Math.min(SIDE, ny - top); row++) h.set(tile.subarray(row * SIDE + from, row * SIDE + to), (top + row) * nx + left + from);
  };
  return { x0, y0, nx, ny, h, reach };
}
