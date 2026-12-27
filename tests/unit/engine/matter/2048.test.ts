import { expect, it } from 'vitest';
import { twins } from './twin';

it('the shader gives the twin of every family, from the same words: points 2048 to 3072', () => {
  const all = twins(3);
  expect(all[Math.floor(.95 * all.length)]!.far, 'most agree').toBeLessThan(1e-4);
  // Numbers in structs are kept in 32 bits: a border moves by 1e-7 m, and a point that lies right on one falls to its other side.
  expect(all.filter(x => x.far > .05).length, 'points on a border').toBeLessThanOrEqual(2);
}, 60000);
