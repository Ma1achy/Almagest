import type { PlaceWeb } from './web';
import { smooth, sat } from '../../land/terrain/noise';
import { direction, faceOf } from '../../../core/math/geometry/cube';
import { two } from '../../../core/math/det';
import type { Spot } from '../../../universe/address/faces';

export interface SphereCell { readonly face: number; readonly level: number; readonly i: number; readonly j: number }

export interface CellSums {
  readonly areaM2: number;
  readonly plants: number;
  readonly animals: number;
  readonly biomassKg: number;
  readonly energyW: Readonly<Record<'producer' | 'eater' | 'hunter' | 'decomposer', number>>;
}

export function cubeCellAreaM2({ level, i, j }: SphereCell, radiusM: number): number {
  const n = 2 ** level, at = (k: number) => 2 * k / n - 1;
  // source: solid angle of a rectangle on a cube's face seen from its middle
  const corner = (u: number, v: number) => Math.atan(u * v / Math.sqrt(1 + u * u + v * v));
  return Math.max(0, (corner(at(i + 1), at(j + 1)) - corner(at(i), at(j + 1)) - corner(at(i + 1), at(j)) + corner(at(i), at(j))) * radiusM * radiusM);
}

export interface SurfaceCell {
  readonly cell: SphereCell;
  readonly spot: Spot;
  readonly areaM2: number;
}

export function surfaceCells(radiusM: number, level: number): SurfaceCell[] {
  const side = 2 ** level, cells: SurfaceCell[] = [];
  for (let face = 0; face < 6; face++) for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const cell = { face, level, i, j }, areaM2 = cubeCellAreaM2(cell, radiusM);
    cells.push({ cell, areaM2, spot: { direction: direction(face, (2 * i + 1) / side - 1, (2 * j + 1) / side - 1), cellM: Math.sqrt(areaM2) } });
  }
  return cells;
}

export const RESOURCE_SURVEY_LEVEL = 1;

export function surfaceCellIndex(up: Spot['direction'], level: number): number {
  const side = two(level), { face, u, v } = faceOf(up);
  const column = Math.min(side - 1, Math.floor((u + 1) * side / 2)), row = Math.min(side - 1, Math.floor((v + 1) * side / 2));
  return (face * side + row) * side + column;
}

export const isAnimal = ({ role }: { role: string }): boolean => role === 'eater' || role === 'hunter';

export function sumsOver(webs: readonly { readonly web: PlaceWeb; readonly areaM2: number }[]): CellSums {
  const over = (of: (web: PlaceWeb) => number) => webs.reduce((a, { web, areaM2 }) => a + of(web) * areaM2, 0);
  const count = (which: (record: PlaceWeb['species'][number]['record']) => boolean) => over(web => web.species.reduce((a, s) => which(s.record) ? a + s.densityPerM2 : a, 0));
  return {
    areaM2: over(() => 1), plants: count(r => r.role === 'producer'), animals: count(isAnimal), biomassKg: over(web => web.species.reduce((a, s) => a + s.biomassKgKm2 / 1e6, 0)),
    energyW: { producer: over(web => web.energyWm2.producer), eater: over(web => web.energyWm2.eater), hunter: over(web => web.energyWm2.hunter), decomposer: over(web => web.energyWm2.decomposer) },
  };
}

export function fireRisk({ place: { dry } }: PlaceWeb): number {
  // source: PRIOR, neither bare desert nor wet wood burns, nor anything under 12 % of oxygen (Belcher & McElwain 2008: 15 %)
  return !dry || dry.oxygenShare < 0.12 ? 0 : sat(smooth(0.08, 0.22, dry.wetness) * smooth(0.62, 0.34, dry.wetness) * smooth(4, 24, dry.warmestMonthC));
}
