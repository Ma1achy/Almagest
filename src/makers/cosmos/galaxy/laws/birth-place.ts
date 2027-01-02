import * as det from '../../../../core/math/det';
import { YEAR_S, seconds, type Moment } from '../../../../universe/time/clock';
import { patternAt, type GalaxyLaws } from './face';
import type { Vec3Kpc } from './types';

const MYR_S = 1e6 * YEAR_S;

export function placeOfCensus(laws: GalaxyLaws, at: readonly [number, number, number], moment: Moment): Vec3Kpc {
  const k = laws.structure.units.kpcPerUnit;
  const { turnRad } = patternAt(laws, seconds(moment - laws.record.referenceMoment) / MYR_S);
  const c = det.cos(-turnRad), s = det.sin(-turnRad);
  return [(at[0] * c - at[1] * s) * k, (at[0] * s + at[1] * c) * k, at[2] * k];
}
