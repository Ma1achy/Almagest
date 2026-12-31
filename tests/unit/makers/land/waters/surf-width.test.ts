import { expect, it } from 'vitest';
import { openWaters } from '../../../../../src/makers/land/waters/face';
import { valueOf } from '../../../names/value';

const world = valueOf(openWaters({
  seed: 23, radiusM: 3.6e6, gravityMS2: 9.8, ageGyr: 4.5, dayS: 86400, tiltRad: 0, waterShare: 0.7,
  warmthK: 300, pressurePa: 101325, airMolarMassKgMol: 0.029, bedHeightM: () => -1.2,
  climateAt: () => ({ warmthK: 300, windEastMS: 8, windNorthMS: 0, rainMYr: 1, currentWarmingK: 0, inlandShare: 0 }),
}));
const waveOf = (footprintM: number) => valueOf(world.at({ dir: [1, 0, 0], footprintM }, 0n)).wave;

it('gives the foam of a surf zone to a corner only as far as the zone is wide', () => {
  const near = waveOf(5), page = waveOf(1e6);
  expect(near.meanFoamShare).toBeGreaterThan(0.3);
  expect(page.meanFoamShare).toBeLessThan(0.02);
  expect(page.foamShare).toBeLessThan(0.02);
  expect(waveOf(1e5).meanFoamShare).toBeLessThan(near.meanFoamShare);
});
