import { expect, it } from 'vitest';
import { VIEWS } from '../../../../../src/makers/built/made/living-ground/views';
import { hillViews } from '../../../../../src/makers/life/flora/places/scenes';
import { reliefSite } from '../../../../../src/makers/life/alien/living-ground/sites';

it('keeps the views over the same sampled hillside at both heights', () => {
  // source: cloud/buildings 18d744f11 living-ground/scenes.ts
  expect(VIEWS).toHaveProperty('hillside');
  expect(VIEWS).toHaveProperty('air');
  const sizes: number[][] = [];
  const site = reliefSite(31, { T: 280, run: 1 }, (_, cellM, side) => {
    sizes.push([cellM, side]);
    return [new Float32Array(side * side).fill(250), new Float32Array(side * side), new Float32Array(side * side)];
  });
  expect(sizes).toEqual([[7, 560], [40, 420]]);
  expect(site.seed).toBe(31);
  expect(site.at(0, 0).T).toBe(280 - 273.15 - 0.0065 * 250);
  const views = hillViews(() => site);
  const hillside = views.hillside(), air = views.air();
  expect(hillside.site).toBe(air.site);
  expect(hillside.herbs).toContain('heather');
  expect(air.herbs).toEqual([]);
  expect([hillside.high, air.high]).toEqual([9, 260]);
  expect([hillside.reach, air.reach]).toEqual([1700, 2600]);
});
