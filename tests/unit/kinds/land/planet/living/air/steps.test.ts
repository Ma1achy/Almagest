import { expect, it } from 'vitest';
import { airMaterial, skyProfile, type Boundary } from '../../../../../../../src/engine/render/volume/air/profile';
import { pressuresAround, solveKey, steppedBoundary, steppedK } from '../../../../../../../src/kinds/land/planet/living/air/steps';
import { WORLDS } from '../../../../../../../src/makers/land/planet-sites/living/record';

const world = WORLDS.wet, air = airMaterial(world)!;
const boundary: Boundary = { radiusM: 6371000, radiusRad: 0.00465, fluxWm2Um: [1900, 1800, 1600, 1100], albedo: [0.1, 0.12, 0.2, 0.3], oxygenCdM2: 0 };
const profile = (pressure: number, warmth: number, b = boundary) => skyProfile({ ...world, pressure, warmth }, { ...air, pressurePa: pressure, temperatureK: warmth }, b);
const keys = (pressurePa: number, warmth: number, b = boundary) => pressuresAround(pressurePa).map(one =>
  solveKey({ radiusRad: steppedBoundary(b).radiusRad, profile: profile(one.pressurePa, steppedK(warmth), steppedBoundary(b)) }));

it('gives places of nearly the same air the same two kept airs, and an air beyond a step only one of them', () => {
  const here = keys(101000, 288.1);
  expect(here).toHaveLength(2);
  expect(keys(100600, 287.3, { ...boundary, radiusRad: 0.004655, fluxWm2Um: [1, 2, 3, 4], oxygenCdM2: 0.1 })).toEqual(here);
  const beyond = keys(111000, 288.1);
  expect(beyond.filter(key => here.includes(key))).toHaveLength(1);
});

it('changes the shares of the two kept airs without a jump from step to step', () => {
  const shareAt = (pressurePa: number, of: number) => pressuresAround(pressurePa).find(one => Math.abs(one.pressurePa / of - 1) < 1e-9)?.share ?? 0;
  const edgePa = Math.exp(115 * 0.1);
  expect(shareAt(edgePa * (1 - 1e-6), edgePa)).toBeGreaterThan(0.9999);
  expect(shareAt(edgePa * (1 + 1e-6), edgePa)).toBeGreaterThan(0.9999);
  for (const pressurePa of [600, 9e4, 2.99e5, 3e5, 4.99e5, 5e5, 5.01e5, 9e6]) expect(pressuresAround(pressurePa).reduce((sum, { share }) => sum + share, 0)).toBeCloseTo(1, 12);
});

it('keeps the layers and the heights of every air that it stands for', () => {
  const head = (words: Float32Array) => [...new Uint32Array(words.buffer, 0, 6)];
  for (const pressurePa of [600, 9e4, 2.99e5, 3e5, 4.99e5, 5e5, 5.01e5]) for (const warmth of [148, 151, 199, 201, 288])
    for (const dust of [undefined, { opticalDepth: 1e-5, mixedDepthM: 40 }, { opticalDepth: 0.4, mixedDepthM: 900 }, { opticalDepth: 0, mixedDepthM: 900 }]) {
      const own = { ...boundary, dust }, whole = head(profile(pressurePa, warmth, own));
      for (const one of pressuresAround(pressurePa)) expect(head(profile(one.pressurePa, steppedK(warmth), steppedBoundary(own)))).toEqual(whole);
    }
});
