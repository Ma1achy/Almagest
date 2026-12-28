import { PHYSICS, SOLAR } from '../../../../../src/makers/life/star-life/constants';
import { ruleStarOf, type StarHost } from '../../../../../src/makers/life/star-life/spread/host';
import type { SpreadArrival } from '../../../../../src/makers/life/star-life/growth/spread';
import { infection } from '../../../../../src/makers/life/star-life/spread/infection';
import { course, OWNERS } from '../../../../../src/makers/life/star-life/rules';

export const SUN_HOST: StarHost = {
  starSeed: 101,
  starId: 'sol',
  ageGyr: 4.57,
  massKg: SOLAR.massKg,
  luminosityW: SOLAR.luminosityW,
  radiusM: SOLAR.radiusM,
  temperatureK: SOLAR.temperatureK,
  rotationPeriodS: 25.4 * PHYSICS.dayS,
  magneticDipoleG: 4.8,
  spotCoverShare: 0.003,
  quietness01: 0.86,
  worlds: [
    {
      id: 'venus-like',
      orbitAu: 0.723,
      massKg: 4.867e24,
      radiusM: 6.052e6,
      gravityMps2: 8.87,
      surfacePressurePa: 92e5,
      co2Share: 0.965,
      ch4Share: 0,
      n2Share: 0.035,
      molarMassGPerMol: 43.4,
      hasLiquidWater: false,
      magneticDipoleTesla: 0,
    },
    {
      id: 'earth-like',
      orbitAu: 1.0,
      massKg: 5.972e24,
      radiusM: 6.371e6,
      gravityMps2: 9.81,
      surfacePressurePa: 1.013e5,
      co2Share: 0.00042,
      ch4Share: 0,
      n2Share: 0.78,
      molarMassGPerMol: 28.97,
      hasLiquidWater: true,
      magneticDipoleTesla: 3.1e-5,
    },
  ],
};

export const landing = course(ruleStarOf(SUN_HOST), 0, 777, -1, 2, 777, OWNERS)!;
export const arrivalAt = (year: number, home = false): SpreadArrival => ({ course: { ...landing, home }, year });
const coverOf = (year: number) => infection(ruleStarOf(SUN_HOST), landing, year, OWNERS).cover;
export const yearOf = (cover: number): number => {
  for (let year = 0; year < 2000; year += 0.25) if (coverOf(year) >= cover) return year;
  throw new Error(`never ${cover}`);
};
export const BLOOM = yearOf(0.1);
