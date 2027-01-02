import { attempt, failed, succeeded, type Result } from '../../../../core/result';
import { seconds, steps, type Moment } from '../../../../universe/time/clock';
import { share, type Common } from '../../../../universe/common';
import { origins, type Law as OriginLaw, type Origin } from '../../../../universe/web/origins';
import { PHYSICS } from '../constants';
import { DEFAULT_HUNTER_LETHAL_N2_BAR, evaluateHostSuitability, lawsWithDose, ruleStarOf, type StarHost } from '../spread/host';
import { outbreak } from '../spread/outbreak';
import { LAW, type Course, type RuleStar } from '../rules';
import type { Vec3 } from './surface-noise';

export const STAR_LIFE_ORIGINS_LAW: OriginLaw = { name: 'star-life.origins', cellPc: LAW.cube, windowS: LAW.span * PHYSICS.julianYearS, many: LAW.births };
export const MAX_OUTBREAK_REACH_PC = LAW.far;
export const MAX_OUTBREAK_DURATION_YEARS = 2 * LAW.span;

export const NEIGHBOURS_NEEDED_PC = 2 * LAW.far;

export type SpreadFault = { readonly kind: 'origins-range-exceeded'; readonly reachPc: number; readonly lookbackS: number; readonly message: string }
  | { readonly kind: 'neighbours-not-known'; readonly outbreaks: number; readonly needPc: number; readonly knownPc: number };

export function queryNearbyOrigins(galaxySeed: number, positionPc: Vec3, now: Moment, how: Common, reachPc: number = MAX_OUTBREAK_REACH_PC, lookbackYears: number = MAX_OUTBREAK_DURATION_YEARS): Result<readonly Origin[], SpreadFault> {
  if (share(how.imagined) <= 0) return succeeded([]);
  const lookbackS = lookbackYears * PHYSICS.julianYearS;
  return attempt(() => origins(galaxySeed, STAR_LIFE_ORIGINS_LAW, positionPc, reachPc, now, lookbackS, how), thrown => ({ kind: 'origins-range-exceeded', reachPc, lookbackS, message: String(thrown) }));
}

// source: light needs a parsec over c
export const retardedMomentAtObserver = (observerMoment: Moment, distancePc: number): Moment =>
  distancePc > 0 ? observerMoment - steps(distancePc * PHYSICS.parsecM / PHYSICS.speedOfLightMps) : observerMoment;

export interface SpreadArrival { readonly course: Course; readonly year: number }
export interface PlacedHost { readonly host: StarHost; readonly positionPc: Vec3 }
export interface StarSpreadAsk {
  readonly galaxySeed: number;
  readonly starPositionPc: Vec3;
  readonly host: StarHost;
  readonly neighbours: readonly PlacedHost[];
  readonly neighboursWithinPc: number;
  readonly moment: Moment;
  readonly how: Common;
  readonly lethalNitrogenBar?: number;
}

const farFrom = ([x, y, z]: readonly [number, number, number], star: RuleStar): number => Math.hypot(star.x - x, star.y - y, star.z - z);

export function spreadToStarAt(ask: StarSpreadAsk, knownOrigins?: readonly Origin[]): Result<SpreadArrival | undefined, SpreadFault> {
  const lethalBar = ask.lethalNitrogenBar ?? DEFAULT_HUNTER_LETHAL_N2_BAR, laws = lawsWithDose(lethalBar);
  if (!evaluateHostSuitability(ask.host, ask.how, lethalBar).canHostShelledLife) return succeeded(undefined);
  const found = knownOrigins ? succeeded(knownOrigins) : queryNearbyOrigins(ask.galaxySeed, ask.starPositionPc, ask.moment, ask.how);
  if (!found.ok) return found;
  if (!found.value.length) return succeeded(undefined);
  if (ask.neighboursWithinPc < NEIGHBOURS_NEEDED_PC) return failed({ kind: 'neighbours-not-known', outbreaks: found.value.length, needPc: NEIGHBOURS_NEEDED_PC, knownPc: ask.neighboursWithinPc });
  const all = [{ host: ask.host, positionPc: ask.starPositionPc }, ...ask.neighbours].sort((a, b) => a.host.starSeed - b.host.starSeed);
  const stars = all.map(s => ruleStarOf(s.host, s.positionPc));
  const cradles = stars.filter((_, i) => evaluateHostSuitability(all[i]!.host, ask.how, lethalBar).canOriginateShelledLife);
  let earliest: SpreadArrival | undefined, landed = Infinity;
  for (const origin of found.value) {
    const cradle = cradles.reduce<RuleStar | undefined>((best, s) => !best || farFrom(origin.at, s) < farFrom(origin.at, best) ? s : best, undefined);
    if (!cradle) continue;
    const year = seconds(ask.moment - origin.born) / PHYSICS.julianYearS, course = outbreak(stars, cradle, 0, origin.seed, laws).courses.get(ask.host.starSeed);
    if (!course || course.t0 > year || course.t0 - year >= landed) continue;
    landed = course.t0 - year;
    earliest = { course, year };
  }
  return succeeded(earliest);
}
