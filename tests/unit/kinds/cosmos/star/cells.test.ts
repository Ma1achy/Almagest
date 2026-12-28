import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { starNetwork, starNoise } from '../../../../../src/kinds/cosmos/star/noise';
import { snCellAt } from '../../../../../src/makers/cosmos/magnetism/star/noise.twin';
import { starNoiseVector, supergranuleCellAt } from '../../../../../src/makers/life/star-life/growth/surface-noise';

// source: a27c3b26c, stars-look, star-life and feeding cells, 256 seeds with 32 positions and clocks each.
it('keeps the gradients and the motion, distance and identity of complete cells', () => {
  const output = [];
  for (let s = 0; s < 256; s++) for (let i = 0; i < 32; i++) {
    const point: [number, number, number] = [(i - 16) * 1.492, (s - 133) * .00983, -(s + i) * 1.323];
    const seed = Math.imul(s, 0x8492cbf1), time = i * .395;
    const cell = supergranuleCellAt(...point, seed, time);
    const fixed = snCellAt(point, seed, 0, Math.PI);
    output.push(starNoise(...point, seed), cell.wall, cell.distance, cell.id, ...starNoiseVector(point, .3, seed),
      starNetwork(point, .2, seed, .03, time), fixed[0]!, fixed[2]!);
  }
  expect(createHash('sha256').update(Float64Array.from(output)).digest('hex'))
    .toBe('35359dbca11d0b0d82c920b16f42f89dc11209bb4ecb089d240f9ba51aa900fd');
});
