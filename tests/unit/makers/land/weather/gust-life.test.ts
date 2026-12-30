import { expect, it } from 'vitest';
import type { WeatherWorld } from '../../../../../src/makers/land/weather/records';
import { lifeRungs, turbulentGustAt } from '../../../../../src/makers/land/weather/sky/gusts';
import { steps } from '../../../../../src/universe/time/clock';

const world = { seed: 5, radiusM: 6e6 } as WeatherWorld;
const gust = (timeS: number, speedMS: number, aroundRad = 1) => turbulentGustAt(world, [Math.cos(aroundRad), Math.sin(aroundRad), 0], 10, steps(timeS), [0, speedMS, 0], 0.5, 0, 800, 50, false).gustMS;

it('answers a hair of wind with a hair of gust, however late the date', () => {
  for (const timeS of [0, 1e3, 1e5, 3e8, 1e10]) for (const speedMS of [3, 7.9999995, 10, 31]) {
    const here = gust(timeS, speedMS), there = gust(timeS, speedMS + 1e-6);
    for (let axis = 0; axis < 3; axis++) expect(Math.abs(here[axis]! - there[axis]!), `${timeS} s, ${speedMS} m/s`).toBeLessThan(1e-4);
  }
});

it('keeps the variance of the gusts whatever the wind between two rungs', () => {
  for (const speedMS of [1.5, 4, 5.7, 8, 11.3, 200]) expect(lifeRungs(speedMS).reduce((sum, { share }) => sum + share ** 2, 0)).toBeCloseTo(1, 12);
  const rms = (speedMS: number) => Math.sqrt(Array.from({ length: 400 }, (_, i) => gust(1e6, speedMS, 0.01 * i)[2] ** 2).reduce((a, b) => a + b) / 400);
  expect(rms(8) / rms(5.7)).toBeGreaterThan(0.75);
  expect(rms(8) / rms(5.7)).toBeLessThan(1.35);
});
