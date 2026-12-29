import { failed, succeeded, type Result } from '../../../core/result';
import type { Support, VehicleRefusal, VehicleSite } from './parts';
import type { VehicleSize } from '../vehicles/size';

export interface HullAsk {
  readonly size: VehicleSize;
  readonly endWidthShare: number;
  readonly massKg: number;
  readonly gravityMS2: number;
  readonly water: NonNullable<VehicleSite['water']>;
}
export type ReadHull = (asked: HullAsk) => Result<{ readonly draughtM: number }, VehicleRefusal>;

export function waterSupport(
  support: Extract<Support, { kind: 'hull' | 'pressure-hull' }>, size: VehicleSize,
  site: VehicleSite, massKg: number, readHull: ReadHull,
): Result<{ readonly draughtM: number; readonly massKg: number }, VehicleRefusal> {
  const water = site.water;
  if (!water || water.depthM <= 0 || water.densityKgM3 <= 0 || water.iceCoverShare > 0)
    return failed({ kind: 'refused-vehicle', law: 'water', says: 'This vessel needs open liquid water.' });
  if (support.kind === 'hull') {
    const reading = readHull({ size, massKg, water, gravityMS2: site.gravityMS2, endWidthShare: support.endWidthShare });
    if (!reading.ok) return reading;
    const { draughtM } = reading.value;
    if (size.heightM - draughtM < support.freeboardM)
      return failed({ kind: 'refused-vehicle', law: 'buoyancy', says: 'The loaded hull has too little freeboard.',
        actual: size.heightM - draughtM, limit: support.freeboardM, unit: 'm' });
    return succeeded({ draughtM, massKg });
  }

  const draughtM = support.depthM + size.heightM / 2;
  const roofDepthM = support.depthM - size.heightM / 2;
  if (roofDepthM <= 0 || draughtM >= water.depthM)
    return failed({ kind: 'refused-vehicle', law: 'draught', says: 'The complete pressure hull must fit between the surface and the bed.',
      actual: draughtM, limit: water.depthM, unit: 'm' });
  // source: hydrostatic differential pressure at the deepest part of a shell equalized at the surface.
  const pressurePa = water.densityKgM3 * site.gravityMS2 * draughtM;
  if (pressurePa > support.collapsePressurePa)
    return failed({ kind: 'refused-vehicle', law: 'pressure', says: 'Pressure at this depth exceeds the tested collapse pressure.',
      actual: pressurePa, limit: support.collapsePressurePa, unit: 'Pa' });
  // source: Archimedes, rectangular closed pressure hull with adjustable ballast.
  const neutralMassKg = size.lengthM * size.widthM * size.heightM * water.densityKgM3;
  if (neutralMassKg < massKg || neutralMassKg > massKg + support.maxBallastKg)
    return failed({ kind: 'refused-vehicle', law: 'buoyancy', says: 'The ballast tanks cannot bring the submerged hull to neutral buoyancy.',
      actual: neutralMassKg - massKg, limit: support.maxBallastKg, unit: 'kg' });
  return succeeded({ draughtM, massKg: neutralMassKg });
}
