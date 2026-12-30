import { Dice } from '../../../../core/random/dice';
import { astronomicalUnitM, solarMassKg } from '../../../../core/physics/constants';
import { solvents, liquidSpanK } from '../../../../core/physics/matter/solvents';
import { hillFraction, rocheLimitM } from '../../../../core/physics/orbits/roche';
import { kepler3 } from '../../../../core/physics/orbits/period';
import { stellarTrack } from '../../../../universe/ages/stellar-track';
import { balance, radiusOf, solid } from '../../../../universe/systems/bodies';
import { greenhouseFromWarmth } from '../../../land/climate/record';
import { EARTH_MASS_KG, EARTH_RADIUS_M, JUPITER_MASS_KG, density } from '../habitats/laws';
import type { Solvent, World } from '../island-ecology/world';

export interface Recipe { readonly imaginedLife: boolean; readonly hangingIslands: boolean }
export const USUAL_RECIPE: Recipe = { imaginedLife: false, hangingIslands: false };

export type Rock = 'calcite' | 'quartz' | 'forsterite' | 'gypsum' | 'ice';
export interface Giant { radiusM: number; massKg: number; distanceM: number; ringOuterM: number }
export interface StrangeWorld extends World {
  star: { massSuns: number; teffK: number; luminositySuns: number; radiusSuns: number };
  orbitM: number;
  rock: Rock;
  heatWm2: number;
  moleKg: number;
  giant: Giant | null;
  liquid: boolean;
}

// source: ESTIMATE, ranges of the seeded draws; the forms follow from the record by the laws, not from these
const RANGE = {
  starSuns: [0.2, 1.3], starAgeGyr: 4.6, light: [0.45, 1.5], earths: [0.2, 3], iron: [0.2, 0.4], water: [0, 0.02],
  bar: [0.3, 6], moleKg: [0.028, 0.044], warmed: [10, 70], moonShare: 0.3, giantMasses: [0.3, 3], giantRadii: [6, 25],
  ringShare: 0.5, earthHeatWm2: 0.087, heat: [-0.7, 2], albedo: 0.3,
} as const;

// source: mean density of water ice, kg/m3; rings are of it
const ICE_KGM3 = 920;

const spread = (d: Dice, [lo, hi]: readonly [number, number]): number => Math.exp(d.between(Math.log(lo), Math.log(hi)));

function liquidAt(T: number, p0: number): Solvent | null {
  for (const s of ['water', 'ammonia', 'methane'] as const) {
    const span = liquidSpanK(solvents[s], p0 / 1e5);
    if (span && T + 273.15 > span[0] && T + 273.15 < span[1]) return s;
  }
  return null;
}

function rockOfWorld(d: Dice, T: number, wet: number): Rock {
  if (T < -40) return 'ice';
  const open: readonly Rock[] = wet < 0.3 ? ['gypsum', 'quartz', 'forsterite', 'calcite'] : ['calcite', 'calcite', 'quartz', 'forsterite'];
  return open[d.below(open.length)]!;
}

export function strangeWorld(seed: number, recipe: Recipe = USUAL_RECIPE): StrangeWorld {
  const d = new Dice(seed, 0x57a9);
  const massSuns = d.between(...RANGE.starSuns);
  const track = stellarTrack(massSuns, 0, RANGE.starAgeGyr);
  const light = spread(d, RANGE.light);
  const axisAu = Math.sqrt(track.luminositySuns / light);
  const orbitM = axisAu * astronomicalUnitM;

  const earths = spread(d, RANGE.earths);
  const radius = solid(earths, d.between(...RANGE.iron), d.between(...RANGE.water)) * EARTH_RADIUS_M;
  const g = 9.81 * earths * (EARTH_RADIUS_M / radius) ** 2;

  const p0 = 101325 * spread(d, RANGE.bar) * Math.sqrt(earths);
  const moleKg = d.between(...RANGE.moleKg);
  const bare = balance(track.luminositySuns, axisAu, RANGE.albedo, 0);
  let T = bare + d.between(...RANGE.warmed) * Math.min(2, Math.sqrt(p0 / 101325)) - 273.15;
  if (greenhouseFromWarmth(light * 1361, T + 273.15, p0, true) >= 40) T = bare - 273.15;
  const solvent = liquidAt(T, p0);
  const wet = solvent ? d.between(0.05, 0.98) : 0;

  let giant: Giant | null = null;
  let day = 86400 * spread(d, [0.4, 4]);
  // A planet this near a small star keeps one face to it.
  let locked = axisAu < 0.5 * Math.cbrt(massSuns);
  const year = kepler3(orbitM, massSuns * solarMassKg);
  if (d.one() < RANGE.moonShare) {
    const massKg = spread(d, RANGE.giantMasses) * JUPITER_MASS_KG;
    const radiusM = radiusOf(massKg / EARTH_MASS_KG, 0.3, 0, 0.9, light, bare, RANGE.starAgeGyr) * EARTH_RADIUS_M;
    const own = 3 * massKg / (4 * Math.PI * radiusM ** 3);
    const moonKgM3 = 3 * earths * EARTH_MASS_KG / (4 * Math.PI * radius ** 3);
    const near = Math.max(RANGE.giantRadii[0] * radiusM, 2 * rocheLimitM(radiusM, own / moonKgM3, 'fluid'));
    const far = Math.min(RANGE.giantRadii[1] * radiusM, 0.4 * hillFraction(massKg / (massSuns * solarMassKg)) * orbitM);
    if (far > near) {
      const distanceM = d.between(near, far);
      const ringed = d.one() < RANGE.ringShare;
      giant = { radiusM, massKg, distanceM, ringOuterM: ringed ? rocheLimitM(radiusM, own / ICE_KGM3, 'fluid') : 0 };
      day = kepler3(distanceM, massKg);
      locked = true;
    }
  }
  if (locked && !giant) day = year;

  const heatWm2 = RANGE.earthHeatWm2 * g / 9.81 * Math.exp(d.between(...RANGE.heat));
  const rock = rockOfWorld(d, T, wet);
  return {
    name: `seed-${seed}`, seed: seed >>> 0, radius, g, stars: [{ flux: light * 1361, teff: track.temperatureK }], day, locked,
    p0, air: density(p0, T + 273.15, moleKg) / 1.2, T, swing: locked ? 0 : d.between(2, 25), wet, wind: d.between(0.05, 0.8),
    solvent: solvent ?? 'water', field: recipe.hangingIslands ? d.between(2, 9) : 0,
    imaginedLife: recipe.imaginedLife, imaginedLand: recipe.hangingIslands,
    star: { massSuns, teffK: track.temperatureK, luminositySuns: track.luminositySuns, radiusSuns: track.radiusSuns },
    orbitM, rock, heatWm2, moleKg, giant, liquid: solvent !== null,
  };
}
