import { expect, it } from 'vitest';
import { woodBudget } from './wood-budget';
import { tree, treeAt } from '../../../src/kinds/tree';
import { redDeer, someDeer } from '../../../src/kinds/red-deer';
import { posed } from './pose';
import { steps } from '../../../src/universe/clock';
import type { Made } from '../../../src/engine/kind';
import { onSite } from '../../../src/engine/scene';

const form = { species: 'oak', stand: 1, g: 10 };
const oak = treeAt(1, onSite(0, [0, 0, 0], 0).place, form, 1, .5);

it('fits the measured oak wood within the old draw budget', () => {
  const results = new Map<string, Made>();
  for (const [name, j] of Object.entries(tree.jobs!)) results.set(name, j.run(j.of?.(oak.data) ?? oak.data));
  const wood = woodBudget(oak, results);
  console.log(wood);
  expect(wood.after.cut).toBe(0);
  expect(wood.after.trees).toBe(wood.before.trees);
}, 300_000);

it('moves a red deer in pose across time', () => {
  const item = someDeer(1, oak.place, 'hind', 0);
  const sample = (seconds: number) => posed(redDeer, item, 1, 1, 100, 0, steps(seconds))[0]!;
  const a = sample(0), b = sample(13);
  const span = (i: number) => Math.hypot(...a[i]!.p.map((x, j) => x - b[i]!.p[j]!));
  expect(a.some((_, i) => Math.abs(span(i) - span(0)) > .01)).toBe(true);
}, 300_000);
