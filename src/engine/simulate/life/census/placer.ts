import * as det from '../../../../core/math/det';
import { direction } from '../../../../core/math/geometry/cube';
import { BoundedMap } from '../../../../core/memory/cache';
import { byName, draw, inCell } from '../../../../core/random/chain';
import { succeeded } from '../../../../core/result';
import { noise } from '../../../../makers/life/flora/kit';
import { cubeCellAreaM2, type SphereCell } from '../../../../makers/life/biospheres/fields';
import type { Answer } from '../../../../universe/address/faces';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { Moment } from '../../../../universe/time/clock';
import { cellLevel } from '../../../run/things/ground/strewn';
import type { CensusAt, CensusEntry, CrowdForm } from './form';

export interface Grounds {
  readonly seed: number;
  readonly radiusM: number;
  census(dir: Vec3, date: Moment): Answer<CensusAt>;
}

export interface Counted { readonly entry: CensusEntry; readonly count: number }
export interface CellCrowd { readonly cell: SphereCell; readonly areaM2: number; readonly counts: readonly Counted[] }

export const BASE_CELL_M = 2000;
export const COARSEST_STEPS = 4;
export const baseLevel = (radiusM: number): number => cellLevel(radiusM, BASE_CELL_M);
export const cellSideM = (radiusM: number, level: number): number => 2 * radiusM / det.pow2(level);

export const uvIn = (cell: SphereCell, u: number, v: number): [number, number] => {
  const n = det.pow2(cell.level);
  return [2 * (cell.i + u) / n - 1, 2 * (cell.j + v) / n - 1];
};
export const dirIn = (cell: SphereCell, u: number, v: number): Vec3 => direction(cell.face, ...uvIn(cell, u, v)) as Vec3;
export const childrenOf = ({ face, level, i, j }: SphereCell): SphereCell[] => [0, 1, 2, 3].map(q => ({ face, level: level + 1, i: 2 * i + (q & 1), j: 2 * j + (q >> 1) }));

export function apportion(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, w) => a + w, 0), even = sum > 0 ? weights : weights.map(() => 1), all = sum > 0 ? sum : weights.length;
  const quotas = even.map(w => total * w / all), out = quotas.map(Math.floor);
  const left = total - out.reduce((a, x) => a + x, 0);
  quotas.map((q, i) => ({ i, rest: q - Math.floor(q) })).sort((a, b) => b.rest - a.rest || a.i - b.i).slice(0, left).forEach(({ i }) => out[i]!++);
  return out;
}

export function driftOf(grounds: Grounds, form: CrowdForm, dir: Vec3, sideM: number): number {
  const s = byName(grounds.seed, 'stand', form.id) | 0, at = (m: number, n: number) => noise(dir[0] * grounds.radiusM / m, dir[1] * grounds.radiusM / m, dir[2] * grounds.radiusM / m, s + n);
  const seen = Math.min(1, form.patchM * 2 / sideM);
  return det.exp(seen * (2.4 * at(form.patchM, 1) + 1.2 * at(form.patchM / 3, 2)));
}

