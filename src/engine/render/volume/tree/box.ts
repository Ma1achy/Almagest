import { packSlotWord, VT_NO_SLOT, VtNodeWord, VtPrimKind } from '../layout';
import type { VtPrimSource } from '../prim-source';
import type { VtContent, Vector3 } from './residency';
import type { VtTree } from './index';

export interface Reach { across: number; up: number }

export const together = (all: readonly Reach[]): Reach => all.reduce((a, b) => ({ across: Math.max(a.across, b.across), up: Math.max(a.up, b.up) }), { across: 0, up: 0 });

export function reachOf(prims: readonly (Pick<VtPrimSource, 'lo' | 'hi'> & Partial<Pick<VtPrimSource, 'kind'>>)[]): Reach {
  let across = 0, up = 0;
  for (const { kind, lo, hi } of prims) { across = Math.max(across, -lo[0], -lo[1], hi[0], hi[1]); if (kind !== VtPrimKind.CAVITY) up = Math.max(up, -lo[2], hi[2]); }
  return { across, up };
}

export const discReach = (radius: number, middle: readonly [number, number], thick: number): Reach => ({ across: radius, up: Math.max(Math.abs(middle[0]), Math.abs(middle[1])) + thick });

export const carriedReach = (f: { lo: readonly number[]; hi: readonly number[] }): Reach => reachOf([{ lo: f.lo as [number, number, number], hi: f.hi as [number, number, number] }]);

export function pointReach(data: ArrayLike<number>, count: number, floats: number, size: number): Reach {
  let across = 0, up = 0;
  for (let i = 0; i < count; i++) { const o = i * floats; across = Math.max(across, Math.abs(data[o]!), Math.abs(data[o + 1]!)); up = Math.max(up, Math.abs(data[o + 2]!)); }
  return count ? { across: across + size, up: up + size } : { across, up };
}

const FEW = 4, LEAST_EDGE = 1.6;
export function partRegions(tree: VtTree, system: number, content: Pick<VtContent, 'holds'>, prims: readonly Pick<VtPrimSource, 'lo' | 'hi'>[]): void {
  const visit = (n: number, own: typeof prims) => {
    const { lo, edge } = tree.box(n), here = own.filter(p => [0, 1, 2].every(a => p.lo[a]! < lo[a]! + edge && p.hi[a]! > lo[a]!));
    if (here.length <= FEW || edge <= LEAST_EDGE) return;
    let c = tree.word(n, VtNodeWord.child);
    if (!c) {
      c = tree.split(n);
      if (!c) return;
      for (let o = 0; o < 8; o++) { const b = tree.box(c + o); if (!content.holds(b.lo as Vector3, b.edge)) tree.setWord(c + o, VtNodeWord.dust, packSlotWord(VT_NO_SLOT, { empty: true })); }
    }
    for (let o = 0; o < 8; o++) visit(c + o, here);
  };
  const { first, dims } = tree.roots[system]!;
  for (let i = 0; i < dims[0] * dims[1] * dims[2]; i++) visit(first + i, prims);
}
