/** Where the groups of a star like the Sun stand, without what draws them (sun.ts). */
import { DAY, SUN_K, SUN_M } from '../../../universe/systems/record';
import { groupsClock, LAID, starNow } from '../../../makers/field/star/poles';
import { seconds, window, type Moment } from '../../../universe/time/clock';
import type { V3 } from '../../../core/light/sunlight';
import type { Sphere } from '../../../engine/worlds/scene';
import { spotsSeen, type Spot } from './spots';
import { starPairs } from '../../../makers/field/star/sun-groups';
import { sunLaws, type SunStar, type SunNow } from '../../../makers/field/star/sun-rows';

/** The star's record for the study's laws. */
export function sunStar(s: Sphere): SunStar {
  return { seed: s.star!.seed, teff: s.temperatureK, logg: Math.log10(100 * s.star!.gravity), radius: s.radiusM / SUN_M, lum: (s.radiusM / SUN_M) ** 2 * (s.temperatureK / SUN_K) ** 4, period: s.star!.day / DAY };
}
/** Dwarfs whose outer layer boils, down to where the study's red dwarf has rules of its own [A: 3700 K]. */
export const sunLike = (s: Sphere) => !!s.star && s.temperatureK > 3700 && s.star.gravity > 30 && sunLaws(sunStar(s)).convective > .5;
export { LAID };
/** The clock of its groups. */
export const groupsAt = (s: Sphere, t: Moment): Moment => groupsClock(t, sunLaws(sunStar(s)), s.star!.cycle === undefined ? undefined : { cycle: s.star!.cycle, since: s.star!.since });
/** The groups of spots as flares take them, widest first: the middle of a pair, and the radius of one of its two spots. In a quiet time with none, those star.ts would have, so that no flare is lost. */
export function sunSpots(s: Sphere, at: Moment): Spot[] {
  const t = groupsAt(s, at);
  const star = sunStar(s), pairs = starPairs(star.seed, seconds(window(t, LAID).number * LAID) / DAY, sunLaws(star)), out = pairs.map(p => { const m = p.plus.map((x, i) => x + p.minus[i]!) as V3, l = Math.hypot(...m); return { at: m.map(x => x / l) as V3, radius: Math.sqrt(2 * p.area) }; }).sort((a, b) => b.radius - a.radius);
  return out.length ? out : spotsSeen(s.star!, s.temperatureK, at).spots;
}

export const SUN_POLES = 1536;
export function sunNow(s: Sphere, at: Moment): SunNow {
  const now = starNow(sunStar(s), groupsAt(s, at));

  if (now.poles.length > SUN_POLES) now.poles = [...now.poles].sort((a, b) => Math.abs(b.q) - Math.abs(a.q)).slice(0, SUN_POLES);
  return now;
}
