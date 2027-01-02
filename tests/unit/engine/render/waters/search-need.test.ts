import { expect, it } from 'vitest';
import { seenKey, waterPart } from '../../../../../src/engine/render/waters/part';
import { needsSearch } from '../../../../../src/engine/render/waters/surface/search-need';
import { able } from '../../../helpers/native';
import { drawSplit, finish } from '../picture/split';
import { findWater } from './found';
import { strand } from './strand';

it('is asked for where a wave or the lace of its foam can be wider than a pixel, and before', () => {
  const from = (altitudeM: number, hasShore = false) => needsSearch({ altitudeM, longestM: 256, focalPx: 1500, hasShore });
  expect([2, 2e4, 3e5, 1.2e7].map(h => from(h))).toEqual([true, true, true, false]);
  expect(from(1.2e7, true)).toBe(true);
});

it.runIf(able)('leaves the sea from far above as it was with a table for every pixel, and lays none', async () => {
  const at = await strand(), far = { shores: 0, upM: 3e5, windMS: 7, seconds: 10 };
  const drawn = [false, true].map(isSeen => {
    const { scene, view } = at({ ...far, isSeen });
    const tables = scene.customVolumes.flatMap(({ frame, kept }) => kept?.filter(({ key }) => key === seenKey(frame)) ?? []);
    expect(tables.length).toBe(Number(!isSeen));
    if (!isSeen) findWater(scene, view);
    return finish(scene, drawSplit(scene, view, { deep: [], body: [waterPart], runs: 1 }), 1, false, view);
  });
  expect(Math.max(...drawn[0]!)).toBeGreaterThan(0);
  expect(Math.max(...drawn[0]!.map((x, i) => Math.abs(x - drawn[1]![i]!)))).toBeLessThan(1e-3 * Math.max(...drawn[0]!));
}, 120_000);
