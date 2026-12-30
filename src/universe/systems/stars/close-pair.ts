import { gravityM3KgS2 as G, kepler3 } from '../../../core/physics/orbits/period';
import { lightSpeedMS, stefanWm2K4 } from '../../../core/physics/constants';
import { lobe } from '../../../core/physics/orbits/roche';
import * as det from '../../../core/math/det';
import { failed, succeeded, type Result } from '../../../core/result';
import { SUN_KG, SUN_M } from '../record';
import { grownOver } from './remnant';
import { whiteDwarf } from './cooling';

const YEAR_S = 31557600, DAY_S = 86400, GYR_YEARS = 1e9;
// source: Stepien 2006 (Acta Astron. 56, 199), winds brake a close pair: dH/dt = -4.9e41 (R1^2 M1 + R2^2 M2) / P, cgs a year, suns and days
const BRAKING = 4.9e34;
// source: stars under some 1.3 suns have winds that brake them (Kraft 1967)
const BRAKED_SUNS = 1.3;
// source: ESTIMATE, the two spill from the outer point when they are a fifth wider than their lobes
const SPILLS = 1.2;
// source: Zorotovic et al. 2010 (A&A 520, A86), share of the orbit's energy that lifts the envelope; lambda ESTIMATE
const LIFTS = .25, BOUND = .5;
// source: Ivanova et al. 2013 (A&ARv 21, 59), the plunge takes some ten rounds to years; twenty is ours
const PLUNGE_ROUNDS = 20;
// source: chosen here, a core just bared is taken as a million years on its way of cooling
const BARE_GYR = .001;

export type PairStage = 'two stars' | 'one fills its lobe' | 'in contact' | 'one shared envelope' | 'one star';
export interface PairStar { readonly massKg: number; readonly radiusM: number; readonly luminosityW: number }
export interface PairStart {
  readonly ageGyr: number;
  readonly stars: readonly [PairStar, PairStar];
  readonly separationM: number;
  readonly grown?: { readonly radiusM: (ageGyr: number) => number; readonly coreKg: number; readonly untilGyr: number };
}
export interface Surface { readonly radiusM: number; readonly temperatureK: number }
export interface PairNow {
  readonly stage: PairStage;
  readonly ageGyr: number;
  readonly separationM: number;
  readonly periodS: number;
  readonly massesKg: readonly number[];
  readonly surfaces: readonly Surface[];
  readonly envelope?: Surface & { readonly lostShare: number };
}
export interface PairDates { readonly fillsGyr: number | null; readonly contactGyr: number | null; readonly envelopeGyr: number | null; readonly oneGyr: number | null }
export interface ClosePair { readonly dates: PairDates; readonly ends: 'two stars' | 'one star'; at(ageGyr: number): PairNow }
export type PairFault = { readonly kind: 'not-a-pair'; readonly says: string };

const warmth = (luminosityW: number, areaM2: number) => det.pow(luminosityW / (stefanWm2K4 * areaM2), .25);
const own = (s: PairStar, radiusM = s.radiusM): Surface => ({ radiusM, temperatureK: warmth(s.luminosityW, 4 * Math.PI * radiusM * radiusM) });
const both = (luminosityW: number, a: number, b: number): [Surface, Surface] => {
  const temperatureK = warmth(luminosityW, 4 * Math.PI * (a * a + b * b));
  return [{ radiusM: a, temperatureK }, { radiusM: b, temperatureK }];
};

interface Shrink { at(sinceGyr: number): number; reaches(separationM: number): number }
function shrink([p, q]: readonly [PairStar, PairStar], start: number): Shrink {
  const total = p.massKg + q.massKg, m = p.massKg / SUN_KG, n = q.massKg / SUN_KG;
  if (Math.max(m, n) < BRAKED_SUNS) {
    const momentum = p.massKg * q.massKg / total * Math.sqrt(G * total * start), days = kepler3(start, total) / DAY_S;
    const loss = BRAKING * (det.whole(p.radiusM / SUN_M, 2) * m + det.whole(q.radiusM / SUN_M, 2) * n);
    const gyr = det.whole(momentum, 4) / (4 * loss * det.whole(momentum / det.cbrt(days), 3)) / GYR_YEARS;
    return { at: t => start * Math.sqrt(Math.max(0, 1 - t / gyr)), reaches: a => gyr * Math.max(0, 1 - det.whole(a / start, 2)) };
  }
  // source: Peters 1964, a circular orbit losing to waves of gravity: a^4 falls evenly
  const rate = 256 / 5 * det.whole(G, 3) * p.massKg * q.massKg * total / det.whole(lightSpeedMS, 5);
  const gyr = det.whole(start, 4) / rate / YEAR_S / GYR_YEARS;
  return { at: t => start * det.pow(Math.max(0, 1 - t / gyr), .25), reaches: a => gyr * Math.max(0, 1 - det.whole(a / start, 4)) };
}

function first(from: number, to: number, holds: (gyr: number) => boolean): number | null {
  if (holds(from)) return from;
  let low = from;
  for (let i = 1; i <= 4000; i++) {
    let high = from + (to - from) * i / 4000;
    if (holds(high)) {
      for (let k = 0; k < 60; k++) { const middle = (low + high) / 2; if (holds(middle)) high = middle; else low = middle; }
      return high;
    }
    low = high;
  }
  return null;
}

