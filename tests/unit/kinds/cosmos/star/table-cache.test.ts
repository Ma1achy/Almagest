import { expect, it } from 'vitest';
import { visibleBands } from '../../../../../src/core/physics/matter/substances/paint';
import { StarTableCache } from '../../../../../src/kinds/cosmos/star/picture/cache';
import { DAY, SUN_K, SUN_M } from '../../../../../src/universe/systems/record';

it('lets the solved light of a star take the place of the grey one it stood in for', async () => {
  const cache = new StarTableCache(), bands = visibleBands;
  const star = { id: 'sol', position: [0, 0, 0] as [number, number, number], radiusM: SUN_M, temperatureK: SUN_K, star: { seed: 3, day: 25.38 * DAY, gravity: 274, axes: [1, 0, 0, 0, 1, 0, 0, 0, 1] } };
  let wakes = 0;
  cache.onReady(() => { wakes++; });
  const grey = cache.sunTableFor(star, SUN_K, bands, false);
  expect(grey.exact).toBe(false);
  while (cache.waiting) await new Promise(done => { setTimeout(done, 0); });
  expect(wakes).toBe(grey.asks.length);
  const solved = cache.sunTableFor(star, SUN_K, bands, false);
  expect(solved.exact).toBe(true);
  expect(solved.light).not.toEqual(grey.light);
}, 30_000);
