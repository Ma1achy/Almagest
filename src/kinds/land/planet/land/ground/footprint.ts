import { DEEPEST } from '../../../../../core/math/geometry/cube';
import { log2 } from '../../../../../core/math/det';
import { BoundedMap } from '../../../../../core/memory/cache';
import type { Vector3 } from '../../../../../core/math/vec';
import { groundPart, type TileAt } from '../../../../../universe/address/place-key';
import { patchOf } from './ask';

export function childTile({ face, level, i, j }: TileAt, quadrant: number): TileAt {
  return { face, level: level + 1, i: 2 * i + (quadrant & 1), j: 2 * j + (quadrant >> 1) };
}

export interface FootprintCell { readonly tile: TileAt; readonly key: string; readonly dir: Vector3; readonly reachM: number }
interface Branch extends FootprintCell { split?: readonly Branch[] }

// source: ESTIMATE, a body's squares are measured once and kept, since every height asks for those around it from the face of the cube down; some 120 bytes each
const KEPT_BODIES = 4, KEPT_BRANCHES = 40000;
const bodies = new BoundedMap<number, { roots: readonly Branch[]; count: number }>(KEPT_BODIES);

function branchOf(radiusM: number, tile: TileAt): Branch {
  const { mid, reach } = patchOf(radiusM, tile.face, tile.level, tile.i, tile.j);
  return { tile, key: groundPart(tile), dir: mid, reachM: reach };
}

export function groundFootprint(radiusM: number, direction: Vector3, reachM: number, cellM: number): readonly FootprintCell[] {
  const level = Math.min(DEEPEST, Math.max(0, Math.round(log2(2 * radiusM / cellM)))), cells: FootprintCell[] = [];
  const kept = bodies.getOrMake(radiusM, () => ({ roots: [], count: 0 }));
  if (!kept.count || kept.count > KEPT_BRANCHES) {
    kept.roots = [0, 1, 2, 3, 4, 5].map(face => branchOf(radiusM, { face, level: 0, i: 0, j: 0 }));
    kept.count = kept.roots.length;
  }
  function visit(branch: Branch) {
    const { tile, dir } = branch;
    if (Math.hypot(dir[0] - direction[0], dir[1] - direction[1], dir[2] - direction[2]) * radiusM > reachM + branch.reachM) return;
    if (tile.level === level) { cells.push(branch); return; }
    if (!branch.split) {
      branch.split = [0, 1, 2, 3].map(q => branchOf(radiusM, childTile(tile, q)));
      kept.count += branch.split.length;
    }
    for (const part of branch.split) visit(part);
  }
  for (const root of kept.roots) visit(root);
  return cells;
}
