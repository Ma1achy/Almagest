import { astronomicalUnitM, solarLuminosityW, solarMassKg, solarRadiusM, solarTemperatureK } from '../../../core/physics/constants';
import { HOME } from '../../../universe/address/home';
import { placeKey } from '../../../universe/address/place-key';
import { EARTH_KG, EARTH_M, type Body, type StarSystem } from '../../../universe/systems/record';
import { MILKY_WAY, MILKY_WAY_KPC_PER_UNIT, SUN_POSITION } from '../../cosmos/galaxy/catalogue/milky-way';
import { NEAR_REACH_KPC } from '../../cosmos/galaxy/scene/stellar/near-light';
import { CATALOGUE_V, catalogueShare, catalogueStars, proceduralShare } from '../../cosmos/galaxy/scene/stellar/solar-neighbourhood';
import type { LaidStar, SkyBlend } from './gives';

export const HOME_GALAXY_KEY = `${HOME.level}/${HOME.cell[0]}/${HOME.cell[1]}/${HOME.cell[2]}/${HOME.path[0]}`;
export const HOME_SYSTEM_STAR = [0, 0, 0, 0, 0] as const;
export const HOME_SYSTEM_KEY = placeKey({ galaxy: HOME_GALAXY_KEY, star: HOME_SYSTEM_STAR });

// source: ESA SP-1200 Hipparcos catalogue (tools/build/tables/hipparcos.py)
const HIPPARCOS_SOURCE = 'Hipparcos (ESA SP-1200, J2000)';
// source: default_sed_v2.json M_r,sun = 4.65 (AB) and CATALOGUE_V = 6.5
const SUN_POWER_KPC2 = 1e6 * 10 ** (0.4 * (CATALOGUE_V - 4.65 - 10));
const DEG = Math.PI / 180;

let cachedStars: readonly LaidStar[] | undefined;

export function realNearStars(): readonly LaidStar[] {
  if (cachedStars) return cachedStars;
  const raw = catalogueStars(MILKY_WAY_KPC_PER_UNIT);
  cachedStars = raw.map((star, index): LaidStar => {
    const dxKpc = (star.x - SUN_POSITION[0]) * MILKY_WAY_KPC_PER_UNIT;
    const dyKpc = (star.y - SUN_POSITION[1]) * MILKY_WAY_KPC_PER_UNIT;
    const dzKpc = (star.z - SUN_POSITION[2]) * MILKY_WAY_KPC_PER_UNIT;
    const distanceKpc = Math.max(Math.hypot(dxKpc, dyKpc, dzKpc), 1e-6);
    const distancePc = distanceKpc * 1000;
    const absR = 4.65 - 2.5 * Math.log10(Math.max(star.lum1e6LsunR * 1e6, 1e-12));
    const visualMag = absR + 5 * Math.log10(distancePc / 10) + 0.41 * star.gr - 0.01 + star.av;
    return {
      index,
      distancePc,
      x: star.x,
      y: star.y,
      z: star.z,
      visualMag,
      colourGR: star.gr,
      extinctionV: star.av,
      lum1e6LsunR: star.lum1e6LsunR,
      catalogueShare: catalogueShare(distanceKpc, dzKpc, star.lum1e6LsunR * SUN_POWER_KPC2),
      source: HIPPARCOS_SOURCE,
    };
  });
  return cachedStars;
}

export function homeSkyBlend(): SkyBlend {
  const count = realNearStars().length;
  return {
    reachKpc: NEAR_REACH_KPC,
    completeVMag: CATALOGUE_V,
    catalogueCount: count,
    kpcPerUnit: MILKY_WAY_KPC_PER_UNIT,
    proceduralShareAt: (distanceKpc, heightKpc, lum1e6LsunR) => proceduralShare(distanceKpc, heightKpc, lum1e6LsunR),
    catalogueShareAt: (distanceKpc, heightKpc, lum1e6LsunR) => catalogueShare(distanceKpc, heightKpc, lum1e6LsunR * SUN_POWER_KPC2),
  };
}

