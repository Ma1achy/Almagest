import { expect, it } from 'vitest';
import { ozoneShareAt, takenAt } from '../../../../../src/makers/land/planet-sites/living/gas';
import { airColumn } from '../../../../../src/makers/land/planet-sites/living/column';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';

const DEG = Math.PI / 180, tiltRad = 23.44 * DEG, at = (latitude: number, longitude?: number, tilt = tiltRad) => ozoneShareAt(Math.sin(latitude * DEG), longitude === undefined ? undefined : { longitudeRad: longitude * DEG, tiltRad: tilt });

it('has the ozone of the Earth over the whole ball and year', () => {
  let all = 0;
  const parts = 200;
  for (let i = 0; i < parts; i++) for (const longitude of [0, 90, 180, 270]) all += ozoneShareAt(-1 + (2 * i + 1) / parts, { longitudeRad: longitude * DEG, tiltRad }) / (4 * parts);
  expect(all).toBeCloseTo(1, 2);
});

it('has least over the warm belt and most over high ground of either half in its own spring', () => {
  expect(at(0, 40)).toBeCloseTo(at(0, 220), 6);
  expect(at(60, 41)).toBeGreaterThan(1.3);
  expect(at(60, 221)).toBeLessThan(at(60, 41) - .2);
  expect(at(-60, 221)).toBeCloseTo(at(60, 41), 6);
  expect(at(60, 41, 0), 'without a lean there is no season').toBeCloseTo(at(60), 6);
});

it('takes light by the ozone of the place, and only where there is oxygen', () => {
  const { scaleM, at: level } = airColumn(WORLDS.wet), share = (o2: number, ozone: number) => takenAt({ ...WORLDS.wet, gases: { o2 } }, scaleM, 2.8 * scaleM, level(2.8 * scaleM), .6, ozone);
  expect(share(.21, 1.3) / share(.21, 1)).toBeCloseTo(1.3, 2);
  expect(share(0, 1.3)).toBe(share(0, 1));
});
