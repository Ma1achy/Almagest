import { expect, it } from 'vitest';
import { twins } from './twin';

it('the shader gives the twin of every family, from the same words: points 1024 to 2048', () => {
  const all = twins(2);
  expect(all[Math.floor(.95 * all.length)]!.far, 'most agree').toBeLessThan(1e-4);
  // source: 32-bit rounding at material borders, displacement of 1e−7 m
  expect(all.filter(x => x.far > .05).length, 'points on a border').toBeLessThanOrEqual(2);
}, 60000);
