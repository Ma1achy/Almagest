import { DEEPEST } from '../../../universe/catalogue/hosts';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { KINDS } from '../../../universe/census/galaxy';

export const KIND_COUNT = KINDS.length;

export interface Moments {
  count: number;
  light: number;
  lx: number;
  ly: number;
  lz: number;
  lSq: number;
  forms: Float64Array;
}

export function emptyMoments(): Moments {
  return { count: 0, light: 0, lx: 0, ly: 0, lz: 0, lSq: 0, forms: new Float64Array(KIND_COUNT) };
}

export function addGalaxyMoment(m: Moments, x: number, y: number, z: number, light: number, form: number) {
  const w = light > 0 ? light : 1;
  m.count++;
  m.light += w;
  m.lx += w * x;
  m.ly += w * y;
  m.lz += w * z;
  m.lSq += w * (x * x + y * y + z * z);
  m.forms[form]! += w;
}

export function addMoments(into: Moments, from: Moments) {
  if (!from.count) return;
  into.count += from.count;
  into.light += from.light;
  into.lx += from.lx;
  into.ly += from.ly;
  into.lz += from.lz;
  into.lSq += from.lSq;
  for (let f = 0; f < KIND_COUNT; f++) into.forms[f]! += from.forms[f]!;
}

export interface MomentCell {
  readonly level: number;
  readonly cell: Vec3;
  readonly moments: Moments;
  readonly children: this[];
  octants?: (Moments | undefined)[];
  sub64?: (Moments | undefined)[];
}

export function subMomentsOf(node: MomentCell): readonly (Moments | undefined)[] {
  if (node.level === DEEPEST) return node.sub64 ?? [];
  const grid = new Array<Moments | undefined>(64);
  const baseX = node.cell[0] * 4, baseY = node.cell[1] * 4, baseZ = node.cell[2] * 4;
  if (node.level === DEEPEST - 1) {
    for (const child of node.children) {
      const ox = (child.cell[0] * 2) - baseX, oy = (child.cell[1] * 2) - baseY, oz = (child.cell[2] * 2) - baseZ;
      const octs = child.octants!;
      for (let o = 0; o < 8; o++) {
        const m = octs[o];
        if (!m?.count) continue;
        const idx = ((ox + ((o >> 2) & 1)) << 4) | ((oy + ((o >> 1) & 1)) << 2) | (oz + (o & 1));
        grid[idx] = m;
      }
    }
    return grid;
  }
  for (const child of node.children) {
    for (const grand of child.children) {
      if (!grand.moments.count) continue;
      const idx = ((grand.cell[0] - baseX) << 4) | ((grand.cell[1] - baseY) << 2) | (grand.cell[2] - baseZ);
      grid[idx] = grand.moments;
    }
  }
  return grid;
}
