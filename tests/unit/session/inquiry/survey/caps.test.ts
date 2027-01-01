import { expect, it } from 'vitest';
import { standingAt } from '../../../../../src/session/inquiry/survey/caps';
import { StageMoves } from '../../../../../src/session/things/stages';
import type { Patch } from '../../../../../src/kinds/land/planet/land/ground/patch';

it('finds the belt where the wind stands at its cap, and no cap in a wind that has none', () => {
  const free = Float32Array.from({ length: 6000 }, (_, i) => 19 + 12 * Math.sin(i * .37) * Math.cos(i * .011));
  expect(standingAt(free)).toBeUndefined();
  expect(standingAt(free.map(speed => Math.min(speed, 24)))).toMatchObject({ limit: 24, side: 'most' });
});
it('takes the ends of a share and one even value for no cap', () => {
  expect(standingAt(Float32Array.from({ length: 900 }, (_, i) => Math.min(1, i / 300)))).toBeUndefined();
  expect(standingAt(new Float32Array(900).fill(280))).toBeUndefined();
});

const patch = (stage: Patch['stage'], seaM: number): Patch => {
  const heightM = Float64Array.from({ length: 81 }, (_, i) => Math.sin(i) * 3 + seaM);
  return { ...stage && { stage }, heightM, lowM: seaM - 3, highM: seaM + 3, names: [], shares: new Float32Array(0), waters: Float32Array.from(heightM, h => Number(h < 0)) };
};
it('measures how far two stages of one page of ground lie apart, in height and in shore', () => {
  const moves = new StageMoves();
  moves.note('1/9/3/4', patch('coarse', 0), patch(undefined, 1.29));
  moves.note('1/9/3/4', patch('coarse', 0), patch('coarse', 50));
  const [row, ...others] = moves.rows;
  expect(others).toEqual([]);
  expect(row).toMatchObject({ from: 'coarse', to: 'solved', pages: 1, reliefM: 6, at: '1/9/3/4' });
  expect(row!.medianM).toBeCloseTo(1.29);
  expect(row!.shoreShare).toBeGreaterThan(.05);
});
