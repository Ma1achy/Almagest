import { expect, it } from 'vitest';
import { wetShare } from '../../../../../src/session/inquiry/survey/wet';

it('tells how much of the ground lies under open water, without pools and without seas under ice', () => {
  const heightM = new Float64Array(4);
  expect(wetShare([{ heightM, waterDepthM: Float32Array.of(4000, 20, .3, 0) }, { heightM }])).toBe(.25);
  expect(wetShare([{ heightM, waterDepthM: Float32Array.of(4000, 20, 9, 0), ice: Float32Array.of(0, 1, 1, 0) }])).toBe(.25);
  expect(wetShare([{ heightM }])).toBe(0);
  expect(wetShare([])).toBe(0);
});
