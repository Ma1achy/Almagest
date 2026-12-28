import { type CarriedField } from '../../../../makers/cosmos/galaxy/scene/carried';
import { VT_LEVEL_BIAS } from '../../../../universe/web/lattice';
import { packSlotWord, VT_NO_SLOT, VtKey, VtNodeWord } from '../layout';
import type { Vector3, VtContent } from './residency';
import { floatBits, type VtTree } from './';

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

export function carriedKey(f: CarriedField): [number, number, number, number] {
  const key: [number, number, number, number] = [0, 0, 0, 0];
  key[VtKey.born] = f.born ? 1 : 0; key[VtKey.gas] = floatBits((f.starsStay ? -1 : 1) / Math.max(f.given, 1e-30)); key[VtKey.level] = f.level + VT_LEVEL_BIAS;
  key[VtKey.reach] = floatBits(Math.hypot(...[0, 1, 2].map(k => Math.max(Math.abs(f.lo[k]!), Math.abs(f.hi[k]!)))));
  return key;
}

export function hangBricks(tree: VtTree, system: number, f: CarriedField, first: number, halo: HaloBound): void {
  const at = new Map<string, number>();
  for (let i = 0; i < f.cells.length / 3; i++) at.set(f.cells.subarray(3 * i, 3 * i + 3).join(), i);
  const levels = pyramid(f), { first: root, dims } = tree.roots[system]!;
  const visit = (n: number) => {
    const level = tree.level(n), key = tree.cell(n).join();
    if (!levels.get(level)?.has(key)) {
      const { lo, edge } = tree.box(n);
      if (!inHalo(halo, lo, edge)) tree.setWord(n, VtNodeWord.dust, packSlotWord(VT_NO_SLOT, { empty: true }));
      return;
    }
    if (level === f.level) { tree.setWord(n, VtNodeWord.carried, 1 + first + at.get(key)!); return; }
    const c = tree.split(n);
    if (!c) return;
    for (let o = 0; o < 8; o++) visit(c + o);
  };
  for (let i = 0; i < dims[0] * dims[1] * dims[2]; i++) visit(root + i);
}