export function homeGalaxyNumbers(): Readonly<Record<string, number>> {
  return {
    r0Kpc: MILKY_WAY.r0Kpc,
    zSunKpc: MILKY_WAY.zSunKpc,
    stellarMassMsun: MILKY_WAY.stellarMassMsun,
    sfrMsunPerYr: MILKY_WAY.sfrMsunPerYr,
    arms: MILKY_WAY.arms,
    pitchDeg: MILKY_WAY.pitchDeg,
    hipparcosCount: realNearStars().length,
    completeVMag: CATALOGUE_V,
    reachKpc: NEAR_REACH_KPC,
    solarNeighbourhood: 1,
  };
}

// source: Standish JPL Keplerian elements (J2000) and NASA Planetary Fact Sheet (IAU 2015)
const SOLAR_BODIES: readonly Body[] = [
  { id: 'Sun', name: 'Sun', kind: 'star', make: 'star', about: null, orbit: null, mass: solarMassKg, radius: solarRadiusM, temperature: solarTemperatureK, day: 2192832, tilt: 7.25 * DEG, lean: 0, turn: 0, locked: false, warmth: solarTemperatureK, air: 0 },
  { id: 'Mercury', name: 'Mercury', kind: 'planet', make: 'rock', about: 'Sun', orbit: { a: 0.38709927 * astronomicalUnitM, e: 0.20563593, inc: 7.00497902 * DEG, node: 48.33076593 * DEG, peri: (77.45779628 - 48.33076593) * DEG, phase: ((252.2503235 - 77.45779628 + 360) % 360) / 360 }, mass: 0.0553 * EARTH_KG, radius: 0.3829 * EARTH_M, temperature: 0, day: 5067014, tilt: 0.03 * DEG, lean: 0, turn: 0, locked: false, warmth: 440, air: 0 },
  { id: 'Venus', name: 'Venus', kind: 'planet', make: 'cloud', about: 'Sun', orbit: { a: 0.72333566 * astronomicalUnitM, e: 0.00677672, inc: 3.39467605 * DEG, node: 76.67984255 * DEG, peri: (131.60246718 - 76.67984255) * DEG, phase: ((181.9790995 - 131.60246718 + 360) % 360) / 360 }, mass: 0.815 * EARTH_KG, radius: 0.9499 * EARTH_M, temperature: 0, day: -20997360, tilt: 177.36 * DEG, lean: 0, turn: 0, locked: false, warmth: 737, air: 9.2e6 },
  { id: 'Earth', name: 'Earth', kind: 'planet', make: 'sea', about: 'Sun', orbit: { a: 1.00000261 * astronomicalUnitM, e: 0.01671123, inc: 0, node: 0, peri: 102.93768193 * DEG, phase: ((100.46457166 - 102.93768193 + 360) % 360) / 360 }, mass: EARTH_KG, radius: EARTH_M, temperature: 0, day: 86164.1, tilt: 23.4393 * DEG, lean: 0, turn: 0, locked: false, warmth: 288, air: 101325 },
  { id: 'Moon', name: 'Moon', kind: 'moon', make: 'rock', about: 'Earth', orbit: { a: 384400000, e: 0.0549, inc: 5.145 * DEG, node: 125.08 * DEG, peri: 318.15 * DEG, phase: 0.375 }, mass: 0.0123 * EARTH_KG, radius: 1737400, temperature: 0, day: 2360591, tilt: 6.68 * DEG, lean: 0, turn: 0, locked: true, warmth: 250, air: 0 },
  { id: 'Mars', name: 'Mars', kind: 'planet', make: 'rock', about: 'Sun', orbit: { a: 1.52371034 * astronomicalUnitM, e: 0.0933941, inc: 1.84969142 * DEG, node: 49.55953891 * DEG, peri: (-23.94362959 - 49.55953891 + 360) * DEG, phase: ((-4.55343205 + 23.94362959 + 360) % 360) / 360 }, mass: 0.1074 * EARTH_KG, radius: 0.532 * EARTH_M, temperature: 0, day: 88642.66, tilt: 25.19 * DEG, lean: 0, turn: 0, locked: false, warmth: 210, air: 636 },
  { id: 'Jupiter', name: 'Jupiter', kind: 'planet', make: 'giant', about: 'Sun', orbit: { a: 5.202887 * astronomicalUnitM, e: 0.04838624, inc: 1.30439695 * DEG, node: 100.47390909 * DEG, peri: (14.72847983 - 100.47390909 + 360) * DEG, phase: ((34.39644051 - 14.72847983 + 360) % 360) / 360 }, mass: 317.83 * EARTH_KG, radius: 69911000, temperature: 0, day: 35730, tilt: 3.13 * DEG, lean: 0, turn: 0, locked: false, warmth: 165, air: 0 },
  { id: 'Saturn', name: 'Saturn', kind: 'planet', make: 'giant', about: 'Sun', orbit: { a: 9.53667594 * astronomicalUnitM, e: 0.05386179, inc: 2.48599187 * DEG, node: 113.66242448 * DEG, peri: (92.59887831 - 113.66242448 + 360) * DEG, phase: ((49.95424423 - 92.59887831 + 360) % 360) / 360 }, mass: 95.16 * EARTH_KG, radius: 58232000, temperature: 0, day: 38362, tilt: 26.73 * DEG, lean: 0, turn: 0, locked: false, warmth: 134, air: 0, ring: { inner: 74500000, outer: 136775000, depth: 0.85, ice: 0.99, seed: 1610, like: 'saturn' } },
  { id: 'Uranus', name: 'Uranus', kind: 'planet', make: 'neptune', about: 'Sun', orbit: { a: 19.18916464 * astronomicalUnitM, e: 0.04725744, inc: 0.77263783 * DEG, node: 74.01692503 * DEG, peri: (170.9542763 - 74.01692503) * DEG, phase: ((313.23810451 - 170.9542763 + 360) % 360) / 360 }, mass: 14.54 * EARTH_KG, radius: 25362000, temperature: 0, day: -62064, tilt: 97.77 * DEG, lean: 0, turn: 0, locked: false, warmth: 76, air: 0, ring: { inner: 41837000, outer: 51149000, depth: 0.08, ice: 0.25, seed: 1977, like: 'uranus' } },
  { id: 'Neptune', name: 'Neptune', kind: 'planet', make: 'neptune', about: 'Sun', orbit: { a: 30.06992276 * astronomicalUnitM, e: 0.00859048, inc: 1.77004347 * DEG, node: 131.78422574 * DEG, peri: (44.96476227 - 131.78422574 + 360) * DEG, phase: ((-55.12002969 - 44.96476227 + 720) % 360) / 360 }, mass: 17.15 * EARTH_KG, radius: 24622000, temperature: 0, day: 57996, tilt: 28.32 * DEG, lean: 0, turn: 0, locked: false, warmth: 72, air: 0, ring: { inner: 41900000, outer: 62932000, depth: 0.02, ice: 0.2, seed: 1989, like: 'neptune' } },
];

export function solarSystemRecord(): StarSystem {
  return {
    spec: { seed: 2000, mass: 1, age: 4.6, metals: 0, stars: 1, light: solarLuminosityW / solarLuminosityW },
    bodies: SOLAR_BODIES.map(body => ({ ...body, ...body.orbit ? { orbit: { ...body.orbit } } : {}, ...body.ring ? { ring: { ...body.ring } } : {} })),
    pairs: [],
    belts: [
      // source: NASA Solar System Exploration, Main Asteroid Belt & Kuiper Belt
      { id: 'main-belt', name: 'Main asteroid belt', about: 'Sun', inner: 2.2 * astronomicalUnitM, outer: 3.2 * astronomicalUnitM, thick: 0.14, inc: 0.1, node: 0, mass: 2.39e21, ice: 0.05 },
      { id: 'kuiper-belt', name: 'Kuiper belt', about: 'Sun', inner: 30 * astronomicalUnitM, outer: 50 * astronomicalUnitM, thick: 0.2, inc: 0.12, node: 0, mass: 6e22, ice: 0.7 },
    ],
  };
}