export function placer(grounds: Grounds) {
  const kept = new BoundedMap<string, Answer<CensusAt>>(4096), crowds = new BoundedMap<string, Answer<CellCrowd>>(8192);
  const base = baseLevel(grounds.radiusM), side = det.pow2(base);

  const at = (face: number, i: number, j: number, date: Moment) => kept.getOrMake(`${face}/${i}/${j}@${date}`, () => grounds.census(dirIn({ face, level: base, i, j }, 0.5, 0.5), date));

  const blended = (cell: SphereCell, date: Moment): Answer<Map<string, { entry: CensusEntry; perM2: number; cover: number }>> => {
    const step = det.pow2((cell.level - base)), x = (cell.i + 0.5) / step - 0.5, y = (cell.j + 0.5) / step - 0.5, i0 = Math.floor(x), j0 = Math.floor(y), p = x - i0, q = y - j0;
    const out = new Map<string, { entry: CensusEntry; perM2: number; cover: number }>();
    for (const [di, dj, weight] of [[0, 0, (1 - p) * (1 - q)], [1, 0, p * (1 - q)], [0, 1, (1 - p) * q], [1, 1, p * q]] as const) {
      const here = at(cell.face, i0 + di, j0 + dj, date);
      if (!here.ok) return here;
      for (const entry of here.value.entries) {
        const had = out.get(entry.form.id) ?? { entry, perM2: 0, cover: 0 };
        out.set(entry.form.id, { entry: weight > 0.25 ? entry : had.entry, perM2: had.perM2 + weight * entry.perM2, cover: had.cover + weight * entry.cover });
      }
    }
    return succeeded(out);
  };

  const baseCrowd = (cell: SphereCell, date: Moment): Answer<CellCrowd> => {
    const areaM2 = cubeCellAreaM2(cell, grounds.radiusM), here = at(cell.face, cell.i, cell.j, date);
    if (!here.ok) return here;
    const parts = childrenOf(cell).map(child => blended(child, date));
    const found = new Map<string, { entry: CensusEntry; perM2: number }>();
    for (const part of parts) {
      if (!part.ok) return part;
      for (const [id, { entry, perM2 }] of part.value) {
        const had = found.get(id);
        found.set(id, { entry: here.value.entries.find(e => e.form.id === id) ?? had?.entry ?? entry, perM2: (had?.perM2 ?? 0) + perM2 / parts.length });
      }
    }
    const counts = [...found].sort(([a], [b]) => a < b ? -1 : 1).flatMap(([id, { entry, perM2 }]): Counted[] => {
      const wanted = perM2 * areaM2, part = draw(inCell(byName(grounds.seed, 'stand', id), 'individual', cell.face, cell.level, cell.i, cell.j), 'life.count');
      const count = Math.floor(wanted) + (part < wanted % 1 ? 1 : 0);
      return count ? [{ entry: { ...entry, perM2 }, count }] : [];
    });
    return succeeded({ cell, areaM2, counts });
  };

  const split = (parent: CellCrowd, date: Moment): Answer<CellCrowd[]> => {
    const children = childrenOf(parent.cell), fields: Map<string, { entry: CensusEntry; perM2: number; cover: number }>[] = [];
    for (const child of children) {
      const field = blended(child, date);
      if (!field.ok) return field;
      fields.push(field.value);
    }
    const shares = parent.counts.map(({ entry, count }) => apportion(count, children.map((child, q) => {
      const there = fields[q]!.get(entry.form.id)?.perM2 ?? 0;
      return cubeCellAreaM2(child, grounds.radiusM) * there * driftOf(grounds, entry.form, dirIn(child, 0.5, 0.5), cellSideM(grounds.radiusM, child.level));
    })));
    return succeeded(children.map((cell, q) => ({
      cell, areaM2: cubeCellAreaM2(cell, grounds.radiusM),
      counts: parent.counts.flatMap(({ entry }, f): Counted[] => shares[f]![q] ? [{ entry, count: shares[f]![q]! }] : []),
    })));
  };

  const sum = (cell: SphereCell, parts: readonly CellCrowd[]): CellCrowd => {
    const found = new Map<string, Counted>();
    for (const part of parts) for (const { entry, count } of part.counts) {
      const had = found.get(entry.form.id);
      found.set(entry.form.id, { entry: had?.entry ?? entry, count: (had?.count ?? 0) + count });
    }
    return { cell, areaM2: parts.reduce((a, p) => a + p.areaM2, 0), counts: [...found].sort(([a], [b]) => a < b ? -1 : 1).map(([, c]) => c) };
  };

  const crowd = (cell: SphereCell, date: Moment): Answer<CellCrowd> => crowds.getOrMake(`${cell.face}/${cell.level}/${cell.i}/${cell.j}@${date}`, (): Answer<CellCrowd> => {
    if (cell.level === base) return baseCrowd(cell, date);
    if (cell.level < base) {
      if (base - cell.level > COARSEST_STEPS) return { ok: false, error: { kind: 'outside-law', law: 'crowds', says: `Cells wider than ${det.pow2(COARSEST_STEPS)} base cells are summed by the life web, not counted here` } };
      const parts: CellCrowd[] = [];
      for (const child of childrenOf(cell)) {
        const part = crowd(child, date);
        if (!part.ok) return part;
        parts.push(part.value);
      }
      return succeeded(sum(cell, parts));
    }
    const parent = crowd({ face: cell.face, level: cell.level - 1, i: cell.i >> 1, j: cell.j >> 1 }, date);
    if (!parent.ok) return parent;
    const children = split(parent.value, date);
    if (!children.ok) return children;
    return succeeded(children.value[(cell.i & 1) + 2 * (cell.j & 1)]!);
  });

  return { base, side, crowd, census: grounds.census };
}

export type Placer = ReturnType<typeof placer>;
