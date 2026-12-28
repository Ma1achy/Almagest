import { expect, it } from 'vitest';
import { type Crater, basins, exposure, gather, stamp } from '../../../../../src/makers/land/terrain-processes/planet-surfaces/relief/craters';
import { WORLDS } from '../../../../../src/makers/land/terrain-processes/planet-surfaces/worlds';
import { stampDetailed } from '../../../../../src/makers/land/terrain-processes/craters-stamp';

// source: cloud/buildings 18d744f11 planet-surfaces/craters.ts, Mars seed 1
const { R, age, craters } = WORLDS.mars;
const impacts = exposure(age);

it('projects local craters with the planet surface radius', () => {
  const local: Crater[] = [];
  gather([R, 0, 0], 0.08 * R, R, impacts, craters!, 1, 10000, local);
  expect(local[1]!.c).toEqual([3382735.82976512, 141347.60402199518, 160715.30997552062]);
});

it('keeps the two angle calculations distinct when the same impact is stamped twice', () => {
  const basin = basins(R, impacts, craters!, 1)[4]!;
  function elevation(stampAt: typeof stamp) {
    const ground = { h: 20, n1: 0, fresh: 0, cover: [] };
    stampAt(basin, basin.R * 0.54, [0, 1, 0], 50, ground, 20);
    return ground.h;
  }
  // source: land/craters-stamp, same impact with the shared noise vector length
  expect(elevation(stampDetailed)).toBe(-1744.5966645421831);
  expect(elevation(stamp)).toBe(-1744.5966645421827);
  expect(elevation(stampDetailed)).toBe(-1744.5966645421831);
});
