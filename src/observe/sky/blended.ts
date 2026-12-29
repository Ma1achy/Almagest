import { failed, succeeded, type Result } from '../../core/result';
import { CATALOGUE_V } from '../../makers/cosmos/galaxy/scene/stellar/solar-neighbourhood';
import type { Moment } from '../../universe/time/clock';
import { between, centuries, julian, moonFor, planet, PLANET_NAMES, planetMagnitude, precess, sunFor, toEquatorial, toHorizontal, type Equatorial, type Horizontal, type Place, type PlanetName } from './ephemeris';
import { madeUpStars, realStars, type Star } from './stars';

export interface SkyStar extends Star, Horizontal {
  readonly origin: 'hipparcos' | 'procedural';
}

export interface SkyBody extends Horizontal {
  readonly id: 'sun' | 'moon' | PlanetName;
  readonly equatorial: Equatorial;
  readonly visualMag: number;
  readonly distanceKm?: number;
  readonly distanceAu?: number;
  readonly lit?: number;
}

export interface HomeSkySnapshot {
  readonly moment: Moment;
  readonly julianDay: number;
  readonly place: Place;
  readonly centre: Equatorial;
  readonly radiusDeg: number;
  readonly limitV: number;
  readonly handoverV: number;
  readonly stars: readonly SkyStar[];
  readonly realCount: number;
  readonly proceduralCount: number;
  readonly bodies: readonly SkyBody[];
}

export type HomeSkyFault = { readonly kind: 'invalid-sky-query'; readonly why: string };

export interface HomeSkyQuery {
  readonly place: Place;
  readonly moment: Moment;
  readonly centre: Equatorial;
  readonly radiusDeg: number;
  readonly limitV: number;
  readonly seed: number;
  readonly includeReal?: boolean;
}

// source: NASA Solar System Fact Sheet (apparent visual magnitudes at mean opposition/1 AU)
const SUN_V = -26.74;
const FULL_MOON_V = -12.74;

export function homeSkyAt(query: HomeSkyQuery): Result<HomeSkySnapshot, HomeSkyFault> {
  const { place, moment, centre, radiusDeg, limitV, seed, includeReal = true } = query;
  if (!Number.isFinite(radiusDeg) || radiusDeg <= 0 || radiusDeg > 180) {
    return failed({ kind: 'invalid-sky-query', why: 'radiusDeg must be between 0 and 180' });
  }
  if (!Number.isFinite(limitV) || limitV < -2 || limitV > 20) {
    return failed({ kind: 'invalid-sky-query', why: 'limitV must be between -2 and 20' });
  }
  const jd = julian(moment);
  const T = centuries(jd);
  const stars: SkyStar[] = [];
  let realCount = 0;

  if (includeReal) {
    const brightLimit = Math.min(limitV, CATALOGUE_V);
    for (const star of realStars()) {
      if (star.v > brightLimit) break;
      const nowEq = precess(star, T);
      if (between(nowEq, centre) > radiusDeg) continue;
      stars.push({ ...star, ...nowEq, ...toHorizontal(nowEq, place, jd), origin: 'hipparcos' });
      realCount++;
    }
  }

  let proceduralCount = 0;
  const procStart = includeReal ? CATALOGUE_V : -2;
  if (limitV > procStart) {
    for (const star of madeUpStars(centre, radiusDeg, procStart, limitV, seed)) {
      stars.push({ ...star, ...toHorizontal(star, place, jd), origin: 'procedural' });
      proceduralCount++;
    }
  }

  const sunPos = sunFor(place, jd);
  const moonPos = moonFor(place, jd);
  const moonMag = moonPos.lit > 1e-4 ? FULL_MOON_V - 2.5 * Math.log10(moonPos.lit) : 6;
  const bodies: SkyBody[] = [
    { id: 'sun', altDeg: sunPos.altDeg, azDeg: sunPos.azDeg, equatorial: sunPos.equatorial, visualMag: SUN_V },
    { id: 'moon', altDeg: moonPos.altDeg, azDeg: moonPos.azDeg, equatorial: moonPos.equatorial, visualMag: moonMag, distanceKm: moonPos.km, lit: moonPos.lit },
    ...PLANET_NAMES.map((name): SkyBody => {
      const seen = planet(name, T);
      const eq = toEquatorial(seen, T);
      return {
        id: name,
        ...toHorizontal(eq, place, jd),
        equatorial: eq,
        visualMag: planetMagnitude(name, seen),
        distanceAu: seen.distance,
      };
    }),
  ];

  return succeeded({
    moment,
    julianDay: jd,
    place,
    centre,
    radiusDeg,
    limitV,
    handoverV: CATALOGUE_V,
    stars,
    realCount,
    proceduralCount,
    bodies,
  });
}
