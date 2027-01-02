import { DEEPEST } from '../../../../../core/math/geometry/cube';
import { log2 } from '../../../../../core/math/det';
import { sub, type Vector3 } from '../../../../../core/math/vec';
import type { TileAt } from '../../../../../universe/address/place-key';
import { patchOf } from './ask';

export function childTile({ face, level, i, j }: TileAt, quadrant: number): TileAt {
  return { face, level: level + 1, i: 2 * i + (quadrant & 1), j: 2 * j + (quadrant >> 1) };
}

export function groundFootprint(radiusM: number, direction: Vector3, reachM: number, cellM: number) {
  const level = Math.min(DEEPEST, Math.max(0, Math.round(log2(2 * radiusM / cellM))));
  const cells: { tile: TileAt; dir: Vector3; reachM: number }[] = [];
  function visit(tile: TileAt) {
    const patch = patchOf(radiusM, tile.face, tile.level, tile.i, tile.j);
    if (Math.hypot(...sub(patch.mid, direction)) * radiusM > reachM + patch.reach) return;
    if (tile.level === level) cells.push({ tile, dir: patch.mid, reachM: patch.reach });
    else for (let q = 0; q < 4; q++) visit(childTile(tile, q));
  }
  for (let face = 0; face < 6; face++) visit({ face, level: 0, i: 0, j: 0 });
  return cells;
}
