import { expect, it } from 'vitest';
import { makePage } from '../../../../../src/kinds/land/planet/land/page/index';
import { oldWorld } from '../../../../../src/makers/land/planet-sites/made/index';
import { world } from '../../../../../src/makers/land/planet-sites/land/ground/relief';

const { seed, g, age, R } = oldWorld('mars'), fresh = () => world({ seed, gravity: g, oldestGyr: age, made: 'mars' }, R);
const page = (w: ReturnType<typeof fresh>, i: number, j: number) => makePage(w, 3, 14, i, j);

it('gives a page the same shade of the sky whether or not its neighbours came first', () => {
  const alone = page(fresh(), 5000, 9000), shared = fresh();
  for (const [i, j] of [[4999, 9000], [5001, 9001], [5000, 8999]] as const) page(shared, i, j);
  expect(page(shared, 5000, 9000).state).toEqual(alone.state);
});
