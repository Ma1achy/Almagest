import * as det from '../../../../core/math/det';
import { byName, draw } from '../../../../core/random/chain';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { InsideProfile } from '../../../cosmos/interiors/records';
import type { AuroralOval, FieldModel, StellarWindSample } from '../../../cosmos/magnetism/records';
import { ownSeed, stars, SUN_M, type Body, type StarSystem } from '../../../../universe/systems/record';
import { FLARE_S } from '../../../../universe/systems/stars/compact';
import { eventDraw, eventMoment } from '../../../../universe/systems/stars/event-window';
import { seconds, steps, window, YEAR_S, type Moment } from '../../../../universe/time/clock';
import { drawnBetween, tooManyFor, type Source } from '../chance';
import { steeperBy } from '../ground';
import { MOST_TOLD, overlaps, type Happening, type HappeningLaw, type Span, type Told } from '../record';

const MAGNETAR_EVERY_S = 80 * YEAR_S;
const MAGNETAR_EVERY = steps(MAGNETAR_EVERY_S);
const MAGNETAR_FADE = steps(FLARE_S);

// source: Shibayama et al. 2013 ApJS 209, 5 and Maehara et al. 2015 EPS 67, 59: solar-type flare rate N(>E) ~ E^(-0.8), duration ~ E^0.39.
const FLARE_MIN_J = 1e23;
const FLARE_DECADES = 5;
const FLARE_SLOPE = 0.8;
const SOLAR_FLARES_PER_YR = 50;
const SOLAR_SPIN_S = 25.4 * 86400;
const FLARE_BASE_S = 900;
const MAX_FLARE_S = 4 * 3600;
const CME_WINDOW_S = 16 * 3600;

function activeBeltSpot(seed: number): Vector3 {
  const hemisphere = draw(seed, 'flare.hemi') < 0.5 ? 1 : -1;
  const latRad = hemisphere * (0.1 + 0.55 * draw(seed, 'flare.lat'));
  const lonRad = 2 * Math.PI * draw(seed, 'flare.lon');
  const cosLat = Math.cos(latRad);
  return [cosLat * Math.cos(lonRad), cosLat * Math.sin(lonRad), Math.sin(latRad)];
}

// source: Noyes et al. 1984 ApJ 279, 763 and Maehara et al. 2015, faster rotators flare more strongly, saturated near 100x solar.
export function stellarFlareActivity(inside: Pick<InsideProfile, 'spinPeriodS' | 'shape'>, field: Pick<FieldModel, 'regime' | 'surfaceEquatorialDipoleT'>): number {
  if (field.regime === 'none' && !(field.surfaceEquatorialDipoleT > 0)) return 0;
  const spinS = Math.max(3600, Math.abs(inside.spinPeriodS || SOLAR_SPIN_S));
  const spinBoost = det.pow(SOLAR_SPIN_S / spinS, 1.1);
  const sizeBoost = Math.sqrt(Math.max(1e6, inside.shape.meanRadiusM) / SUN_M);
  return Math.min(100, Math.max(0.05, spinBoost * sizeBoost));
}

export function stellarFlares(
  address: string,
  starName: string,
  seed: number,
  activityLevel: number,
): HappeningLaw | null {
  if (!(activityLevel > 0)) return null;
  const yearly = SOLAR_FLARES_PER_YR * activityLevel;
  const source: Source = {
    key: `${address}/flare`,
    seed: byName(seed, 'stand', 'flare'),
    ratePerS: yearly / YEAR_S,
    placeOf: activeBeltSpot,
  };
  const before = steps(MAX_FLARE_S);
  return {
    kind: 'flare',
    everyS: YEAR_S / yearly,
    between(span: Span): Told {
      const about = tooManyFor([source], seconds(span.to - span.from + before));
      if (about !== undefined) return { happenings: [], tooMany: [{ kind: 'flare', about, what: `flares on ${starName}` }] };
      const happenings: Happening[] = [];
      for (const drawn of drawnBetween([source], { from: span.from - before, to: span.to })) {
        const decade = steeperBy(0, FLARE_DECADES, FLARE_SLOPE, draw(drawn.seed, 'flare.energy'));
        const energyJ = FLARE_MIN_J * det.pow10(decade);
        const durationS = Math.min(MAX_FLARE_S, FLARE_BASE_S * det.pow10(0.39 * decade));
        const riseS = durationS * 0.15;
        const flareClass = energyJ >= 1e26 ? 'Superflare' : energyJ >= 1e24 ? 'Strong flare' : 'Flare';
        const one: Happening = {
          id: drawn.id,
          kind: 'flare',
          label: `${flareClass} on ${starName}`,
          start: drawn.start,
          peak: drawn.start + steps(riseS),
          end: drawn.start + steps(durationS),
          strength: energyJ,
          unit: 'J',
          onGround: drawn.place,
          why: `twisted magnetic loops snapped above an active region on ${starName}`,
        };
        if (overlaps(one, span)) happenings.push(one);
      }
      return { happenings, tooMany: [] };
    },
  };
}

