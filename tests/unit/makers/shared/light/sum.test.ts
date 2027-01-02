import { assert, expect, it } from 'vitest';
import { airPath, finiteColumn } from '../../../../../src/makers/shared/light/sources/air-path';
import { sumSources } from '../../../../../src/makers/shared/light/sources/sum';
import { TWELVE_BANDS } from '../../../../../src/core/physics/light/spectrum/bands';

it('keeps a sky hemisphere when there are no individual beams', () => {
  const sum = sumSources({ band: TWELVE_BANDS[5]!, observerPositionM: [0, 0, 0], observerNormal: [0, 1, 0],
    candidates: [], moment: 0n }, [], [], 6);
  assert.isTrue(sum.ok);
  expect(sum.value.background.netFluxVectorWm2).toEqual([0, 3, 0]);
  expect(sum.value.totalIrradianceWm2).toBe(6);
});

it('integrates a scale height and a level path through the same air', () => {
  expect(airPath([0, 0, 10], [0, 0, 15], 5).columns).toBeCloseTo(1 - Math.exp(-1), 12);
  expect(airPath([3, 0, 4], [0, 0, 5], 5).columns).toBeCloseTo(Math.sqrt(10) / 5, 12);
});

it('accounts for photons crossing two equal scattering slabs in series, including vacuum', () => {
  expect(finiteColumn(0, 2, 0)).toEqual({ trans: 1, scatterShare: 0 });
  const whole = finiteColumn(Math.log(2), 2, .5);
  expect(whole.trans).toBeCloseTo(.25, 12);
  expect(whole.scatterShare).toBeCloseTo(.75, 12);
});
