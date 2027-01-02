import { CELLS } from '../../../../../core/math/geometry/cube';
import { listOf, type World } from '../../../../../makers/land/planet-sites/land/ground/relief';
import { sitePainting } from '../../../../../makers/land/planet-sites/made/heights';
import type { TileAt } from '../../../../../universe/address/place-key';
import type { Patch } from '../ground/patch';
import { cragPatch, cragSite } from './crag';
import { siteOf } from '../../../../../makers/land/planet-sites/site-place';
import { isCoarse } from '../../../../../makers/land/terrain/landforms/place';
import { paintedSoilIndex } from './samples';

export function sitePatch(world: World, tile: TileAt, side: number): Patch {
  const rows = sitePatchSteps(world, tile, side);
  let step = rows.next();
  while (!step.done) step = rows.next();
  return step.value;
}

export function* sitePatchSteps(world: World, tile: TileAt, side: number): Generator<void, Patch> {
  const crag = cragSite(world.made);
  if (crag) return cragPatch(crag, world.radiusM, tile, side);
  const { face, level, i, j } = tile;
  const width = side + 1, stride = CELLS / side;
  const row = (y: number) => sitePainting(world.made!, face, level, i * CELLS, j * CELLS + y * stride, width, 1, stride);
  const first = row(0), names = first.soilNames ?? listOf(world);
  const heightM = new Float64Array(width * width);
  const waters = new Float32Array(heightM.length), shares = new Float32Array(heightM.length * names.length);
  const soil = paintedSoilIndex(0, names.length);
  for (let y = 0; y < width; y++) {
    if (y) yield;
    const grid = y ? row(y) : first;
    const start = y * width;
    heightM.set(grid.h, start);
    if (grid.soils) {
      const offset = start * names.length;
      for (let k = 0; k < grid.soils.length; k++) shares[offset + k] = grid.soils[k]! / 255;
    }
    for (let x = 0; x < width; x++) {
      if (!grid.soils) shares[(start + x) * names.length + soil] = 1;
      waters[start + x] = Math.round(255 * grid.second![x]!) / 255;
    }
  }
  return { ...isCoarse(siteOf(world.made)?.site ?? '') && { stage: 'coarse' as const }, ...!first.soils && { painted: true as const }, heightM, names, waters, shares, lowM: Math.min(...heightM), highM: Math.max(...heightM) };
}
