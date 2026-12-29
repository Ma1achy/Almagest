import type { WorldCauses, WorldGives } from '../../../../../src/makers/built/settlements';

export const EARTH_GIVES = { fossilFuelJ: 4.2e22, uraniumKg: 7.9e9, heatFlowWm2: 0.087, reliefM: 840, neighbours: 12, feedstockKg: 2.4e21 } satisfies WorldGives;
const gives = (other: Partial<WorldGives>): WorldGives => ({ ...EARTH_GIVES, ...other });
export const EARTH: WorldCauses = {
  universeSeed: 1, bodyAddress: 'test/earth', worldSeed: 77, radiusM: 6.371e6, gravityMs2: 9.81, temperatureK: 288, pressurePa: 101325, waterShare: 0.71, rainMYr: 1, oxygenFraction: 0.21,
  starLuminosityW: 3.828e26, orbitRadiusM: 1.496e11, systemAgeGyr: 4.567, oreRichness: 0.6, woodShare: 0.35, arableShare: 0.107, gives: EARTH_GIVES,
};
export const WORLDS = {
  earth: EARTH,
  'no ore': { ...EARTH, oreRichness: 0 },
  'no wood': { ...EARTH, woodShare: 0 },
  'faint star': { ...EARTH, starLuminosityW: 3.828e22 },
  'no coal': { ...EARTH, gives: gives({ fossilFuelJ: 0 }) },
  'no oxygen': { ...EARTH, oxygenFraction: 0, woodShare: 0, gives: gives({ fossilFuelJ: 0 }) },
  'thin oxygen': { ...EARTH, oxygenFraction: 0.1 },
  'no land': { ...EARTH, waterShare: 1, arableShare: 0, woodShare: 0 },
  'heavy pull': { ...EARTH, gravityMs2: 25 },
  'crushing pull': { ...EARTH, gravityMs2: 60 },
  'alone': { ...EARTH, gives: gives({ neighbours: 0, feedstockKg: 0 }) },
  'old': { ...EARTH, systemAgeGyr: 10 },
} satisfies Record<string, WorldCauses>;
