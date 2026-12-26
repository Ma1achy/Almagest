/** Where the groups of a star like the Sun stand, without what draws them (sun.ts). */
import { DAY, SUN_K, SUN_M } from '../../universe/systems/record';
import { seconds, steps, window, type Moment } from '../../universe/clock';
import type { V3 } from '../../core/sunlight';
import type { Sphere } from '../../engine/body/scene';
import { spotsSeen, type Spot } from './spots';
import { starPairs } from './sun-groups';
import { sunLaws, type SunStar } from './sun-rows';

/** The star's record for the study's laws. */
export function sunStar(s: Sphere): SunStar {
  return { seed: s.star!.seed, teff: s.temperatureK, logg: Math.log10(100 * s.star!.gravity), radius: s.radiusM / SUN_M, lum: (s.radiusM / SUN_M) ** 2 * (s.temperatureK / SUN_K) ** 4, period: s.star!.day / DAY };
}
/** Dwarfs whose outer layer boils, down to where the study's red dwarf has rules of its own [A: 3700 K]. */
export const sunLike = (s: Sphere) => !!s.star && s.temperatureK > 3700 && s.star.gravity > 30 && sunLaws(sunStar(s)).convective > .5;
/** Groups are laid out anew each quarter of an hour of the clock. */
export const LAID = steps(900);
/** The clock of its groups: a kept star's stands `cycle` of its cycle and three days in at its record's moment, as the study's pictures do (scenes.py, `sun`). */
export const groupsAt = (s: Sphere, t: Moment): Moment => s.star!.cycle === undefined ? t : t - (s.star!.since ?? 0n) + steps((s.star!.cycle * sunLaws(sunStar(s)).cycle + 3) * DAY);
/** The groups of spots as flares take them, widest first: the middle of a pair, and the radius of one of its two spots. In a quiet time with none, those star.ts would have, so that no flare is lost. */
export function sunSpots(s: Sphere, at: Moment): Spot[] {
  const t = groupsAt(s, at);
  const star = sunStar(s), pairs = starPairs(star.seed, seconds(window(t, LAID).number * LAID) / DAY, sunLaws(star)), out = pairs.map(p => { const m = p.plus.map((x, i) => x + p.minus[i]!) as V3, l = Math.hypot(...m); return { at: m.map(x => x / l) as V3, radius: Math.sqrt(2 * p.area) }; }).sort((a, b) => b.radius - a.radius);
  return out.length ? out : spotsSeen(s.star!, s.temperatureK, at).spots;
}
