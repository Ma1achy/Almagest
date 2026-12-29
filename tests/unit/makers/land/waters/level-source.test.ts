import { expect, it, vi } from 'vitest';
import { openWaters } from '../../../../../src/makers/land/waters/face';
import type { levelAt } from '../../../../../src/makers/land/waters/sea/level';
import { valueOf } from '../../../names/value';

vi.mock('../../../../../src/makers/land/waters/sea/level', async importOriginal => {
  const actual = await importOriginal<typeof import('../../../../../src/makers/land/waters/sea/level')>();
  return {
    ...actual,
    levelAt(...args: Parameters<typeof levelAt>): ReturnType<typeof levelAt> {
      return { ...actual.levelAt(...args), stillLevelM: 17 };
    },
  };
});

it('takes the mean surface and its depth from the level answer', () => {
  const ocean = valueOf(openWaters({
    seed: 13, radiusM: 6_371_000, gravityMS2: 9.8, ageGyr: 4.5, dayS: 86400, tiltRad: 0,
    waterShare: 0.7, warmthK: 288, pressurePa: 101325, airMolarMassKgMol: 0.029,
    bedHeightM: () => -80,
    climateAt: () => ({ warmthK: 288, windEastMS: 0, windNorthMS: 0, rainMYr: 0.3, currentWarmingK: 0, inlandShare: 0 }),
  }));
  const water = valueOf(ocean.at({ dir: [1, 0, 0] }, 0n));
  expect(water.stillLevelM).toBe(17);
  expect(water.depthM).toBe(97);
});
