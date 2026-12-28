import { DAY, SUN_K, SUN_M } from '../../../../universe/systems/record';
import { groupsClock, LAID, starNow } from '../../../../makers/cosmos/magnetism/star/poles';
import { seconds, window, type Moment } from '../../../../universe/time/clock';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { Sphere } from '../../../../engine/simulate/worlds/scene';
import { spotsSeen, type Spot } from '../../../../makers/cosmos/magnetism/star/spots';
import { starPairs } from '../../../../makers/cosmos/magnetism/star/sun-groups';
import { sunLaws, type SunStar, type SunNow } from '../../../../makers/cosmos/magnetism/star/sun-rows';

export function sunStar(s: Sphere): SunStar {
  return { seed: s.star!.seed, teff: s.temperatureK, logg: Math.log10(100 * s.star!.gravity), radius: s.radiusM / SUN_M, lum: (s.radiusM / SUN_M) ** 2 * (s.temperatureK / SUN_K) ** 4, period: s.star!.day / DAY };
}
// source: ESTIMATE, 3700 K dwarf-convection cutoff
export const sunLike = (s: Sphere) => !!s.star && s.temperatureK > 3700 && s.star.gravity > 30 && sunLaws(sunStar(s)).convective > .5;
export { LAID };
export const groupsAt = (s: Sphere, t: Moment): Moment => groupsClock(t, sunLaws(sunStar(s)), s.star!.cycle === undefined ? undefined : { cycle: s.star!.cycle, since: s.star!.since });
export function sunSpots(s: Sphere, at: Moment): Spot[] {
  const t = groupsAt(s, at);
  const star = sunStar(s), pairs = starPairs(star.seed, seconds(window(t, LAID).number * LAID) / DAY, sunLaws(star)), out = pairs.map(p => { const m = p.plus.map((x, i) => x + p.minus[i]!) as Vector3, l = Math.hypot(...m); return { at: m.map(x => x / l) as Vector3, radius: Math.sqrt(2 * p.area) }; }).sort((a, b) => b.radius - a.radius);
  return out.length ? out : spotsSeen(s.star!, s.temperatureK, at).spots;
}

export const SUN_POLES = 1536;
export function sunNow(s: Sphere, at: Moment): SunNow {
  const now = starNow(sunStar(s), groupsAt(s, at));

  if (now.poles.length > SUN_POLES) now.poles = [...now.poles].sort((a, b) => Math.abs(b.q) - Math.abs(a.q)).slice(0, SUN_POLES);
  return now;
}
