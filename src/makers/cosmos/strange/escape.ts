import { stateAtTurn } from '../../../core/physics/orbits/ellipse';
import { kepler3 } from '../../../core/physics/orbits/period';
import { PARTICLE_DESIGNS } from '../../shared/particles/designs';
import { dustTail, type DustOrbit } from '../small-bodies/comet';
import { exp } from '../../../core/math/det';
import { gravityM3KgS2 } from '../../../core/physics/constants';
import { volatileOf, sublimation } from '../../../core/physics/matter/sublimation';
import { hillFraction } from '../../../core/physics/orbits/roche';
import type { StrangeWorldRecord } from './record';

// source: Erkaev et al. (2007) eq. 11, Roche reduction of escape energy. Jeans flux divided by upward molecular flux.
export function escapingSilicate(record: StrangeWorldRecord) {
  const vapour = record.surface.dustSource;
  if (!vapour) return undefined;
  const { meanRadiusM, massKg, companionDistanceM, companionMassKg } = record.shape;
  const fluxWm2 = record.stars.reduce((sum, s) => sum + s.fluxWm2, 0);
  if (fluxWm2 <= 0) return undefined;
  // source: ESTIMATE, grey silicate absorptivity and emissivity 0.9 (0.8–1), projected area over dayside area 1/2.
  const grey = 0.9;
  const { kgM2S, temperatureK } = sublimation(volatileOf(vapour), fluxWm2 * grey / 2, grey);
  if (temperatureK < record.surface.meltSolidusK || kgM2S <= 0) return undefined;
  const hillM = companionMassKg > 0 ? companionDistanceM * hillFraction(massKg / companionMassKg) : Infinity;
  const ratio = Math.min(1, meanRadiusM / hillM);
  const barrierJkg = gravityM3KgS2 * massKg / meanRadiusM * (1 - 1.5 * ratio + 0.5 * ratio ** 3);
  const thermalJkg = vapour.gasConstantJKgK * temperatureK;
  const jeans = barrierJkg / thermalJkg;
  const massKgS = 2 * Math.PI * meanRadiusM ** 2 * kgM2S * (1 + jeans) * exp(-jeans);
  if (massKgS <= 0) return undefined;
  // source: Maxwell–Boltzmann mean speed.
  return { massKgS, speedMS: Math.sqrt(8 * thermalJkg / Math.PI), temperatureK };
}

export function silicateTail(record: StrangeWorldRecord, escape: ReturnType<typeof escapingSilicate>, datedOrbit?: () => DustOrbit | undefined) {
  if (!escape || !record.surface.dustSource) return undefined;
  const { liquidDensityKgM3 } = record.surface.dustSource;
  let orbit: DustOrbit;
  if (datedOrbit) {
    const at = datedOrbit();
    if (!at) return undefined;
    orbit = at;
  } else {
    const { companionMassKg: starKg, companionDistanceM: a, massKg } = record.shape;
    if (!(a > 0 && starKg > 0)) return undefined;
    const periodS = kepler3(a, starKg + massKg);
    const { r, v } = stateAtTurn({ a, e: record.eccentricity }, 0, periodS, [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
    const starWatts = record.stars.reduce((sum, s) => sum + 4 * Math.PI * s.semiMajorAxisM ** 2 * s.fluxWm2, 0);
    orbit = { fromStarM: r, velocityMs: v, starKg, starWatts };
  }
  const grains = Object.values(PARTICLE_DESIGNS).filter(d => d.causes.birth === 'outgassing').flatMap(({ parts }) => {
    const ageS = parts.emission.maxLifeS;
    return parts.body.diameterRangeM.map(diameterM => ({
      diameterM, ageS, offsetM: dustTail(orbit, diameterM / 2, ageS, liquidDensityKgM3),
    }));
  });
  return { ...escape, orbit, grains };
}