export function closePair(start: PairStart): Result<ClosePair, PairFault> {
  const [p, q] = start.stars, a0 = start.separationM, total = p.massKg + q.massKg, born = start.ageGyr;
  if (!(p.massKg > 0 && q.massKg > 0 && p.radiusM > 0 && q.radiusM > 0)) return failed({ kind: 'not-a-pair', says: 'A pair needs two stars with a mass and a size' });
  if (!(a0 > p.radiusM + q.radiusM)) return failed({ kind: 'not-a-pair', says: 'Give a distance wider than the two stars' });
  const way = shrink(start.stars, a0), room = [lobe(p.massKg / q.massKg), lobe(q.massKg / p.massKg)] as const;
  const fillsAt = Math.max(p.radiusM / room[0], q.radiusM / room[1]), touchesAt = Math.min(p.radiusM / room[0], q.radiusM / room[1]);
  const fillsGyr = born + way.reaches(fillsAt), contactGyr = born + way.reaches(touchesAt), spillsGyr = born + way.reaches(touchesAt / SPILLS);
  const grown = start.grown, swelling = grown ? first(born, Math.min(grown.untilGyr, fillsGyr), t => grown.radiusM(t) >= room[0] * way.at(t - born)) : null;
  const orbit = (a: number) => ({ separationM: a, periodS: kepler3(a, total), massesKg: [p.massKg, q.massKg] });
  const apart = (ageGyr: number): PairNow => ({ stage: 'two stars', ageGyr, ...orbit(way.at(Math.max(0, ageGyr - born))), surfaces: [own(p, grown ? grown.radiusM(ageGyr) : p.radiusM), own(q)] });
  const light = p.luminosityW + q.luminosityW;
  const merged = (ageGyr: number, massKg: number, radiusM: number): PairNow => ({
    stage: 'one star', ageGyr, separationM: 0, periodS: 0, massesKg: [massKg],
    surfaces: [{ radiusM, temperatureK: warmth(light, 4 * Math.PI * radiusM * radiusM) }],
  });

  if (grown && swelling !== null && grownOver(grown.radiusM(swelling), p.massKg / SUN_KG) && p.massKg / q.massKg > .8) {
    const donorM = grown.radiusM(swelling), aIn = way.at(swelling - born), core = grown.coreKg, envelopeKg = p.massKg - core;
    const after = core * q.massKg / 2 / (p.massKg * envelopeKg / (LIFTS * BOUND * donorM) + p.massKg * q.massKg / (2 * aIn));
    const bare = whiteDwarf(core / SUN_KG, BARE_GYR), coreM = bare.radiusSuns * SUN_M, merges = q.radiusM >= lobe(q.massKg / core) * after || coreM >= lobe(core / q.massKg) * after;
    const lastM = merges ? coreM + q.radiusM : after, plungeGyr = PLUNGE_ROUNDS * kepler3(aIn, total) / YEAR_S / GYR_YEARS, endGyr = swelling + plungeGyr;
    const survivorKg = merges ? total : core + q.massKg;
    return succeeded({
      dates: { fillsGyr: swelling, contactGyr: null, envelopeGyr: swelling, oneGyr: merges ? endGyr : null }, ends: merges ? 'one star' : 'two stars',
      at: (ageGyr): PairNow => {
        if (ageGyr < swelling) return apart(ageGyr);
        const done = Math.min(1, (ageGyr - swelling) / plungeGyr), eased = done * done * (3 - 2 * done);
        if (done < 1) {
          const a = aIn * det.pow(lastM / aIn, eased), lostShare = merges ? 0 : eased;
          return { stage: 'one shared envelope', ageGyr, separationM: a, periodS: kepler3(a, total), massesKg: [p.massKg - envelopeKg * lostShare, q.massKg], surfaces: [own(q)], envelope: { ...own(p, donorM * (1 + eased)), lostShare } };
        }
        if (merges) return merged(ageGyr, survivorKg, donorM);
        return { stage: 'two stars', ageGyr, separationM: after, periodS: kepler3(after, core + q.massKg), massesKg: [core, q.massKg], surfaces: [{ radiusM: coreM, temperatureK: bare.temperatureK }, own(q)] };
      },
    });
  }

  return succeeded({
    dates: { fillsGyr, contactGyr, envelopeGyr: null, oneGyr: spillsGyr }, ends: 'one star',
    at(ageGyr): PairNow {
      if (ageGyr >= spillsGyr) return merged(ageGyr, total, det.cbrt(det.whole(p.radiusM, 3) + det.whole(q.radiusM, 3)));
      if (ageGyr < fillsGyr) return apart(ageGyr);
      const a = way.at(Math.max(0, ageGyr - born)), filled = [room[0] * a, room[1] * a] as const;
      if (ageGyr < contactGyr) return { stage: 'one fills its lobe', ageGyr, ...orbit(a), surfaces: [own(p, Math.min(p.radiusM, filled[0])), own(q, Math.min(q.radiusM, filled[1]))] };
      const swollen = Math.min(SPILLS, touchesAt / a);
      return { stage: 'in contact', ageGyr, ...orbit(a), surfaces: both(light, filled[0] * swollen, filled[1] * swollen) };
    },
  });
}
