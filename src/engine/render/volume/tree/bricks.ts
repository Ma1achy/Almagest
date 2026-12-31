import { type CarriedField } from '../../../../makers/cosmos/galaxy/scene/carried';
import type { Vector3, VtContent } from './residency';

export interface HaloBound { c: Vector3; r: number; z: number }
const inHalo = (halo: HaloBound, lo: Vector3, e: number) => {
  const d = [0, 1, 2].map(k => Math.max(lo[k]! - halo.c[k]!, 0, halo.c[k]! - lo[k]! - e));
  return (d[0]! ** 2 + d[1]! ** 2) / halo.r ** 2 + d[2]! ** 2 / halo.z ** 2 < 1;
};
function pyramid(f: CarriedField) {
  const levels = new Map<number, Set<string>>();
  let cells = [...new Set(Array.from({ length: f.cells.length / 3 }, (_, i) => f.cells.subarray(3 * i, 3 * i + 3).join()))];
  for (let l = f.level; l >= f.level - 16; l--) {
    levels.set(l, new Set(cells));
    cells = [...new Set(cells.map(c => c.split(',').map(x => Math.floor(+x / 2)).join()))];
  }
  return levels;
}

export function carriedContent(f: CarriedField, halo: HaloBound): VtContent {
  const levels = pyramid(f);
  const brick = (lo: Vector3, e: number) => {
    const level = f.level - Math.round(Math.log2(e / f.edge));
    return !!levels.get(level)?.has(lo.map(x => Math.round(x / e)).join());
  };
  return {
    holds: (lo, e) => brick(lo, e) || inHalo(halo, lo, e),
    level: (lo, e) => brick(lo, e) ? f.level : -1,
    full: () => true,
  };
}
