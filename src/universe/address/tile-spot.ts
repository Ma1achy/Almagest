import { CELLS, direction, faceOf, finestLevel, levelForCellM, nodeAt, texelM } from '../../core/math/geometry/cube';
import { two } from '../../core/math/det';
import { failed, succeeded } from '../../core/result';
import type { Answer, Spot } from './faces';
import type { TileAt } from './place-key';

export function tileSpot(tile: TileAt, radiusM: number): Answer<Spot> {
  const { face, level, i, j } = tile, side = two(level);
  if (face < 0 || face >= 6 || level < 0 || level > finestLevel(radiusM) || i < 0 || i >= side || j < 0 || j >= side) {
    return failed({ kind: 'outside-law', law: 'ground address', says: 'Choose a tile on the ground of this body' });
  }
  return succeeded({ direction: direction(face, nodeAt(level, (i + 0.5) * CELLS), nodeAt(level, (j + 0.5) * CELLS)), cellM: texelM(radiusM, level) * CELLS });
}

export function tileForDirection(dir: Spot['direction'], radiusM: number, cellM: number): TileAt {
  const level = levelForCellM(radiusM, cellM);
  const { face, u, v } = faceOf(dir);
  const wide = two(level);
  const index = (coordinate: number) => Math.max(0, Math.min(wide - 1, Math.floor((coordinate + 1) / 2 * wide)));
  return { face, level, i: index(u), j: index(v) };
}
