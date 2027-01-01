import { exp, hypot } from '../../../../../core/math/det';
import type { Vector3 } from '../../../../../core/math/vec';
import { clamp, dot, len, noise, sat, scale, shown, smooth } from '../../../terrain/noise';
import { smoothAt } from '../crust';
import { CLIMATE_SIDE, daylight, lapse, readAt, type Air } from '../globe';
import type { Planet } from '../record';
import { warmerBySlope } from '../../../../../core/physics/matter/weather/hill-climate';
import { vapourShare } from '../../../../../core/physics/matter/vapour';
import type { Forming, Living, LivingSheet } from './relief';

// source: makers/land/terrain/history/conditions.ts; what a wet place loses under the Earth's light, m/yr
export const takes = (T: number) => 1.0 * exp(0.07 * clamp(T - 288, -60, 25));
export function grows(T: number, moist: number, tan: number, alive: boolean): { wood: number; grass: number; snow: number } {
  const steep = smooth(1.15, 0.55, tan), warm = smooth(269, 279, T), snow = smooth(271, 263, T) * smooth(1.6, 0.8, tan) * smooth(0.02, 0.3, moist + 0.2);
  if (!alive) return { wood: 0, grass: 0, snow };
  return { wood: warm * smooth(272, 280, T) * smooth(0.45, 1.1, moist) * steep, grass: warm * smooth(0.12, 0.55, moist) * steep, snow };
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

// source: OURS, the mean way to the suns over a day and a year lies in the plane of the equator, on the side of the place; on a world that holds still it is one way
function slopeWarmthK(w: Living | Forming, air: Air, d: Vector3, rise: Vector3, tan: number): number {
  if (!(tan > 0)) return 0;
  const { planet: p } = w, around = hypot(d[0], d[1]) || 1, sun = p.still ? [1, 0, 0] as const : [d[0] / around, d[1] / around, 0] as const;
  const flat = dot(d, [...sun]), faces = (flat - dot(rise, [...sun])) / hypot(1, tan);
  return warmerBySlope(air.seasonal.record.sky.suns.reduce((sum, { fluxWm2 }) => sum + fluxWm2, 0), faces, flat, p.pressure);
}

const losesAt = (air: Air, p: Planet, d: Vector3, T: number): number => smoothAt(air.thirst, CLIMATE_SIDE, d, readAt) * vapourShare(T, p.pressure);

const SPREADS = [[0, 0.5], [-1.2, 0.25], [1.2, 0.25]] as const;
const slopesAbout = (tan: number, lost: number) => { const spread = Math.sqrt(lost / 2 + 0.0016); return SPREADS.map(([wide, share]) => [Math.abs(tan + wide * spread), share] as const); };
const rockOn = (slopes: ReturnType<typeof slopesAbout>) => slopes.reduce((rock, [t, k]) => rock + k * smooth(0.55, 1.05, t), 0);
export const bareRock = (tan: number, lost: number): number => rockOn(slopesAbout(tan, lost));

export const growing = (w: Living, ...where: [d: Vector3, s: LivingSheet, i: number, rise: Vector3, texel: number]): Growing => growingUnder(w, w.globe, ...where);
export function growingUnder(w: Living | Forming, air: Air, d: Vector3, s: LivingSheet, i: number, rise: Vector3, texel: number): Growing {
  const p = w.planet, h = (s.reliefM ?? s.h)[i]!, seed = p.seed, tan = len(rise), q = scale(d, w.radiusM), alive = (p.gases.o2 ?? 0) > 0.02;
  const fine = (l: number, k: number) => shown(l, texel) * noise(q[0] / l, q[1] / l, q[2] / l, seed + k);
  const T = s.warm[i]! - lapse(p) * Math.max(h, 0) + slopeWarmthK(w, air, d, rise, tan), R = s.rain[i]!, damp = s.damp[i]!, losesM = Math.max(losesAt(air, p, d, T), 0.05), moist = R / losesM * clamp(1 - VALLEYS * s.crest[i]!, 0.3, 2) + 0.8 * damp + 0.15 * fine(420, 804);
  const slopes = slopesAbout(tan, s.lost[i]!), rock = rockOn(slopes);
  let wood = 0, grass = 0, snow = 0;
  for (const [t, k] of slopes) { const g = grows(T, moist, t, alive); wood += k * g.wood; grass += k * g.grass; snow += k * g.snow; }
  const whole = sat(0.92 + 0.35 * fine(900, 805) + 0.3 * fine(170, 806));
  if (h < 0 || s.water[i]! > 0.5) wood = grass = 0;
  if (p.still) { const day = daylight(p, d); wood *= day; grass *= day; }
  return { T, R, losesM, moist, damp, tan, wood: wood * whole, grass: grass * sat(0.8 + 0.3 * fine(260, 807)), snow, rock, whole };
}
