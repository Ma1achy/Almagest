import { expect, it } from 'vitest';
import { placed } from '../../../../../src/kinds/land/weather/place';
import { skyWords, marchWords, WIDE_WORD } from '../../../../../src/kinds/land/weather/march/sky';
import { ROOM } from '../../../../../src/kinds/land/weather/columns/windows';

it('tells the march where each part begins', () => {
  const p = placed([1, 0, 0], [0, 1, 0], 380, 6371, 0.8), s = new Uint32Array(skyWords({ radiusKm: 6371, topKm: 19, hours: 48, eye: [1, 0, 0], flow: [0, 0, 0], sheets: p.sheets })), m = new Uint32Array(marchWords({ radiusKm: 6371, eye: [1, 0, 0], star: [0, 0, 1], quality: 1, vols: p.vols }));
  expect([s[32], s[52]]).toEqual([0, WIDE_WORD]); expect(WIDE_WORD).toBe(3 * ROOM / 4); const [a] = p.vols; expect([m[24], m[44]]).toEqual([0, a!.cells ** 2 * a!.levels]);
});
