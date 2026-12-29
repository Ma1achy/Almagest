import { expect, it } from 'vitest';
import { worldAnnualBudget } from '../../../../../src/makers/land/waters/budget';
import { EARTH_HEAT_WM2, type WatersWorld } from '../../../../../src/makers/land/waters/face';
import { EARTH_M } from '../../../../../src/universe/systems/record';

it('counts a receiving ocean cell once when two mapped rivers join there', () => {
  const world: WatersWorld = {
    seed: 11, radiusM: EARTH_M, gravityMS2: 9.81, ageGyr: 4.5, dayS: 86_400,
    tiltRad: 0, waterShare: 0.7, warmthK: 288, pressurePa: 101_325, airMolarMassKgMol: 0.029,
    bedHeightM: () => 100,
    climateAt: () => ({
      warmthK: 288, rainMYr: 1, windEastMS: 0, windNorthMS: 0, currentWarmingK: 0, inlandShare: 1,
    }),
  };
  const first = [1, 0, 0, 0, 1, 0, 20, 0, 60, 150];
  const second = [0, 0, 1, 0, 1, 0, 25, 0, 90, 150];
  const other = [-1, 0, 0, 0, -1, 0, 20, 0, 80, 80];
  const budget = worldAnnualBudget({ ...world, rivers: Float32Array.from([...first, ...second, ...other]) }, EARTH_HEAT_WM2);
  expect(budget.samples[0]!.riverToSeaFluxM3S).toBeCloseTo(230);
});
