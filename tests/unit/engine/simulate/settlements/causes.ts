import type { WorldCauses } from '../../../../../src/makers/built/settlements';

export function sampleCauses(worldSeed = 4242, overrides: Partial<WorldCauses> = {}): WorldCauses {
  return {
    universeSeed: 101,
    bodyAddress: `u:101/g:0/s:7/b:${worldSeed}`,
    worldSeed,
    radiusM: 6.371e6,
    gravityMs2: 9.81,
    temperatureK: 287,
    pressurePa: 101325,
    waterShare: 0.65,
    rainMYr: 1.05,
    oxygenFraction: 0.21,
    starLuminosityW: 3.828e26,
    orbitRadiusM: 1.496e11,
    systemAgeGyr: 4.6,
    oreRichness: 0.6,
    woodShare: 0.55,
    arableShare: 0.32,
    ...overrides,
  };
}
