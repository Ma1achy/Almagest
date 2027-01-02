import { expect, it } from 'vitest';
import { balance, type Basins } from '../../../../../../src/makers/land/planet-sites/living/basins';

it('spends the inflow in order of settled bed height and stops before the first unpaid shore', () => {
  const h = Float32Array.of(-8, -6, -4, 20);
  const basins: Basins = {
    shut: Uint8Array.of(1, 1, 1, 0), at: new Uint16Array(4), drains: new Uint8Array(4), lift: Float32Array.of(19.25, 16, 15, 0),
    low: [[0, 1, 2]], level: [-1], salt: [false], full: [false],
  };
  const wet = balance(basins, { same: Int32Array.of(0, 1, 2, 3), near: i => [i - 1, i + 1].filter(j => j >= 0 && j < 4) }, {
    h, ground: i => h[i]!, fill: h.slice(), spill: new Float32Array(4).fill(20),
    to: Int32Array.of(3, 0, 1, -1), flow: Float64Array.of(2, 2, 1, 0), order: [0, 1, 2, 3],
    needs: () => 1, runs: Float64Array.of(0, 1, 1, 0), keeps: new Float64Array(4).fill(1),
    sea: i => i === 3, step: () => 0.05,
  });
  expect(Array.from(wet)).toEqual([0, 1, 1, 0]);
  expect(basins.level[1]).toBe(11.25);
});
