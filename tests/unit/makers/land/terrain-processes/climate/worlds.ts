import type { ClimateRecord, ClimateSky } from '../../../../../../src/makers/land/terrain-processes/climate';

const DAY = 86400, YEAR = 365.25 * DAY, RAD = Math.PI / 180;
const SKY: ClimateSky = {
  yearS: YEAR, spinS: 86164, spinWay: -1, locked: false, tiltRad: 23.44 * RAD, eccentricity: 0.0167, perihelionTurn: 0.79,
  yearTurn0: 0, noonTurn0: 0, suns: [{ fluxWm2: 1361, teffK: 5772, companion: false }],
};
const EARTH: ClimateRecord = {
  sky: SKY, radiusM: 6.371e6, gravityMS2: 9.81, pressurePa: 101325, heatCapacityJKgK: 1004.6, gasConstantJKgK: 287, lapseKM: 0.0065,
  warmth: { greenhouse: 1 }, hasWater: true, life: true,
};
const lit = (fluxWm2: number, teffK = 5772, companion = false) => ({ fluxWm2, teffK, companion });

// source: worlds of photoreal/tools/objects/planet-climate/src/record.rs, with thin air, thick air and a long year beside them
export const CLIMATES = {
  terra: EARTH,
  terraIce: { ...EARTH, warmth: { greenhouse: 0.86 } },
  eyeball: { ...EARTH, radiusM: 6.9e6, gravityMS2: 10.8, warmth: { greenhouse: 0.95 },
    sky: { ...SKY, yearS: 11.2 * DAY, spinS: 11.2 * DAY, locked: true, tiltRad: 0, eccentricity: 0, suns: [lit(960, 3050)] } },
  dune: { ...EARTH, radiusM: 5.9e6, gravityMS2: 8.7, warmth: { greenhouse: 0.93 },
    sky: { ...SKY, spinS: 1.3 * DAY, tiltRad: 19 * RAD, suns: [lit(1330, 5500)] } },
  twins: { ...EARTH, radiusM: 6.1e6, gravityMS2: 9.3,
    sky: { ...SKY, yearS: 410 * DAY, spinS: 1.15 * DAY, tiltRad: 48 * RAD, suns: [lit(900, 6000), lit(430, 4300, true)] } },
  winter: { ...EARTH, radiusM: 6.5e6, warmth: { greenhouse: 0.93 }, sky: { ...SKY, tiltRad: 27 * RAD, suns: [lit(1235, 5200)] } },
  thinAir: { ...EARTH, radiusM: 3.39e6, gravityMS2: 3.71, pressurePa: 700, heatCapacityJKgK: 844, gasConstantJKgK: 188.9, hasWater: false, life: false,
    sky: { ...SKY, yearS: 687 * DAY, spinS: 88643, tiltRad: 25.19 * RAD, eccentricity: 0.093, suns: [lit(589)] } },
  thickAir: { ...EARTH, radiusM: 7.4e6, gravityMS2: 12.5, pressurePa: 6e5, heatCapacityJKgK: 920, gasConstantJKgK: 225, warmth: { greenhouse: 1.25 },
    sky: { ...SKY, yearS: 420 * DAY, spinS: 2.4 * DAY, tiltRad: 11.5 * RAD, suns: [lit(1320, 5600)] } },
  longYear: { ...EARTH, sky: { ...SKY, yearS: 8 * YEAR, tiltRad: 28 * RAD, eccentricity: 0.08, suns: [lit(1350, 6400)] } },
} satisfies Record<string, ClimateRecord>;
