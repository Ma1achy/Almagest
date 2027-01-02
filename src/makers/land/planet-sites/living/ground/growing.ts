import { normalStep } from '../../../../../core/math/integration/normal-step';
import { exp } from '../../../../../core/math/det';
import type { Vector3 } from '../../../../../core/math/vec';
import { clamp, len, noise, sat, scale, shown, smooth } from '../../../terrain/noise';
import { smoothAt } from '../crust';
import { CLIMATE_SIDE, daylight, lapse, readAt, type Air } from '../globe';
import type { Planet } from '../record';
import { slopeWarmthK } from './slope-warmth';
import { vapourShare } from '../../../../../core/physics/matter/vapour';
import type { Forming, Living, LivingSheet } from './relief';

// source: makers/land/terrain/history/conditions.ts; what a wet place loses under the Earth's light, m/yr
export const takes = (T: number) => 1.0 * exp(0.07 * clamp(T - 288, -60, 25));
// source: the slope projected along the resolved gradient has half the isotropic variance. Both tails contribute to the absolute slope.
function steepShare(start: number, end: number, tan: number, spread: number): number {
  return normalStep(start, end, tan, spread) + normalStep(start, end, -tan, spread);
}

export function grows(T: number, moist: number, tan: number, alive: boolean) {
  return coverAt(T, moist, tan, alive, 0, 0, T);
}

function coverAt(meanK: number, moist: number, tan: number, alive: boolean, slopes: number, spreadK: number, seaK: number) {
  const cold = normalStep(-271, -263, -meanK, spreadK, -seaK);
  const snow = cold * (1 - steepShare(0.8, 1.6, tan, slopes)) * smooth(0.02, 0.3, moist + 0.2);
  if (!alive) return { wood: 0, grass: 0, snow };
  const gentle = 1 - steepShare(0.55, 1.15, tan, slopes);
  let trees = 0, grass = 0;
  for (const [z, part] of HIDDEN) {
    const warmth = Math.min(seaK, meanK + z * spreadK);
    const warm = part * smooth(269, 279, warmth);
    trees += warm * smooth(272, 280, warmth);
    grass += warm;
  }
  return { wood: trees * smooth(0.45, 1.1, moist) * gentle, grass: grass * smooth(0.12, 0.55, moist) * gentle, snow };
}

export interface Growing {
  T: number;
  R: number;
  losesM: number;
  moist: number;
  damp: number;
  tan: number;
  wood: number;
  grass: number;
  snow: number;
  rock: number;
  whole: number;
}
// source: ESTIMATE, a crest one spread high keeps two thirds of the water that falls on level ground, a hollow as much more (Beven & Kirkby 1979 name the cause); in the mean none is made
const VALLEYS = 0.35;

const losesAt = (air: Air, p: Planet, d: Vector3, T: number): number => smoothAt(air.thirst, CLIMATE_SIDE, d, readAt) * vapourShare(T, p.pressure);

// source: Abramowitz & Stegun 25.4.46, the three-point Gauss-Hermite rule for a normal spread: nodes 0 and +-sqrt(3) standard deviations, weights 2/3 and 1/6
const HIDDEN = [[-Math.sqrt(3), 1 / 6], [0, 2 / 3], [Math.sqrt(3), 1 / 6]] as const;
const slopeSpread = (lost: number) => Math.sqrt(lost / 2);
export const bareRock = (tan: number, lost: number): number => steepShare(0.55, 1.05, tan, slopeSpread(lost));

export const growing = (w: Living, ...where: [d: Vector3, s: LivingSheet, i: number, rise: Vector3, texel: number]): Growing => growingUnder(w, w.globe, ...where);
export function growingUnder(w: Living | Forming, air: Air, d: Vector3, s: LivingSheet, i: number, rise: Vector3, texel: number): Growing {
  const p = w.planet, h = (s.reliefM ?? s.h)[i]!, seed = p.seed, tan = len(rise), q = scale(d, w.radiusM), alive = (p.gases.o2 ?? 0) > 0.02;
  const fine = (l: number, k: number) => shown(l, texel) * noise(q[0] / l, q[1] / l, q[2] / l, seed + k);
  const colder = lapse(p), seaK = s.warm[i]! + slopeWarmthK(w, air, d, s, i, rise, texel);
  const T = seaK - colder * Math.max(h, 0), R = s.rain[i]!, damp = s.damp[i]!;
  const losesM = Math.max(losesAt(air, p, d, T), 0.05);
  const moist = R / losesM * clamp(1 - VALLEYS * s.crest[i]!, 0.3, 2) + 0.8 * damp + 0.15 * fine(420, 804);
  const slopes = slopeSpread(s.lost[i]!), rock = bareRock(tan, s.lost[i]!);
  const meanK = seaK - colder * (h + (s.hiddenM?.[i] ?? 0)), spreadK = colder * (s.spreadM?.[i] ?? 0);
  let { wood, grass, snow } = coverAt(meanK, moist, tan, alive, slopes, spreadK, seaK);
  const whole = sat(0.92 + 0.35 * fine(900, 805) + 0.3 * fine(170, 806));
  if (h < 0 || s.water[i]! > 0.5) wood = grass = 0;
  if (p.still) { const day = daylight(p, d); wood *= day; grass *= day; }
  return { T, R, losesM, moist, damp, tan, wood: wood * whole, grass: grass * sat(0.8 + 0.3 * fine(260, 807)), snow, rock, whole };
}
