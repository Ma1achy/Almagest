import * as det from '../../../../../core/math/det';
import { gasConstantJMolK } from '../../../../../core/physics/constants';
import type { InsideProfile } from '../../../../../makers/cosmos/interiors/records';
import { giantWarmthAtBar, type GiantAir } from '../../../../../makers/land/weather/giant/mean';
import type { GiantRecord } from '../../../../../makers/land/weather/records';
import type { Vector3 } from '../../../../../core/physics/light/sunlight';

export interface Level {
  readonly bar: number;
  readonly altitudeM: number;
  readonly warmthK: number;
  readonly densityKgM3: number;
}

// source: above a kilobar hydrogen is no ideal gas; over the next decade of pressure the density goes over to that of the inside.
const IDEAL_TO_BAR = 1000;

function insideDensity(profile: InsideProfile, pressurePa: number): number {
  const { pressurePa: all, densityKgM3, count } = profile.grid;
  let i = count - 1;
  while (i > 0 && all[i]! < pressurePa) i--;
  if (i === count - 1) return densityKgM3[i]!;
  const share = (pressurePa - all[i + 1]!) / (all[i]! - all[i + 1]!);
  return densityKgM3[i + 1]! + (densityKgM3[i]! - densityKgM3[i + 1]!) * Math.min(1, Math.max(0, share));
}

export function densityAt(profile: InsideProfile, air: GiantAir, bar: number, warmthK: number): number {
  const ideal = bar * 1e5 * air.molarKg / (gasConstantJMolK * warmthK);
  if (bar <= IDEAL_TO_BAR) return ideal;
  const share = Math.min(1, det.log10(bar / IDEAL_TO_BAR));
  return ideal * det.pow(insideDensity(profile, bar * 1e5) / ideal, share);
}

const PER_DECADE = 40;

export function levelAt(record: GiantRecord, air: GiantAir, profile: InsideProfile, direction: Vector3, bar: number): Level {
  const decades = det.log10(bar), steps = Math.max(1, Math.ceil(Math.abs(decades) * PER_DECADE)), step = decades / steps;
  let altitudeM = 0;
  for (let i = 0; i < steps; i++) {
    const mid = det.pow10((i + 0.5) * step);
    const density = densityAt(profile, air, mid, giantWarmthAtBar(record, air, direction, mid));
    // source: hydrostatic balance, dz = -dP / (rho g), with dP = P ln 10 dlog10 P.
    altitudeM -= mid * 1e5 * Math.LN10 * step / (density * air.gravityMS2);
  }
  const warmthK = giantWarmthAtBar(record, air, direction, bar);
  return { bar, altitudeM, warmthK, densityKgM3: densityAt(profile, air, bar, warmthK) };
}
