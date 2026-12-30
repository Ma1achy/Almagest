import { expect, it } from 'vitest';
import { energyOf } from '../../../../../src/makers/built/goods/economy';
import { GOODS, goodOf, goodsWithoutStuff } from '../../../../../src/makers/built/goods/goods';
import { given, MAKINGS, taken } from '../../../../../src/makers/built/goods/makings';

it('every good is of a stuff in the substances table', () => {
  expect(goodsWithoutStuff()).toEqual([]);
  expect(new Set(GOODS.map(g => g.id)).size).toBe(GOODS.length);
});

it.each(MAKINGS.map(m => [m.id, m] as const))('%s loses no mass and makes no energy', (_, m) => {
  expect(Math.abs(given(m) - taken(m))).toBeLessThan(1e-9 * Math.max(1, taken(m)));
  const { inJ, outJ } = energyOf(m);
  expect(outJ).toBeLessThanOrEqual(inJ * (1 + 1e-9));
  for (const p of [...m.takes, ...m.gives, ...m.tools]) expect(goodOf(p.good).id).toBe(p.good);
});

it('a planted fault bites: a making that gives more than it takes', () => {
  const bad = { ...MAKINGS.find(m => m.id === 'mill grain')!, gives: [{ good: 'flour', kg: 200 }] };
  expect(given(bad)).not.toBe(taken(bad));
  expect(energyOf(bad).outJ).toBeGreaterThan(energyOf(bad).inJ);
});