export function compactFlares(address: string, system: StarSystem): HappeningLaw | null {
  const magnetars: { readonly star: Body; readonly seed: number }[] = [];
  for (const star of stars(system)) {
    if (star.compact?.kind === 'neutron star' && star.compact.field >= 1e14) {
      magnetars.push({ star, seed: ownSeed(system, star) });
    }
  }
  if (!magnetars.length) return null;
  return {
    kind: 'flare',
    everyS: MAGNETAR_EVERY_S,
    between(span: Span): Told {
      const happenings: Happening[] = [];
      const tooMany: Told['tooMany'][number][] = [];
      for (const { star, seed } of magnetars) {
        const first = window(span.from - MAGNETAR_FADE, MAGNETAR_EVERY).number;
        const last = window(span.to, MAGNETAR_EVERY).number;
        const count = Number(last - first + 1n);
        if (count > MOST_TOLD) {
          tooMany.push({ kind: 'flare', about: count, what: `giant flares of ${star.name}` });
          continue;
        }
        for (let number = first; number <= last; number++) {
          const at = eventMoment(seed, 'compact.flare', number, MAGNETAR_EVERY);
          const size = 1.8 + 1.4 * eventDraw(seed, 'compact.flare-size', number);
          const one: Happening = {
            id: `${address}/${star.id}/flare/${number}`,
            kind: 'flare',
            label: `Giant flare of ${star.name}`,
            start: at,
            peak: at + steps(8),
            end: at + MAGNETAR_FADE,
            strength: 1e39 * size,
            unit: 'J',
            why: `the crust and ultra-strong field of ${star.name} snapped and released a fireball`,
          };
          if (overlaps(one, span)) happenings.push(one);
        }
      }
      return { happenings, tooMany };
    },
  };
}

export function geomagneticStorms(
  address: string,
  worldName: string,
  moment: Moment,
  wind: StellarWindSample,
  oval: AuroralOval,
): HappeningLaw | null {
  if (!wind.cmeActive) return null;
  const speedMS = Math.max(1e3, wind.speedKmS * 1e3);
  const travel = steps(Math.min(1e11, wind.distanceM / speedMS));
  const cmeWindow = steps(CME_WINDOW_S);
  const win = window(moment - travel, cmeWindow);
  const rawStart = win.number * cmeWindow + steps(0.15 * CME_WINDOW_S) + travel;
  const rawEnd = win.number * cmeWindow + steps(0.65 * CME_WINDOW_S) + travel;
  const half = steps(0.25 * CME_WINDOW_S);
  const start = rawStart <= moment && rawEnd >= moment ? rawStart : moment - half;
  const end = rawStart <= moment && rawEnd >= moment ? rawEnd : moment + half;
  const storm: Happening = {
    id: `${address}/geomagnetic-storm/${win.number}`,
    kind: 'geomagnetic-storm',
    label: `Geomagnetic storm at ${worldName}`,
    start,
    peak: start + (end - start) / 2n,
    end,
    strength: oval.present ? oval.totalPowerW : wind.dynamicPressurePa,
    unit: oval.present ? 'W' : 'Pa',
    why: `a fast coronal mass ejection struck ${worldName} at ${Math.round(wind.speedKmS)} km/s`,
  };
  return {
    kind: 'geomagnetic-storm',
    everyS: 14 * 86400,
    between: span => ({ happenings: overlaps(storm, span) ? [storm] : [], tooMany: [] }),
  };
}
